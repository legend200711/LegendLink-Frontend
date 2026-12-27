import { useEffect, useRef, useState } from 'react';
import { Pause, Mic, Send, Trash2 } from 'lucide-react';
import { Spinner } from '../../components/ui';
import { MAX_VOICE_MS, VoiceRecorder, microphoneError, type VoiceClip } from './voice';
import { duration } from './format';

/** Replaces the composer while a voice message is being recorded. */
export function VoiceRecorderBar({ onSend, onCancel, onError }: { onSend: (clip: VoiceClip) => void; onCancel: () => void; onError: (message: string) => void }) {
  const recorder = useRef<VoiceRecorder | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState<'starting' | 'recording' | 'finishing'>('starting');
  const handlers = useRef({ onSend, onCancel, onError });
  handlers.current = { onSend, onCancel, onError };

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    VoiceRecorder.start().then(r => {
      if (disposed) { r.cancel(); return; }
      recorder.current = r;
      setPhase('recording');
      timer = setInterval(() => {
        if (r.paused) return;
        const level = r.level();
        setLevels(l => [...l.slice(-59), level]);
        setElapsed(r.elapsed);
        if (r.elapsed >= MAX_VOICE_MS) { r.togglePause(); setPaused(true); }
      }, 100);
    }).catch(err => { if (!disposed) { handlers.current.onError(microphoneError(err)); handlers.current.onCancel(); } });
    return () => { disposed = true; clearInterval(timer); recorder.current?.cancel(); recorder.current = null; };
  }, []);

  const cancel = () => { recorder.current?.cancel(); recorder.current = null; onCancel(); };
  const send = async () => {
    const r = recorder.current;
    if (!r) return;
    if (r.elapsed < 700) { onError('Hold on a little longer to record a voice message.'); return; }
    recorder.current = null;
    setPhase('finishing');
    try { onSend(await r.stop()); } catch (err) { onError(microphoneError(err)); onCancel(); }
  };
  const full = elapsed >= MAX_VOICE_MS;

  return (
    <div className="voice-bar" role="group" aria-label="Recording a voice message" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } }}>
      <button type="button" className="icon-btn danger-text" onClick={cancel} aria-label="Discard recording"><Trash2 size={19} /></button>
      <span className={paused ? 'voice-dot paused' : 'voice-dot'} aria-hidden="true" />
      <time role="timer">{phase === 'starting' ? 'Allow mic…' : duration(elapsed)}</time>
      <div className="voice-live" aria-hidden="true">{levels.map((l, i) => <i key={i} style={{ height: `${Math.max(8, l * 100)}%` }} />)}</div>
      <button type="button" className="icon-btn" disabled={phase !== 'recording' || full} onClick={() => { recorder.current?.togglePause(); setPaused(p => !p); }} aria-label={paused ? 'Resume recording' : 'Pause recording'}>{paused ? <Mic size={19} /> : <Pause size={19} />}</button>
      <button type="button" className="send-btn" autoFocus onClick={send} disabled={phase !== 'recording'} aria-label="Send voice message">{phase === 'finishing' ? <Spinner size={17} label="Preparing" /> : <Send size={17} />}</button>
    </div>
  );
}
