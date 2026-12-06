import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AudioLines, Image as ImageIcon, Video } from 'lucide-react';
import type { MediaKind } from '../types';
import { Modal } from './Modal';
import { ACCEPT_ALL, kindLabel, normalizeMediaFile, validateMedia } from '../lib/media';
import { cx, formatBytes } from '../lib/util';

/**
 * The universal media picker. Selects EXISTING files from the device
 * (photos, videos, audio) — users never have to create media in Legends Hangout.
 */
export function MediaPickerButton({
  onPick,
  onError,
  kinds,
  children,
  className = 'btn btn-ghost',
  label,
  disabled,
}: {
  onPick: (file: File, kind: MediaKind) => void;
  onError: (message: string) => void;
  kinds?: MediaKind[];
  children: ReactNode;
  className?: string;
  label?: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const accept = kinds ? kinds.map(k => `${k}/*`).join(',') : ACCEPT_ALL;
  return (
    <>
      <button type="button" className={className} onClick={() => inputRef.current?.click()} aria-label={label} disabled={disabled}>
        {children}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        hidden
        tabIndex={-1}
        onChange={e => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (!picked) return;
          const file = normalizeMediaFile(picked);
          const check = validateMedia(file, kinds);
          if (check.ok) onPick(file, check.kind);
          else onError(check.error);
        }}
      />
    </>
  );
}

/** Object URL for a File that is revoked automatically. */
export function useObjectUrl(file: File | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

export function KindIcon({ kind, size = 16 }: { kind: MediaKind; size?: number }) {
  return kind === 'image' ? <ImageIcon size={size} aria-hidden="true" /> : kind === 'video' ? <Video size={size} aria-hidden="true" /> : <AudioLines size={size} aria-hidden="true" />;
}

/** Preview of a picked file before it is sent or published. */
export function FilePreview({ file, kind, className }: { file: File; kind: MediaKind; className?: string }) {
  const url = useObjectUrl(file);
  if (!url) return <div className={cx('file-preview', className)} />;
  return (
    <div className={cx('file-preview', `file-preview-${kind}`, className)}>
      {kind === 'image' && <img src={url} alt={`Preview of ${file.name}`} />}
      {kind === 'video' && <video src={url} controls playsInline preload="metadata" aria-label={`Preview of ${file.name}`} />}
      {kind === 'audio' && (
        <div className="audio-preview">
          <span className="audio-art" aria-hidden="true"><AudioLines size={30} /></span>
          <audio src={url} controls preload="metadata" aria-label={`Preview of ${file.name}`} />
        </div>
      )}
    </div>
  );
}

export function FileMeta({ file, kind }: { file: File; kind: MediaKind }) {
  return (
    <dl className="file-meta">
      <div><dt>File</dt><dd title={file.name}>{file.name}</dd></div>
      <div><dt>Size</dt><dd>{formatBytes(file.size)}</dd></div>
      <div><dt>Type</dt><dd><KindIcon kind={kind} size={13} /> {kindLabel(kind)} · {file.type || 'unknown'}</dd></div>
    </dl>
  );
}

/** Displays a shared/sent media item. Images open in an accessible lightbox. */
export function MediaView({ url, kind, name, className, compact }: { url: string; kind: MediaKind; name?: string; className?: string; compact?: boolean }) {
  const [zoom, setZoom] = useState(false);
  if (kind === 'image') {
    return (
      <>
        <button type="button" className={cx('media-view', 'media-image', compact && 'compact', className)} onClick={() => setZoom(true)} aria-label={`Open ${name ?? 'photo'} full size`}>
          <img src={url} alt={name ?? 'Shared photo'} loading="lazy" />
        </button>
        <Modal open={zoom} onClose={() => setZoom(false)} title={name ?? 'Photo'} variant="fullscreen" size="xl" className="lightbox">
          <img src={url} alt={name ?? 'Shared photo'} className="lightbox-img" />
        </Modal>
      </>
    );
  }
  if (kind === 'video') {
    return <video className={cx('media-view', 'media-video', className)} src={url} controls playsInline preload="metadata" aria-label={name ?? 'Shared video'} />;
  }
  return (
    <div className={cx('media-view', 'media-audio', className)}>
      <span className="audio-art" aria-hidden="true"><AudioLines size={18} /></span>
      <div>
        {name && <small>{name}</small>}
        <audio src={url} controls preload="metadata" aria-label={name ?? 'Shared audio'} />
      </div>
    </div>
  );
}
