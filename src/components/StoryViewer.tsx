import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Eye, Lock, Pause, Play, Send, Trash2, Users, UserRoundCheck, AudioLines } from 'lucide-react';
import type { NexusMoment } from '../models';
import { Modal } from './Modal';
import { Avatar, Pill } from './ui';
import { useConfirm, useToast } from './feedback';
import { useStore, userOf } from '../state/store';
import { countdown, cx, errorMessage, timeAgo } from '../lib/util';

export interface StoryGroup {
  ownerId: string;
  moments: NexusMoment[];
}

const IMAGE_DURATION = 5000;
const REACTIONS = ['🔥', '💙', '😂', '😮', '👏', '💯'];

export function StoryViewer({ groups, startGroup, startIndex = 0, onClose }: {
  groups: StoryGroup[];
  startGroup: number;
  startIndex?: number;
  onClose: () => void;
}) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [g, setG] = useState(startGroup);
  const [i, setI] = useState(startIndex);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState('');
  const [showViewers, setShowViewers] = useState(false);
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const startRef = useRef(0);
  const elapsedRef = useRef(0);

  const group = groups[g];
  const moment = group?.moments[i];
  const owner = group ? userOf(state, group.ownerId) : null;
  const isMine = group?.ownerId === state.me.uid;
  const live = state.moments.find(m => m.id === moment?.id) ?? moment;
  const expired = live ? live.expiresAt <= Date.now() : false;

  const next = useCallback(() => {
    if (!group) return;
    if (i < group.moments.length - 1) { setI(i + 1); return; }
    if (g < groups.length - 1) { setG(g + 1); setI(0); return; }
    onClose();
  }, [g, i, group, groups.length, onClose]);

  const prev = useCallback(() => {
    if (i > 0) { setI(i - 1); return; }
    if (g > 0) { const pg = groups[g - 1]; setG(g - 1); setI(pg.moments.length - 1); return; }
    setProgress(0);
    elapsedRef.current = 0;
    startRef.current = performance.now();
  }, [g, i, groups]);

  // Reset timing and record a view when the moment changes.
  useEffect(() => {
    if (!moment) return;
    setProgress(0);
    elapsedRef.current = 0;
    startRef.current = performance.now();
    setShowViewers(false);
    actions.markMomentViewed(moment.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment?.id, actions]);

  // Image moments: timed progress. Audio/video: driven by the media element.
  useEffect(() => {
    if (!moment || moment.mediaKind !== 'image' || paused) return;
    startRef.current = performance.now() - elapsedRef.current;
    let frame = 0;
    const tick = (t: number) => {
      elapsedRef.current = t - startRef.current;
      const p = Math.min(1, elapsedRef.current / IMAGE_DURATION);
      setProgress(p);
      if (p >= 1) { next(); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moment?.id, moment?.mediaKind, paused, next]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !moment || moment.mediaKind === 'image') return;
    if (paused) el.pause();
    else el.play().catch(() => setPaused(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, moment?.id]);

  if (!group || !moment || !owner || !live) return null;

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    if (e.key === ' ') { e.preventDefault(); setPaused(p => !p); }
  };

  const sendReply = async (e: FormEvent) => {
    e.preventDefault();
    const text = reply.trim();
    if (!text) return;
    try {
      await actions.replyToMoment(live.id, text);
      setReply('');
      toast(`Reply sent privately to ${owner.displayName.split(' ')[0]}.`);
      setPaused(false);
    } catch (err) {
      toast(errorMessage(err, 'Reply could not be sent.'), 'error');
    }
  };

  const remove = async () => {
    setPaused(true);
    const ok = await confirm({ title: 'Delete this Moment?', body: 'It will be removed for everyone who can see it and from your archive.', confirmLabel: 'Delete Moment', tone: 'danger' });
    if (!ok) { setPaused(false); return; }
    actions.deleteMoment(live.id);
    toast('Moment deleted.');
    if (group.moments.length <= 1) onClose();
    else next();
  };

  const remaining = live.expiresAt - Date.now();
  const audienceLabel = live.audience === 'friends' ? 'Friends' : live.audience === 'private' ? 'Only you' : `${live.selectedUids?.length ?? 0} people`;
  const myReactions = Object.entries(live.reactions).filter(([, uids]) => uids.includes(state.me.uid)).map(([e]) => e);
  const allowInteractions = !isMine && !expired;

  return (
    <Modal
      open
      onClose={onClose}
      variant="fullscreen"
      size="xl"
      className="story-modal"
      title={(
        <span className="story-title">
          <Avatar user={owner} framed size="sm" />
          <span>
            <b>{isMine ? 'Your Moment' : owner.displayName}</b>
            <small>{timeAgo(live.createdAt)} · {expired ? 'Expired' : `${countdown(remaining)} left`}</small>
          </span>
        </span>
      )}
    >
      <div className="story-stage" onKeyDown={onKey}>
        <div className="story-progress" aria-hidden="true">
          {group.moments.map((m, k) => (
            <span key={m.id}><i style={{ width: `${k < i ? 100 : k === i ? progress * 100 : 0}%` }} /></span>
          ))}
        </div>
        <p className="sr-only" aria-live="polite">Moment {i + 1} of {group.moments.length} from {owner.displayName}</p>

        <div className="story-media">
          {live.mediaKind === 'image' && <img src={live.mediaUrl} alt={live.caption ?? `Moment from ${owner.displayName}`} />}
          {live.mediaKind === 'video' && (
            <video
              ref={mediaRef}
              key={live.id}
              src={live.mediaUrl}
              playsInline
              autoPlay
              onTimeUpdate={e => { const v = e.currentTarget; if (v.duration) setProgress(v.currentTime / v.duration); }}
              onEnded={next}
              aria-label={live.caption ?? 'Video moment'}
            />
          )}
          {live.mediaKind === 'audio' && (
            <div className="story-audio">
              <span className={cx('audio-orb', !paused && 'playing')} aria-hidden="true"><AudioLines size={42} /></span>
              <b>{live.mediaName ?? 'Audio moment'}</b>
              <audio
                ref={mediaRef}
                key={live.id}
                src={live.mediaUrl}
                autoPlay
                onTimeUpdate={e => { const a = e.currentTarget; if (a.duration) setProgress(a.currentTime / a.duration); }}
                onEnded={next}
                aria-label={live.caption ?? 'Audio moment'}
              />
            </div>
          )}
          {expired && <Pill tone="muted" className="story-expired">Expired · visible only in your archive</Pill>}
          <button type="button" className="story-nav story-prev" onClick={prev} aria-label="Previous moment"><ChevronLeft size={28} aria-hidden="true" /></button>
          <button type="button" className="story-nav story-next" onClick={next} aria-label="Next moment"><ChevronRight size={28} aria-hidden="true" /></button>
        </div>

        {live.caption && <p className="story-caption">{live.caption}</p>}

        <div className="story-bar">
          <button type="button" className="icon-btn story-pause" onClick={() => setPaused(p => !p)} aria-label={paused ? 'Play' : 'Pause'} aria-pressed={paused}>
            {paused ? <Play size={18} /> : <Pause size={18} />}
          </button>

          {allowInteractions && (
            <>
              {state.settings.moments.allowReactions && (
                <div className="story-reactions" role="group" aria-label="React to this Moment">
                  {REACTIONS.map(e => (
                    <button key={e} type="button" aria-pressed={myReactions.includes(e)} className={cx(myReactions.includes(e) && 'active')} onClick={() => actions.toggleMomentReaction(live.id, e)}>
                      <span aria-hidden="true">{e}</span><span className="sr-only">React {e}</span>
                    </button>
                  ))}
                </div>
              )}
              <form className="story-reply" onSubmit={sendReply}>
                <label className="sr-only" htmlFor="story-reply-input">Reply privately to {owner.displayName}</label>
                <input
                  id="story-reply-input"
                  value={reply}
                  onChange={e => setReply(e.target.value)}
                  onFocus={() => setPaused(true)}
                  onBlur={() => !reply && setPaused(false)}
                  placeholder={`Reply privately to ${owner.displayName.split(' ')[0]}…`}
                  maxLength={500}
                />
                <button type="submit" className="send-btn" aria-label="Send private reply" disabled={!reply.trim()}><Send size={16} /></button>
              </form>
            </>
          )}

          {isMine && (
            <div className="story-owner">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setShowViewers(v => !v); setPaused(true); }} aria-expanded={showViewers}>
                <Eye size={15} aria-hidden="true" /> {live.viewerIds.length} {live.viewerIds.length === 1 ? 'view' : 'views'}
              </button>
              <Pill tone="muted">{live.audience === 'private' ? <Lock size={12} aria-hidden="true" /> : live.audience === 'selected' ? <UserRoundCheck size={12} aria-hidden="true" /> : <Users size={12} aria-hidden="true" />} {audienceLabel}</Pill>
              <button type="button" className="icon-btn" onClick={remove} aria-label="Delete this Moment"><Trash2 size={17} /></button>
            </div>
          )}
        </div>

        {isMine && showViewers && (
          <div className="story-viewers">
            <b>Seen by</b>
            {live.viewerIds.length === 0 && <p className="muted small">No views yet.</p>}
            <ul>
              {live.viewerIds.map(v => {
                const u = userOf(state, v);
                const reacted = Object.entries(live.reactions).filter(([, ids]) => ids.includes(v)).map(([e]) => e).join(' ');
                return <li key={v}><Avatar user={u} size="xs" /> {u.displayName} {reacted && <span aria-label={`reacted ${reacted}`}>{reacted}</span>}</li>;
              })}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
