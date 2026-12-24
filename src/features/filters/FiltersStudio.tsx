/**
 * FILTERS STUDIO — live AR camera filters for Legends Hangout.
 *
 * Full-screen overlay: live camera with on-device face tracking, ~160 original
 * filters in collections, search, favorites and recents, intensity, photo and
 * video capture, then save to the device or share through the app's existing
 * share flow (messages, Moments, communities when enabled).
 */
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Camera as CameraIcon, Download, Gauge, Heart, Loader2, MessageCircle, RefreshCw, RotateCcw, Search, Sparkles, Users, Video, X, Zap } from 'lucide-react';
import type { ShareTarget } from '../../models';
import { useToast } from '../../components/feedback';
import { COMMUNITIES_ENABLED } from '../../lib/features';
import { MAX_BYTES } from '../../lib/media';
import { formatBytes } from '../../lib/util';
import { CATEGORIES, FILTER_BY_ID, filtersFor, searchFilters, type CategoryId, type FilterDef } from './catalog';
import { FilterEngine, needsFace, prefersLowPower, renderThumbnail, type EngineStatus } from './engine';
import { loadPrefs, savePrefs, toggleFavorite, withRecent, type FilterPrefs } from './prefs';
import { registerCameraCapture } from '../flames/rewards/media';
import './filters.css';

type Facing = 'user' | 'environment';
type Mode = 'photo' | 'video';
interface Capture { file: File; url: string; kind: 'image' | 'video' }

const MAX_RECORD_SECONDS = 60;

export interface FiltersStudioProps {
  onClose: () => void;
  /** Hands a capture to the app's share flow (the studio closes first). */
  onShare: (file: File, target: ShareTarget | undefined, title: string) => void;
}

function pickRecorderType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return candidates.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) ?? '';
}

// ─── Thumbnails: rendered lazily, one per animation frame ────────────────────
const thumbQueue: (() => void)[] = [];
let thumbScheduled = false;
function queueThumb(job: () => void) {
  thumbQueue.push(job);
  if (thumbScheduled) return;
  thumbScheduled = true;
  const run = () => {
    const start = performance.now();
    while (thumbQueue.length && performance.now() - start < 8) thumbQueue.shift()?.();
    if (thumbQueue.length) requestAnimationFrame(run); else thumbScheduled = false;
  };
  requestAnimationFrame(run);
}

const Thumb = memo(function Thumb({ def }: { def: FilterDef }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let done = false, cancelled = false;
    const io = new IntersectionObserver(entries => {
      if (done || !entries.some(e => e.isIntersecting)) return;
      done = true; io.disconnect();
      queueThumb(() => { if (!cancelled) { try { renderThumbnail(def, cv); } catch { /* thumbnail is decorative */ } } });
    }, { rootMargin: '120px' });
    io.observe(cv);
    return () => { cancelled = true; io.disconnect(); };
  }, [def]);
  return <canvas ref={ref} width={112} height={140} className="fs-thumb-canvas" aria-hidden="true" />;
});

export default function FiltersStudio({ onClose, onShare }: FiltersStudioProps) {
  const toast = useToast();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<FilterEngine | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);

  const [prefs, setPrefs] = useState<FilterPrefs>(() => {
    const p = loadPrefs();
    return p.lowPower === null ? { ...p, lowPower: prefersLowPower() } : p;
  });
  const lowPower = !!prefs.lowPower;
  const updatePrefs = useCallback((fn: (p: FilterPrefs) => FilterPrefs) => setPrefs(p => { const n = fn(p); savePrefs(n); return n; }), []);

  const [facing, setFacing] = useState<Facing>('user');
  const [camState, setCamState] = useState<'starting' | 'on' | 'error'>('starting');
  const [camError, setCamError] = useState('');
  const [camAttempt, setCamAttempt] = useState(0);
  const [canFlip, setCanFlip] = useState(false);
  const [status, setStatus] = useState<EngineStatus>({ tracking: 'off', segmentation: 'off', faces: 0, preview: true });
  const [active, setActive] = useState<FilterDef | null>(() => FILTER_BY_ID.get('electric-blue-flames') ?? null);
  const [cat, setCat] = useState<CategoryId>('featured');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<Mode>('photo');
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [busy, setBusy] = useState(false);

  // Engine lifecycle.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    let engine: FilterEngine;
    try { engine = new FilterEngine(cv, { onStatus: setStatus, onSlow: () => toast('The preview is running slowly. Turn on Low-power mode for smoother filters.', 'info') }); }
    catch { toast('This browser can’t run Filters Studio.', 'error'); return; }
    engineRef.current = engine;
    engine.start();
    return () => { engine.dispose(); engineRef.current = null; };
  }, [toast]);

  useEffect(() => { engineRef.current?.setFilter(active); }, [active]);
  useEffect(() => { engineRef.current?.setIntensity(prefs.intensity); }, [prefs.intensity]);
  useEffect(() => { engineRef.current?.setLite(lowPower); }, [lowPower]);

  // Camera: requested when the studio opens; always released on exit.
  useEffect(() => {
    let cancelled = false;
    setCamState('starting'); setCamError('');
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setCamState('error'); setCamError('This browser can’t open the camera.'); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: lowPower ? 960 : 1280 }, height: { ideal: lowPower ? 720 : 960 }, frameRate: { ideal: lowPower ? 24 : 30 } }, audio: false });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) { v.srcObject = stream; await v.play().catch(() => {}); }
        engineRef.current?.setSource(v, facing === 'user');
        setCamState('on');
        navigator.mediaDevices.enumerateDevices?.().then(d => { if (!cancelled) setCanFlip(d.filter(x => x.kind === 'videoinput').length > 1); }).catch(() => {});
      } catch (err) {
        if (cancelled) return;
        const name = (err as DOMException)?.name;
        setCamState('error');
        setCamError(name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Camera access is blocked. Allow the camera for this site in your browser settings, then tap Try again.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'No camera was found on this device.'
            : name === 'NotReadableError'
              ? 'The camera is being used by another app.'
              : 'The camera couldn’t start.');
        engineRef.current?.setSource(null, true);
      }
    };
    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
      const v = videoRef.current;
      if (v) v.srcObject = null;
      engineRef.current?.setSource(null, true);
    };
  }, [facing, camAttempt, lowPower]);

  // Stop any recording and release the microphone on exit.
  useEffect(() => () => {
    discardRef.current = true;
    try { if (recorderRef.current?.state === 'recording') recorderRef.current.stop(); } catch { /* already stopped */ }
    micRef.current?.getTracks().forEach(t => t.stop());
    micRef.current = null;
  }, []);

  // Escape closes; lock page scroll; pause the engine while reviewing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !recording) onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('camera-open');
    return () => { window.removeEventListener('keydown', onKey); document.body.classList.remove('camera-open'); };
  }, [onClose, recording]);
  useEffect(() => { if (capture) engineRef.current?.stop(); else engineRef.current?.start(); }, [capture]);
  useEffect(() => () => { if (capture) URL.revokeObjectURL(capture.url); }, [capture]);

  const choose = (def: FilterDef | null) => {
    setActive(def);
    if (def) updatePrefs(p => withRecent(p, def.id));
  };

  const list = useMemo(() => (query.trim() ? searchFilters(query) : filtersFor(cat, prefs.favorites, prefs.recents)), [query, cat, prefs.favorites, prefs.recents]);

  // ─── Capture ───────────────────────────────────────────────────────────────
  const takePhoto = async () => {
    const engine = engineRef.current;
    if (!engine || busy) return;
    setBusy(true);
    try {
      const blob = await engine.snapshot();
      if (!blob) { toast('Could not capture the photo.', 'error'); return; }
      const file = new File([blob], `legends-filter-${Date.now()}.jpg`, { type: 'image/jpeg' });
      // Flame Points: a filtered photo taken here qualifies for the in-app camera reward when sent.
      if (active && prefs.intensity > 0) void registerCameraCapture(file, active.id);
      setCapture({ file, url: URL.createObjectURL(file), kind: 'image' });
    } finally { setBusy(false); }
  };

  const startRecording = async () => {
    const cv = canvasRef.current;
    if (!cv || recording || busy) return;
    const type = pickRecorderType();
    if (!type || typeof cv.captureStream !== 'function') { toast('Video recording isn’t supported in this browser. You can still take photos.', 'error'); return; }
    setBusy(true);
    // Microphone is requested only now, when recording starts.
    let mic: MediaStream | null = null;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }); }
    catch { toast('Recording without sound — microphone access is off.', 'info'); }
    micRef.current = mic;
    try {
      const stream = cv.captureStream(lowPower ? 24 : 30);
      mic?.getAudioTracks().forEach(t => stream.addTrack(t));
      const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: lowPower ? 2_500_000 : 5_000_000 });
      chunksRef.current = [];
      discardRef.current = false;
      rec.ondataavailable = e => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
      rec.onerror = () => { toast('Recording stopped because of an error.', 'error'); try { rec.stop(); } catch { /* ignore */ } };
      rec.onstop = () => {
        stream.getVideoTracks().forEach(t => t.stop());
        micRef.current?.getTracks().forEach(t => t.stop());
        micRef.current = null;
        setRecording(false);
        if (discardRef.current) return;
        const base = type.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
        const blob = new Blob(chunksRef.current, { type: base });
        chunksRef.current = [];
        if (!blob.size) { toast('Nothing was recorded. Try again.', 'error'); return; }
        if (blob.size > MAX_BYTES.video) { toast(`That video is ${formatBytes(blob.size)} — over the ${formatBytes(MAX_BYTES.video)} limit. Record a shorter clip.`, 'error'); return; }
        const file = new File([blob], `legends-filter-${Date.now()}.${base === 'video/mp4' ? 'mp4' : 'webm'}`, { type: base });
        setCapture({ file, url: URL.createObjectURL(file), kind: 'video' });
      };
      rec.start(1000);
      recorderRef.current = rec;
      setElapsed(0);
      setRecording(true);
    } catch {
      mic?.getTracks().forEach(t => t.stop());
      micRef.current = null;
      toast('Recording couldn’t start on this device.', 'error');
    } finally { setBusy(false); }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch { setRecording(false); } }
  };

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const id = window.setInterval(() => {
      const s = (Date.now() - started) / 1000;
      setElapsed(s);
      if (s >= MAX_RECORD_SECONDS) stopRecording();
    }, 250);
    // Leaving the page mid-recording finishes the clip cleanly.
    const onHide = () => { if (document.hidden) stopRecording(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onHide); };
  }, [recording]);

  const shutter = () => {
    if (mode === 'photo') takePhoto();
    else if (recording) stopRecording();
    else startRecording();
  };

  const retake = () => setCapture(null);

  const save = () => {
    if (!capture) return;
    try {
      const a = document.createElement('a');
      a.href = capture.url;
      a.download = capture.file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(capture.kind === 'image' ? 'Photo saved to your device.' : 'Video saved to your device.', 'success');
    } catch {
      toast('Couldn’t save the file on this device.', 'error');
    }
  };

  const share = (target: ShareTarget | undefined, title: string) => {
    if (!capture) return;
    onShare(capture.file, target, title);
  };

  // ─── Status line ───────────────────────────────────────────────────────────
  const faceFilter = needsFace(active);
  let statusText = '';
  if (camState === 'on' && (faceFilter || active?.scene)) {
    if (status.tracking === 'loading') statusText = 'Loading on-device face tracking…';
    else if (status.tracking === 'error') statusText = 'Face tracking isn’t available on this device — face effects are paused.';
    else if (status.tracking === 'ready' && faceFilter && status.faces === 0) statusText = 'No face found — look at the camera';
  }
  if (camState === 'on' && active?.scene && status.segmentation === 'error') statusText = 'Background separation isn’t available on this device — showing a soft frame instead.';
  const showPreviewNote = camState !== 'on';
  const mm = Math.floor(elapsed / 60), ss = Math.floor(elapsed % 60);

  return (
    <div className="fs-studio" role="dialog" aria-modal="true" aria-label="Filters Studio">
      <video ref={videoRef} className="fs-source" playsInline muted autoPlay aria-hidden="true" />
      <div className="fs-stage">
        <canvas ref={canvasRef} className="fs-canvas" aria-label={active ? `Camera preview with ${active.name}` : 'Camera preview'} role="img" />
        {showPreviewNote && (
          <div className="fs-camoff" role="status">
            {camState === 'starting' ? <><Loader2 size={16} className="spin" aria-hidden="true" /> Starting camera…</> : (
              <>
                <span><strong>Preview figure.</strong> {camError}</span>
                <button type="button" className="fs-chip-btn" onClick={() => setCamAttempt(n => n + 1)}><RefreshCw size={14} aria-hidden="true" /> Try again</button>
              </>
            )}
          </div>
        )}
        {statusText && <div className="fs-status" role="status">{status.tracking === 'loading' && <Loader2 size={14} className="spin" aria-hidden="true" />} {statusText}</div>}
        {active?.hint && !capture && <div className="fs-hint">{active.hint}</div>}
        {recording && <div className="fs-rec" role="status" aria-live="polite"><span className="fs-rec-dot" aria-hidden="true" /> REC {mm}:{String(ss).padStart(2, '0')} / 1:00</div>}

        <div className="fs-top">
          <button type="button" className="fs-icon" onClick={onClose} aria-label="Close Filters Studio" disabled={recording}><X size={22} /></button>
          <div className="fs-brand" aria-hidden="true"><Sparkles size={16} /> FILTERS STUDIO</div>
          <div className="fs-top-right">
            <button type="button" className={lowPower ? 'fs-icon on' : 'fs-icon'} onClick={() => updatePrefs(p => ({ ...p, lowPower: !p.lowPower }))} aria-pressed={lowPower} aria-label="Low-power mode" title="Low-power mode" disabled={recording}><Gauge size={20} /></button>
            {canFlip && <button type="button" className="fs-icon" onClick={() => setFacing(f => (f === 'user' ? 'environment' : 'user'))} aria-label="Flip camera" disabled={recording}><RefreshCw size={20} /></button>}
          </div>
        </div>
      </div>

      {!capture ? (
        <div className="fs-panel">
          <div className="fs-active">
            <div className="fs-active-name">
              <span>{active ? active.name : 'No filter'}</span>
              {active?.exclusive && <span className="fs-badge">EXCLUSIVE</span>}
              {active && (
                <button type="button" className={prefs.favorites.includes(active.id) ? 'fs-fav on' : 'fs-fav'} aria-pressed={prefs.favorites.includes(active.id)} aria-label={prefs.favorites.includes(active.id) ? `Remove ${active.name} from favorites` : `Add ${active.name} to favorites`} onClick={() => updatePrefs(p => toggleFavorite(p, active.id))}>
                  <Heart size={18} />
                </button>
              )}
            </div>
            <label className="fs-intensity">
              <span>Intensity</span>
              <input type="range" min={0} max={100} value={Math.round(prefs.intensity * 100)} onChange={e => updatePrefs(p => ({ ...p, intensity: Number(e.target.value) / 100 }))} aria-label="Filter intensity" disabled={!active} />
            </label>
          </div>

          <div className="fs-browse">
            <label className="fs-search">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search filters" aria-label="Search filters" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={14} /></button>}
            </label>
            <div className="fs-cats" role="tablist" aria-label="Filter categories">
              {CATEGORIES.map(c => (
                <button key={c.id} type="button" role="tab" aria-selected={!query && cat === c.id} className={!query && cat === c.id ? 'fs-cat on' : 'fs-cat'} onClick={() => { setQuery(''); setCat(c.id); }}>
                  {c.id === 'favorites' && <Heart size={13} aria-hidden="true" />}{c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="fs-tray" role="listbox" aria-label={query ? 'Search results' : `${CATEGORIES.find(c => c.id === cat)?.label} filters`}>
            <button type="button" role="option" aria-selected={!active} className={!active ? 'fs-tile on' : 'fs-tile'} onClick={() => choose(null)}>
              <span className="fs-none"><Ban size={26} aria-hidden="true" /></span>
              <span className="fs-tile-name">No filter</span>
            </button>
            {list.map((f, i) => {
              const showGroup = !query && (cat === 'holidays' || cat === 'animals') && f.group && (i === 0 || list[i - 1].group !== f.group);
              return (
                <Fragment key={f.id}>
                  {showGroup && <span className="fs-group" role="presentation">{f.group}</span>}
                  <button type="button" role="option" aria-selected={active?.id === f.id} className={active?.id === f.id ? 'fs-tile on' : 'fs-tile'} onClick={() => choose(f)} style={{ ['--tile-accent' as string]: f.accent }}>
                    <Thumb def={f} />
                    {f.exclusive && <span className="fs-tile-ex" aria-hidden="true"><Zap size={11} /></span>}
                    {prefs.favorites.includes(f.id) && <span className="fs-tile-fav" aria-hidden="true"><Heart size={11} /></span>}
                    <span className="fs-tile-name">{f.name}</span>
                  </button>
                </Fragment>
              );
            })}
            {!list.length && (
              <p className="fs-empty">
                {query ? `No filters match “${query}”.` : cat === 'favorites' ? 'Tap the heart next to a filter’s name to save it here.' : cat === 'recent' ? 'Filters you use will show up here.' : 'No filters here yet.'}
              </p>
            )}
          </div>

          <div className="fs-capture">
            <div className="fs-mode" role="radiogroup" aria-label="Capture mode">
              <button type="button" role="radio" aria-checked={mode === 'photo'} className={mode === 'photo' ? 'on' : ''} onClick={() => setMode('photo')} disabled={recording}><CameraIcon size={15} aria-hidden="true" /> Photo</button>
              <button type="button" role="radio" aria-checked={mode === 'video'} className={mode === 'video' ? 'on' : ''} onClick={() => setMode('video')} disabled={recording}><Video size={15} aria-hidden="true" /> Video</button>
            </div>
            <button type="button" className={`fs-shutter ${mode}${recording ? ' recording' : ''}`} onClick={shutter} disabled={busy}
              aria-label={mode === 'photo' ? 'Take photo' : recording ? 'Stop recording' : 'Start recording'}>
              <span />
            </button>
            <span className="fs-capture-spacer" aria-hidden="true" />
          </div>
        </div>
      ) : (
        <div className="fs-review" role="group" aria-label="Review capture">
          <div className="fs-review-media">
            {capture.kind === 'image'
              ? <img src={capture.url} alt="Your filtered photo" />
              : <video src={capture.url} controls autoPlay loop playsInline aria-label="Your filtered video" />}
          </div>
          <div className="fs-review-actions">
            <button type="button" className="fs-act" onClick={retake}><RotateCcw size={18} aria-hidden="true" /> Retake</button>
            <button type="button" className="fs-act" onClick={save}><Download size={18} aria-hidden="true" /> Save</button>
            <button type="button" className="fs-act" onClick={() => share({ kind: 'direct' }, 'Send to a friend')}><MessageCircle size={18} aria-hidden="true" /> Send</button>
            <button type="button" className="fs-act primary" onClick={() => share({ kind: 'moment' }, 'Post to Moments')}><Sparkles size={18} aria-hidden="true" /> Moments</button>
            {COMMUNITIES_ENABLED && <button type="button" className="fs-act" onClick={() => share({ kind: 'community' }, 'Share to a community')}><Users size={18} aria-hidden="true" /> Community</button>}
          </div>
        </div>
      )}
    </div>
  );
}
