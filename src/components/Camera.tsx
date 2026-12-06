/**
 * Full-screen camera: live preview from the device camera, flip front/back,
 * shutter, or pick from the gallery. The captured photo goes to the share flow,
 * where the user chooses to send it to a friend, a group, a community or post it as a Moment.
 */
import { useEffect, useRef, useState } from 'react';
import { Images, RefreshCw, Sparkles, X, Zap, ZapOff } from 'lucide-react';
import { MediaPickerButton } from './Media';
import { useToast } from './feedback';

type Facing = 'user' | 'environment';

export function CameraScreen({ open, onClose, onCapture, onOpenFilters }: { open: boolean; onClose: () => void; onCapture: (file: File) => void; onOpenFilters?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const toast = useToast();
  const [facing, setFacing] = useState<Facing>('user');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [flash, setFlash] = useState(false);
  const [flashOn, setFlashOn] = useState(false);
  const [canFlip, setCanFlip] = useState(false);

  // Start / restart the stream.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setReady(false); setError('');
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('This browser can’t open the camera. Pick a photo or video from your gallery instead.'); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) { v.srcObject = stream; await v.play().catch(() => {}); }
        setReady(true);
        navigator.mediaDevices.enumerateDevices?.().then(d => { if (!cancelled) setCanFlip(d.filter(x => x.kind === 'videoinput').length > 1); }).catch(() => {});
      } catch (err) {
        const name = (err as DOMException)?.name;
        setError(name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Camera access is blocked. Allow the camera for this site in your browser settings, or pick from your gallery.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'No camera was found on this device. Pick a photo or video from your gallery instead.'
            : 'The camera couldn’t start. Pick a photo or video from your gallery instead.');
      }
    };
    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    };
  }, [open, facing]);

  // Escape closes; lock page scroll.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.classList.add('camera-open');
    return () => { window.removeEventListener('keydown', onKey); document.body.classList.remove('camera-open'); };
  }, [open, onClose]);

  if (!open) return null;

  const snap = () => {
    const v = videoRef.current;
    if (!v || !ready || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth; canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facing === 'user') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0);
    if (flashOn) setFlash(true);
    canvas.toBlob(blob => {
      setFlash(false);
      if (!blob) { toast('Could not capture the photo.', 'error'); return; }
      onCapture(new File([blob], `snap-${Date.now()}.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.9);
  };

  return (
    <div className="camera-screen" role="dialog" aria-modal="true" aria-label="Camera">
      <video ref={videoRef} className={facing === 'user' ? 'mirror' : undefined} playsInline muted autoPlay aria-hidden="true" />
      {flash && <div className="camera-flash" aria-hidden="true" />}
      {!ready && !error && <p className="camera-msg">Starting camera…</p>}
      {error && <p className="camera-msg" role="alert">{error}</p>}

      <div className="camera-top">
        <button type="button" className="cam-btn" onClick={onClose} aria-label="Close camera"><X size={24} /></button>
        <div className="camera-top-right">
          {ready && facing === 'user' && (
            <button type="button" className={flashOn ? 'cam-btn on' : 'cam-btn'} onClick={() => setFlashOn(f => !f)} aria-pressed={flashOn} aria-label="Screen flash">
              {flashOn ? <Zap size={22} /> : <ZapOff size={22} />}
            </button>
          )}
          {canFlip && <button type="button" className="cam-btn" onClick={() => setFacing(f => (f === 'user' ? 'environment' : 'user'))} aria-label="Flip camera"><RefreshCw size={22} /></button>}
        </div>
      </div>

      <div className="camera-bottom">
        <MediaPickerButton className="cam-btn" kinds={['image', 'video']} onPick={file => onCapture(file)} onError={m => toast(m, 'error')} label="Pick from gallery">
          <Images size={24} aria-hidden="true" />
        </MediaPickerButton>
        <button type="button" className="shutter" onClick={snap} disabled={!ready} aria-label="Take photo"><span /></button>
        {onOpenFilters
          ? <button type="button" className="cam-btn cam-filters" onClick={onOpenFilters} aria-label="Open Filters Studio"><Sparkles size={24} /></button>
          : <span className="cam-spacer" aria-hidden="true" />}
      </div>
    </div>
  );
}
