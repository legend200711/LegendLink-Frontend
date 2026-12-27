import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Maximize2, Mic, MicOff, Phone, PhoneOff, SwitchCamera, Video, VideoOff } from 'lucide-react';
import type { AppUser } from '../../models';
import { Avatar } from '../../components/ui';
import { cx } from '../../lib/util';
import { clock } from './format';
import type { CallView } from './CallProvider';
import './calls.css';

function VideoTile({ stream, className, label }: { stream: MediaStream; className: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream; }, [stream]);
  return <video ref={ref} className={className} autoPlay playsInline muted aria-label={label} />;
}

function statusText(call: CallView, seconds: number): string {
  switch (call.phase) {
    case 'incoming': return call.kind === 'video' ? 'Incoming video call' : 'Incoming voice call';
    case 'starting': return 'Starting…';
    case 'ringing': return 'Ringing…';
    case 'connecting': return 'Connecting…';
    case 'reconnecting': return 'Reconnecting…';
    default: return clock(seconds);
  }
}

export function CallScreen({ call, other, me, onAnswer, onHangUp, onMute, onCamera, onFlip }: {
  call: CallView;
  other: AppUser;
  me: AppUser;
  onAnswer: (withCamera: boolean) => void;
  onHangUp: () => void;
  onMute: () => void;
  onCamera: () => void;
  onFlip: () => void;
}) {
  const [small, setSmall] = useState(false);
  const [now, setNow] = useState(Date.now());
  const audio = useRef<HTMLAudioElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const [mine, setMine] = useState<MediaStream | null>(null);

  useEffect(() => { setMine(call.camera ? new MediaStream([call.camera]) : null); }, [call.camera]);
  useEffect(() => {
    const el = audio.current;
    if (!el || !call.remote || el.srcObject === call.remote) return;
    el.srcObject = call.remote;
    el.play().catch(() => { /* starts with the first sound or tap */ });
  }, [call.remote]);
  useEffect(() => {
    if (!call.connectedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [call.connectedAt]);
  useEffect(() => { if (!small) main.current?.focus({ preventScroll: true }); }, [small, call.phase === 'incoming']); // eslint-disable-line react-hooks/exhaustive-deps

  const status = statusText(call, call.connectedAt ? Math.max(0, Math.floor((now - call.connectedAt) / 1000)) : 0);
  const showRemote = call.remoteCamera && !!call.remote && !!call.connectedAt;

  return createPortal(
    <>
      {/* Sound keeps playing while the call is minimised. */}
      <audio ref={audio} autoPlay hidden />
      {small ? (
        <div className="call-pill" role="group" aria-label={`Call with ${other.displayName}`}>
          <button type="button" className="call-pill-main" onClick={() => setSmall(false)} aria-label={`Return to call with ${other.displayName}`}>
            <Avatar user={other} size="sm" /><span><b>{other.displayName}</b><small>{status}</small></span><Maximize2 size={16} aria-hidden="true" />
          </button>
          <button type="button" className="call-btn end" onClick={onHangUp} aria-label="End call"><PhoneOff size={18} /></button>
        </div>
      ) : (
        <div className={cx('call-screen', showRemote && 'has-video')} role="dialog" aria-modal="true" aria-label={`${call.kind === 'video' ? 'Video' : 'Voice'} call with ${other.displayName}`}>
          {showRemote && <VideoTile stream={call.remote!} className="call-remote" label={`${other.displayName}’s video`} />}
          <header className="call-top">
            {call.phase !== 'incoming' && <button type="button" className="call-btn plain" onClick={() => setSmall(true)} aria-label="Minimise call and keep talking"><ChevronDown size={22} /></button>}
          </header>
          <div className="call-who">
            {!showRemote && <span className={cx('call-avatar', !call.connectedAt && 'pulsing')}><Avatar user={other} size="xl" /></span>}
            <h2>{other.displayName}</h2>
            <p role="status" aria-live={call.phase === 'connected' ? 'off' : 'polite'}>{status}</p>
          </div>
          {mine && <VideoTile stream={mine} className={cx('call-mine', call.facing === 'user' && 'mirror')} label={`Your video, ${me.displayName}`} />}
          <div className="call-controls">
            {call.phase === 'incoming' ? (
              <>
                <span><button type="button" className="call-btn end big" onClick={onHangUp} aria-label="Decline"><PhoneOff size={26} /></button><small aria-hidden="true">Decline</small></span>
                {call.kind === 'video' && <span><button type="button" className="call-btn big" onClick={() => onAnswer(false)} aria-label="Answer with voice only"><Phone size={24} /></button><small aria-hidden="true">Voice only</small></span>}
                <span><button ref={main} type="button" className="call-btn answer big" onClick={() => onAnswer(call.kind === 'video')} aria-label="Answer">{call.kind === 'video' ? <Video size={26} /> : <Phone size={26} />}</button><small aria-hidden="true">Answer</small></span>
              </>
            ) : (
              <>
                <button type="button" className={cx('call-btn', call.muted && 'on')} onClick={onMute} aria-pressed={call.muted} aria-label={call.muted ? 'Unmute' : 'Mute'}>{call.muted ? <MicOff size={22} /> : <Mic size={22} />}</button>
                <button type="button" className={cx('call-btn', call.camera && 'on')} onClick={onCamera} aria-pressed={!!call.camera} aria-label={call.camera ? 'Turn camera off' : 'Turn camera on'}>{call.camera ? <Video size={22} /> : <VideoOff size={22} />}</button>
                {call.camera && <button type="button" className="call-btn" onClick={onFlip} aria-label="Switch camera"><SwitchCamera size={22} /></button>}
                <button ref={main} type="button" className="call-btn end" onClick={onHangUp} aria-label="End call"><PhoneOff size={24} /></button>
              </>
            )}
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
