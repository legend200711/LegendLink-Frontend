import { useEffect, useRef, useState } from 'react';
import { Mic, Music, Pause, Play } from 'lucide-react';
import { cx } from '../../lib/util';
import { duration } from './format';

/** Only one message plays at a time. */
let playing: HTMLAudioElement | null = null;
const SPEEDS = [1, 1.5, 2];

export function AudioPlayer({ url, name, voice, durationMs, peaks }: { url: string; name: string; voice?: boolean; durationMs?: number; peaks?: number[] }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [total, setTotal] = useState((durationMs ?? 0) / 1000);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const tick = () => { setAt(audio.current?.currentTime ?? 0); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on]);
  useEffect(() => { const el = audio.current; return () => { if (playing === el) playing = null; el?.pause(); }; }, []);

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (!el.paused) { el.pause(); return; }
    if (playing && playing !== el) playing.pause();
    playing = el;
    el.playbackRate = speed;
    el.play().catch(() => setFailed(true));
  };
  const seek = (seconds: number) => { if (audio.current) audio.current.currentTime = seconds; setAt(seconds); };
  const nextSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audio.current) audio.current.playbackRate = next;
  };
  const progress = total ? Math.min(1, at / total) : 0;
  const label = voice ? 'voice message' : name;

  return (
    <div className={cx('audio-player', voice && 'voice')}>
      <audio ref={audio} src={url} preload="metadata"
        onPlay={() => setOn(true)} onPause={() => setOn(false)}
        onEnded={() => { setOn(false); seek(0); }}
        onError={() => setFailed(true)}
        onLoadedMetadata={e => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setTotal(d); }} />
      <button type="button" className="audio-play" onClick={toggle} disabled={failed} aria-label={`${on ? 'Pause' : 'Play'} ${label}`}>{on ? <Pause size={18} /> : <Play size={18} />}</button>
      <div className="audio-main">
        {!voice && <b className="clamp-1"><Music size={12} aria-hidden="true" /> {name}</b>}
        <div className="audio-track">
          {peaks?.length
            ? <span className="audio-wave" aria-hidden="true">{peaks.map((p, i) => <i key={i} className={cx((i + 0.5) / peaks.length <= progress && 'done')} style={{ height: `${Math.max(10, p)}%` }} />)}</span>
            : <span className="audio-line" aria-hidden="true"><i style={{ width: `${progress * 100}%` }} /></span>}
          <input type="range" min={0} max={total || 1} step={0.1} value={Math.min(at, total || 1)} onChange={e => seek(Number(e.target.value))} aria-label={`Position in ${label}`} aria-valuetext={`${duration(at * 1000)} of ${duration(total * 1000)}`} disabled={failed || !total} />
        </div>
        <span className="audio-meta">
          {failed ? 'Can’t play this audio' : duration((on || at ? at : total) * 1000)}
          {voice && !on && at === 0 && !failed && <Mic size={11} aria-hidden="true" />}
        </span>
      </div>
      {(on || at > 0) && <button type="button" className="audio-speed" onClick={nextSpeed} aria-label={`Playback speed ${speed}×`}>{speed}×</button>}
    </div>
  );
}
