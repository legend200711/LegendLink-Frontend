import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import {
  Camera, Columns2, Download, Globe, ImagePlus, MessageCircle, RefreshCw, RotateCcw, Share2, Sparkles, WandSparkles, CircleAlert,
} from 'lucide-react';
import { PageHeader, Panel, Pill, Spinner } from '../components/ui';
import { MediaPickerButton } from '../components/Media';
import { useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { useStore } from '../state/store';
import {
  EXPORT_MAX_SIDE, FILTERS, blendInto, dataToCanvas, exportFiltered, imageToData, loadImageFile, renderFilter, renderThumbnails, type FilterId,
} from '../lib/filters';
import { normalizeMediaFile, validateMedia } from '../lib/media';
import { cx, errorMessage, formatBytes } from '../lib/util';
import { COMMUNITIES_ENABLED } from '../lib/features';

const PREVIEW_MAX_SIDE = 1280;

interface Exported {
  file: File;
  url: string;
  width: number;
  height: number;
}

export function FilterStudioPage() {
  const toast = useToast();
  const { openShare, openFilters } = useOverlays();
  const { mode } = useStore();
  const [source, setSource] = useState<File | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [thumbs, setThumbs] = useState<Partial<Record<FilterId, string>>>({});
  const [filter, setFilter] = useState<FilterId | null>(null);
  const [intensity, setIntensity] = useState(85);
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  const [processing, setProcessing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<Exported | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [dragging, setDragging] = useState(false);

  const afterRef = useRef<HTMLCanvasElement>(null);
  const beforeRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const originalRef = useRef<ImageData | null>(null);
  const displayRef = useRef<ImageData | null>(null);
  const cacheRef = useRef(new Map<FilterId, ImageData>());
  const frameRef = useRef(0);

  // Revoke export object URLs.
  useEffect(() => () => { if (exported) URL.revokeObjectURL(exported.url); }, [exported]);
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.src); }, [img]);

  const load = useCallback(async (picked: File) => {
    const file = normalizeMediaFile(picked);
    const check = validateMedia(file, ['image']);
    if (!check.ok) { setError(check.error); return; }
    setError('');
    setLoading(true);
    setExported(null);
    try {
      const image = await loadImageFile(file);
      originalRef.current = imageToData(image, PREVIEW_MAX_SIDE);
      displayRef.current = new ImageData(originalRef.current.width, originalRef.current.height);
      cacheRef.current.clear();
      setSource(file);
      setImg(image);
      setThumbs({});
      setFilter(prev => prev ?? 'electric-blue');
      setVersion(v => v + 1);
      // Thumbnails are real renders of this photo; build them after first paint.
      window.setTimeout(() => setThumbs(renderThumbnails(image, 112)), 30);
    } catch (err) {
      setError(errorMessage(err, 'This photo could not be opened.'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Draw the original into the "before" canvas.
  useEffect(() => {
    if (originalRef.current && beforeRef.current) dataToCanvas(originalRef.current, beforeRef.current);
  }, [version, compare]);

  // Render the processed preview whenever filter/intensity/photo changes.
  useEffect(() => {
    const original = originalRef.current;
    const display = displayRef.current;
    const canvas = afterRef.current;
    if (!original || !display || !canvas) return;
    if (!filter) { dataToCanvas(original, canvas); return; }
    const draw = (filtered: ImageData) => {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = requestAnimationFrame(() => dataToCanvas(blendInto(display, original, filtered, intensity / 100), canvas));
    };
    const cached = cacheRef.current.get(filter);
    if (cached) { draw(cached); return; }
    setProcessing(true);
    const t = window.setTimeout(() => {
      const filtered = renderFilter(original, filter);
      cacheRef.current.set(filter, filtered);
      setProcessing(false);
      draw(filtered);
    }, 16);
    return () => window.clearTimeout(t);
  }, [filter, intensity, version]);

  // Any edit invalidates a previous export.
  useEffect(() => { setExported(null); }, [filter, intensity, version]);

  const onSplitPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (!compare || !stageRef.current) return;
    if (e.type === 'pointerdown') (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    if (e.type === 'pointermove' && e.buttons === 0 && e.pointerType === 'mouse') return;
    const canvas = afterRef.current;
    const rect = (canvas ?? stageRef.current).getBoundingClientRect();
    setSplit(Math.round(Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100))));
  };

  const reset = () => {
    setFilter(null);
    setIntensity(85);
    setCompare(false);
    setSplit(50);
    toast('Reset to the original photo.', 'info');
  };

  const doExport = async (): Promise<Exported | null> => {
    if (!img || !filter || !source) return null;
    if (exported) return exported;
    setExporting(true);
    try {
      const { blob, width, height } = await exportFiltered(img, filter, intensity / 100);
      const base = source.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40) || 'photo';
      const file = new File([blob], `${base}-legends-hangout-${filter}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
      const result = { file, url: URL.createObjectURL(blob), width, height };
      setExported(result);
      toast(`Exported ${width}×${height} · ${formatBytes(blob.size)}.`);
      return result;
    } catch (err) {
      toast(errorMessage(err, 'Export failed.'), 'error');
      return null;
    } finally {
      setExporting(false);
    }
  };

  const save = async () => {
    const result = await doExport();
    if (!result) return;
    const a = document.createElement('a');
    a.href = result.url;
    a.download = result.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('Saved to your device.');
  };

  const shareTo = async (kind: 'direct' | 'moment' | 'community') => {
    const result = await doExport();
    if (!result) return;
    openShare({ file: result.file, target: kind === 'direct' ? { kind: 'direct' } : kind === 'moment' ? { kind: 'moment' } : { kind: 'community' }, title: 'Share your edit' });
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
  const nativeShare = async () => {
    const result = await doExport();
    if (!result) return;
    try {
      if (!navigator.canShare?.({ files: [result.file] })) { toast('Your device can’t share files from the browser. Use Save instead.', 'info'); return; }
      await navigator.share({ files: [result.file], title: 'Legends Hangout edit' });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast('Sharing was not completed.', 'error');
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) load(f);
  };

  const def = FILTERS.find(f => f.id === filter);

  return (
    <div className="page studio-page">
      <PageHeader
        eyebrow="FILTER STUDIO"
        title="Make it legendary"
        subtitle="Ten cinematic filters, processed on your device. Photos only — video filters aren’t supported."
        actions={img ? (
          <MediaPickerButton className="btn btn-ghost" kinds={['image']} onPick={f => load(f)} onError={m => toast(m, 'error')}><RefreshCw size={16} aria-hidden="true" /> Change photo</MediaPickerButton>
        ) : <button type="button" className="btn btn-primary" onClick={openFilters}><Camera size={16} aria-hidden="true" /> Live camera filters</button>}
      />

      {!img ? (
        <div
          className={cx('dropzone studio-drop', dragging && 'dragging')}
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="dropzone-icon" aria-hidden="true">{loading ? <Spinner size={26} label="Opening photo" /> : <WandSparkles size={28} />}</span>
          <b>Choose a photo to edit</b>
          <small>JPEG, PNG, WebP or GIF up to 20 MB. Your photo never leaves this device while editing.</small>
          <MediaPickerButton className="btn btn-primary" kinds={['image']} onPick={f => load(f)} onError={setError} disabled={loading}>
            <ImagePlus size={16} aria-hidden="true" /> Upload a photo
          </MediaPickerButton>
          <small className="muted hide-mobile">or drag a photo here</small>
          {error && <p className="form-error" role="alert"><CircleAlert size={15} aria-hidden="true" /> {error}</p>}
          <div className="filter-preview-row" aria-hidden="true">
            {FILTERS.map(f => <span key={f.id} className="filter-swatch" style={{ background: `linear-gradient(135deg, ${f.swatch[0]}, ${f.swatch[1]})` }} title={f.name} />)}
          </div>
        </div>
      ) : (
        <div className="studio-layout">
          <Panel className="studio-stage-panel">
            <div className="studio-stage-wrap">
              <div
                ref={stageRef}
                className={cx('studio-stage', compare && 'comparing')}
                onPointerDown={onSplitPointer}
                onPointerMove={onSplitPointer}
              >
                <canvas ref={afterRef} className="studio-canvas" role="img" aria-label={def ? `Photo with ${def.name} at ${intensity}% intensity` : 'Original photo'} />
                {compare && (
                  <>
                    <canvas ref={beforeRef} className="studio-canvas before" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} aria-hidden="true" />
                    <span className="split-line" style={{ left: `${split}%` }} aria-hidden="true"><i /></span>
                    <span className="stage-label left" aria-hidden="true">Before</span>
                    <span className="stage-label right" aria-hidden="true">After</span>
                  </>
                )}
                {processing && <span className="stage-busy"><Spinner size={16} label="Applying filter" /> Applying…</span>}
              </div>
            </div>
            {compare && (
              <label className="slider-field">
                <span>Before / after split</span>
                <input type="range" min={0} max={100} value={split} onChange={e => setSplit(Number(e.target.value))} aria-valuetext={`${split}% original`} />
              </label>
            )}
            <div className="studio-toolbar">
              <button type="button" className={cx('btn btn-ghost btn-sm', compare && 'active')} aria-pressed={compare} onClick={() => setCompare(v => !v)} disabled={!filter}><Columns2 size={15} aria-hidden="true" /> Compare</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> Reset</button>
              <span className="muted small">{source?.name} · {img.naturalWidth}×{img.naturalHeight}</span>
            </div>
          </Panel>

          <div className="studio-controls">
            <Panel title="Filters" subtitle={def ? def.description : 'Original photo — choose a filter.'}>
              <div className="filter-strip" role="group" aria-label="Choose a filter">
                {FILTERS.map(f => (
                  <button key={f.id} type="button" className={cx('filter-chip', filter === f.id && 'active')} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                    <span className="filter-thumb" style={{ background: `linear-gradient(135deg, ${f.swatch[0]}, ${f.swatch[1]})` }}>
                      {thumbs[f.id] && <img src={thumbs[f.id]} alt="" />}
                    </span>
                    <span>{f.name}</span>
                  </button>
                ))}
              </div>
              <label className="slider-field">
                <span>Intensity <b>{intensity}%</b></span>
                <input type="range" min={0} max={100} value={intensity} onChange={e => setIntensity(Number(e.target.value))} disabled={!filter} aria-valuetext={`${intensity}%`} />
              </label>
            </Panel>

            <Panel title="Export & share" subtitle={`Full quality up to ${EXPORT_MAX_SIDE}px on the long side.`}>
              {exported && (
                <div className="export-result">
                  <img src={exported.url} alt="Exported result" />
                  <div><b>{exported.file.name}</b><small>{exported.width}×{exported.height} · {formatBytes(exported.file.size)} · JPEG</small><Pill tone="green">Ready</Pill></div>
                </div>
              )}
              <div className="export-actions">
                <button type="button" className="btn btn-primary" onClick={() => doExport()} disabled={!filter || exporting || Boolean(exported)}>
                  {exporting ? <Spinner size={15} label="Exporting" /> : <Sparkles size={16} aria-hidden="true" />} {exported ? 'Exported' : 'Export photo'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={save} disabled={!filter || exporting}><Download size={16} aria-hidden="true" /> Save to device</button>
              </div>
              <div className="share-targets">
                <button type="button" className="share-target" onClick={() => shareTo('direct')} disabled={!filter || exporting}><MessageCircle size={18} aria-hidden="true" /><span>Messages</span></button>
                <button type="button" className="share-target" onClick={() => shareTo('moment')} disabled={!filter || exporting}><Camera size={18} aria-hidden="true" /><span>Moments</span></button>
                {mode !== 'live' && COMMUNITIES_ENABLED && <button type="button" className="share-target" onClick={() => shareTo('community')} disabled={!filter || exporting}><Globe size={18} aria-hidden="true" /><span>Community</span></button>}
                {canNativeShare && <button type="button" className="share-target" onClick={nativeShare} disabled={!filter || exporting}><Share2 size={18} aria-hidden="true" /><span>Device</span></button>}
              </div>
              {!filter && <p className="muted small">Choose a filter to export.</p>}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
