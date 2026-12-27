/**
 * Flames in chats: the day count on a chat row, the button in the chat header, and the sheet it opens
 * (today, next level, last 14 days, how it works). Flame Points and the shop stay behind SOCIAL_ENABLED.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Check, Clock, Hourglass, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { useStore, userOf } from '../../state/store';
import { countdown, cx } from '../../lib/util';
import { STREAKS_ENABLED } from '../../lib/features';
import { FlameIcon, type FlameLook } from './FlameIcon';
import { useFlames, useFlamesOptional } from './FlamesProvider';
import { contributed, dayLabel, dayNumber, FLAME_LEVELS, levelProgress, type StreakStatus } from './core';
import './flames.css';

const lookOf = (st: StreakStatus | null): FlameLook => (st?.level ? st.level.id : st?.wentOut ? 'out' : 'idle');
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** Day count for a chat in the list. Nothing until the flame is lit. */
export function FlameBadge({ friendId }: { friendId: string }) {
  const { state } = useStore();
  const st = useFlamesOptional()?.statusWith(friendId);
  if (!STREAKS_ENABLED || !st?.alive || !state.friendIds.includes(friendId)) return null;
  const label = `${days(st.count)} flame${st.expiring ? ', about to go out' : ''}`;
  return (
    <span className={cx('chat-flame', `fz-level-${lookOf(st)}`, st.expiring && 'expiring')} role="img" aria-label={label} title={label}>
      <FlameIcon level={lookOf(st)} size={16} animated={false} />{st.count}{st.expiring && <Hourglass size={11} aria-hidden="true" />}
    </span>
  );
}

/** Chat header: the flame with this friend, lit or not. Opens the details. */
export function FlameButton({ friendId }: { friendId: string }) {
  const { state } = useStore();
  const flames = useFlamesOptional();
  const [open, setOpen] = useState(false);
  if (!STREAKS_ENABLED || !flames?.ready || flames.rulesMissing || !state.friendIds.includes(friendId) || state.blockedIds.includes(friendId)) return null;
  const st = flames.statusWith(friendId);
  const name = userOf(state, friendId).displayName;
  return (
    <>
      <button type="button" className={cx('flame-btn', `fz-level-${lookOf(st)}`, st?.expiring && 'expiring')} onClick={() => setOpen(true)} aria-haspopup="dialog"
        aria-label={st?.alive ? `${days(st.count)} flame with ${name}${st.expiring ? ', about to go out' : ''}` : `Start a flame with ${name}`}>
        <FlameIcon level={lookOf(st)} size={22} />{st?.alive && <b>{st.count}</b>}
      </button>
      {open && <FlameSheet friendId={friendId} onClose={() => setOpen(false)} />}
    </>
  );
}

function FlameSheet({ friendId, onClose }: { friendId: string; onClose: () => void }) {
  const { state } = useStore();
  const flames = useFlames();
  const me = state.me.uid;
  const first = userOf(state, friendId).displayName.split(' ')[0];
  const s = flames.streakWith(friendId);
  const st = flames.statusWith(friendId);
  const today = st?.myToday ?? dayNumber(flames.now, flames.offsets[me] ?? 0);
  const theirToday = dayNumber(flames.now, flames.offsets[friendId] ?? 0);
  const alive = !!st?.alive;
  const mine = !!s && (alive ? st!.mine || st!.securedToday : contributed(s, me, today));
  const theirs = !!s && (alive ? st!.theirs || st!.securedToday : contributed(s, friendId, theirToday));
  const progress = levelProgress(st?.count ?? 0);

  const [history, setHistory] = useState<Map<number, string[]> | null>(null);
  const version = `${s?.lastDay}:${s?.last[me]?.day}:${s?.last[friendId]?.day}`;
  useEffect(() => {
    let current = true;
    flames.history(friendId, 21).then(d => { if (current) setHistory(new Map(d.map(x => [x.day, x.uids]))); }).catch(() => { if (current) setHistory(new Map()); });
    return () => { current = false; };
  }, [friendId, version]); // eslint-disable-line react-hooks/exhaustive-deps

  let note: { tone: string; icon: ReactNode; text: string };
  if (st?.securedToday) note = { tone: 'good', icon: <ShieldCheck size={16} aria-hidden="true" />, text: 'Safe for today. Keep it going tomorrow.' };
  else if (alive) note = {
    tone: st!.expiring ? 'warn' : '',
    icon: st!.expiring ? <TriangleAlert size={16} aria-hidden="true" /> : <Clock size={16} aria-hidden="true" />,
    text: `${mine ? `Waiting for ${first} to message.` : theirs ? 'Your turn. Send a message to keep it going.' : 'You both need to send a message.'} Goes out in ${countdown(st!.msLeft)}.`,
  };
  else if (mine) note = { tone: '', icon: <Clock size={16} aria-hidden="true" />, text: `Waiting for ${first} to message back today.` };
  else if (theirs) note = { tone: '', icon: <Clock size={16} aria-hidden="true" />, text: `${first} messaged today. Reply to light the flame.` };
  else note = { tone: '', icon: <Clock size={16} aria-hidden="true" />, text: st?.wentOut ? 'Your flame went out. Message each other today to light it again.' : 'Message each other today to light it.' };

  return (
    <Modal open onClose={onClose} title={`Flame with ${userOf(state, friendId).displayName}`} size="sm" variant="sheet">
      <div className={cx('flame-sheet', `fz-level-${lookOf(st)}`)}>
        <div className="flame-hero">
          <FlameIcon level={lookOf(st)} size={92} />
          <strong>{alive ? days(st!.count) : st?.wentOut ? 'Gone out' : 'Not lit yet'}</strong>
          {alive ? <span>{st!.level?.name}</span> : null}
          {!!s?.best && <small>Best: {days(s.best)}</small>}
        </div>
        {alive && (
          <div className="fz-progress">
            <div className="fz-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.pct)} aria-label={progress.next ? `Progress to ${progress.next.name}` : 'Highest level'}><span style={{ width: `${progress.pct}%` }} /></div>
            <small>{progress.next ? `${days(progress.toNext)} to ${progress.next.name}` : 'Highest level. Keep it burning.'}</small>
          </div>
        )}
        <ul className="flame-today" aria-label="Today">
          {([['You', mine], [first, theirs]] as const).map(([who, done], i) => (
            <li key={i} className={cx(done && 'done')}>{done ? <Check size={16} aria-hidden="true" /> : <span className="flame-dot" aria-hidden="true" />}<span><b>{who}</b><small>{done ? 'Messaged today' : 'Not yet today'}</small></span></li>
          ))}
        </ul>
        <p className={cx('fz-state', note.tone)} role="status">{note.icon} {note.text}</p>

        <h3>Last 14 days</h3>
        <div className="fz-history" role="list">
          {Array.from({ length: 14 }, (_, i) => today - 13 + i).map(d => {
            const who = history?.get(d) ?? [];
            const both = who.includes(me) && who.includes(friendId);
            const label = both ? 'You both messaged' : who.includes(me) ? 'Only you messaged' : who.includes(friendId) ? `Only ${first} messaged` : 'No messages';
            const date = new Date(`${dayLabel(d)}T12:00:00Z`);
            return (
              <div key={d} role="listitem" className={cx('fz-day', both ? 'both' : who.length ? 'partial' : 'none', d === today && 'today')} title={label}
                aria-label={`${date.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' })}: ${label}`}>
                <small>{date.toLocaleDateString([], { weekday: 'narrow', timeZone: 'UTC' })}</small>
                {both ? <FlameIcon level="rising" size={18} animated={false} /> : <span aria-hidden="true">{who.length ? '½' : '·'}</span>}
                <small>{date.getUTCDate()}</small>
              </div>
            );
          })}
        </div>

        <h3>How it works</h3>
        <ul className="plain-list">
          <li>A day counts when you <b>both</b> send at least one message to each other.</li>
          <li>Texts, photos, videos, voice messages and stickers all count.</li>
          <li>Miss a day and the flame goes out.</li>
        </ul>
        <ul className="flame-levels">
          {FLAME_LEVELS.map(l => <li key={l.id} className={cx(`fz-level-${l.id}`, st?.level?.id === l.id && 'current')} aria-current={st?.level?.id === l.id || undefined}><FlameIcon level={l.id} size={26} animated={false} /><b>{l.name}</b><small>{Number.isFinite(l.max) ? `Days ${l.min}–${l.max}` : `Day ${l.min}+`}</small></li>)}
        </ul>
      </div>
    </Modal>
  );
}
