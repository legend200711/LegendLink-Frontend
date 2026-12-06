import { useMemo, useState } from 'react';
import { Archive, AudioLines, Type, Camera, Clock, Eye, Lock, Plus, Settings, Trash2, UserRoundCheck, Users, Video } from 'lucide-react';
import type { NexusMoment } from '../models';
import { Avatar, DemoBadge, EmptyState, PageHeader, Panel, Pill, TabPanel, Tabs } from '../components/ui';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { TextMomentModal } from '../components/TextMoment';
import { useStore, userOf } from '../state/store';
import { hasUnseen, myMoments, storyGroups } from '../state/selectors';
import { navigate } from '../lib/router';
import { countdown, cx, timeAgo, timeAgoLong } from '../lib/util';

export function MomentsPage({ tab: routeTab }: { tab?: string }) {
  const { state, actions, mode } = useStore();
  const { openShare, openStories } = useOverlays();
  const toast = useToast();
  const confirm = useConfirm();
  const tab = routeTab === 'archive' ? 'archive' : 'feed';
  const groups = useMemo(() => storyGroups(state), [state]);
  const mine = myMoments(state);
  const me = state.me;
  const [textOpen, setTextOpen] = useState(false);

  const share = () => openShare({ target: { kind: 'moment' }, title: 'New Moment' });

  const remove = async (m: NexusMoment) => {
    const ok = await confirm({ title: 'Delete this Moment?', body: m.expiresAt > Date.now() ? 'It will disappear for everyone who can see it and from your archive.' : 'It will be permanently removed from your archive.', confirmLabel: 'Delete', tone: 'danger' });
    if (!ok) return;
    actions.deleteMoment(m.id);
    toast('Moment deleted.');
  };

  const openMine = (list: NexusMoment[], index: number) => openStories([{ ownerId: me.uid, moments: list }], 0, index);

  return (
    <div className="page">
      <PageHeader
        eyebrow="24-HOUR SHARING"
        title="Moments"
        badge={mode === 'demo' ? <DemoBadge hint="Demo mode: Moments are simulated locally." /> : undefined}
        subtitle="Photos, videos and text that disappear after 24 hours. You choose who sees each one."
        actions={<div className="btn-row"><button type="button" className="btn btn-ghost" onClick={() => setTextOpen(true)}><Type size={16} aria-hidden="true" /> Text Moment</button><button type="button" className="btn btn-primary" onClick={share}><Plus size={16} aria-hidden="true" /> Photo or video</button></div>}
      />
      <Tabs idBase="moments" label="Moments views" value={tab} onChange={t => navigate(t === 'feed' ? '/moments' : '/moments/archive', { replace: true })} tabs={[
        { value: 'feed', label: 'Your circle', count: groups.filter(g => hasUnseen(state, g)).length },
        { value: 'archive', label: 'My Moments' },
      ]} />
      <TabPanel idBase="moments" value={tab}>
        {tab === 'feed' ? (
          <div className="stack">
            <Panel>
              <div className="story-rail large">
                <button type="button" className="story-chip add" onClick={() => (mine.active.length ? openMine([...mine.active].reverse(), 0) : share())}>
                  <span className={cx('story-ring', mine.active.length ? 'seen mine' : 'empty')}><Avatar user={me} size="lg" />{!mine.active.length && <i className="story-plus" aria-hidden="true"><Plus size={12} /></i>}</span>
                  <b>{mine.active.length ? 'You' : 'Add moment'}</b>
                  <small>{mine.active.length ? `${mine.active.length} active` : 'Share an update'}</small>
                </button>
                {groups.map((g, idx) => {
                  const owner = userOf(state, g.ownerId);
                  return (
                    <button type="button" key={g.ownerId} className="story-chip" onClick={() => openStories(groups, idx)} aria-label={`View ${owner.displayName}'s moments${hasUnseen(state, g) ? ', new' : ''}`}>
                      <span className={cx('story-ring', hasUnseen(state, g) ? 'unseen' : 'seen')}><Avatar user={owner} size="lg" /></span>
                      <b>{owner.displayName.split(' ')[0]}</b>
                      <small>{g.moments.length} {g.moments.length === 1 ? 'moment' : 'moments'}</small>
                    </button>
                  );
                })}
              </div>
            </Panel>

            {groups.length ? (
              <div className="moment-grid">
                {groups.flatMap((g, gi) => g.moments.map((m, mi) => ({ m, gi, mi }))).sort((a, b) => b.m.createdAt - a.m.createdAt).map(({ m, gi, mi }) => {
                  const owner = userOf(state, m.ownerId);
                  const unseen = !m.viewerIds.includes(me.uid);
                  return (
                    <button type="button" key={m.id} className={cx('moment-card', unseen && 'unseen')} onClick={() => openStories(groups, gi, mi)} aria-label={`Moment from ${owner.displayName}, ${timeAgoLong(m.createdAt)}${unseen ? ', not viewed' : ''}`}>
                      <MomentThumb m={m} />
                      <span className="moment-card-info">
                        <span className="moment-owner"><Avatar user={owner} size="xs" /> {owner.displayName}</span>
                        {m.caption && <span className="moment-caption clamp-2">{m.caption}</span>}
                        <span className="moment-meta"><Clock size={11} aria-hidden="true" /> {timeAgo(m.createdAt)} · {countdown(m.expiresAt - Date.now())} left</span>
                      </span>
                      {unseen && <span className="new-dot" aria-hidden="true">NEW</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon={<Camera size={26} />} title="No Moments from your circle" body="When friends share Moments, they show up here for 24 hours." action={<button type="button" className="btn btn-primary" onClick={share}><Plus size={15} aria-hidden="true" /> Share the first one</button>} />
            )}
          </div>
        ) : (
          <div className="stack">
            <Panel title="Active now" subtitle={mine.active.length ? `${mine.active.length} live · expire 24 hours after posting` : undefined} action={<a className="link-btn" href="#/settings/moments"><Settings size={14} aria-hidden="true" /> Audience defaults</a>}>
              {mine.active.length ? (
                <div className="moment-grid">
                  {mine.active.map((m, i) => <OwnMomentCard key={m.id} m={m} onOpen={() => openMine(mine.active, i)} onDelete={() => remove(m)} />)}
                </div>
              ) : (
                <EmptyState compact icon={<Camera size={20} />} title="No active Moments" body="Share a photo, video or audio clip that lasts 24 hours." action={<button type="button" className="btn btn-primary btn-sm" onClick={share}><Plus size={14} aria-hidden="true" /> Share a Moment</button>} />
              )}
            </Panel>
            <Panel title={<><Archive size={16} aria-hidden="true" /> Archive</>} subtitle="Expired Moments are no longer visible to anyone else. Only you can see them here.">
              {mine.expired.length ? (
                <div className="moment-grid">
                  {mine.expired.map((m, i) => <OwnMomentCard key={m.id} m={m} expired onOpen={() => openMine(mine.expired, i)} onDelete={() => remove(m)} />)}
                </div>
              ) : <EmptyState compact icon={<Archive size={20} />} title="Your archive is empty" body="Moments move here after they expire." />}
            </Panel>
          </div>
        )}
      </TabPanel>
      <TextMomentModal open={textOpen} onClose={() => setTextOpen(false)} />
    </div>
  );
}

function MomentThumb({ m }: { m: NexusMoment }) {
  return (
    <span className={cx('moment-thumb', `kind-${m.mediaKind}`)} aria-hidden="true">
      {m.mediaKind === 'image' && <img src={m.mediaUrl} alt="" loading="lazy" />}
      {m.mediaKind === 'video' && <><video src={m.mediaUrl} muted preload="metadata" playsInline /><span className="thumb-kind"><Video size={14} /></span></>}
      {m.mediaKind === 'audio' && <span className="thumb-audio"><AudioLines size={30} /><small>{m.mediaName ?? 'Audio'}</small></span>}
    </span>
  );
}

function OwnMomentCard({ m, expired, onOpen, onDelete }: { m: NexusMoment; expired?: boolean; onOpen: () => void; onDelete: () => void }) {
  const reactions = Object.entries(m.reactions).reduce((n, [, u]) => n + u.length, 0);
  const audience = m.audience === 'friends'
    ? <><Users size={11} aria-hidden="true" /> Friends</>
    : m.audience === 'private'
      ? <><Lock size={11} aria-hidden="true" /> Only me</>
      : <><UserRoundCheck size={11} aria-hidden="true" /> {m.selectedUids?.length ?? 0} people</>;
  return (
    <div className={cx('moment-card own', expired && 'expired')}>
      <button type="button" className="moment-open" onClick={onOpen} aria-label={`Open Moment from ${timeAgoLong(m.createdAt)}${expired ? ' (expired)' : ''}`}>
        <MomentThumb m={m} />
        {expired ? <Pill tone="muted" className="moment-state">Expired · {timeAgo(m.expiresAt)} ago</Pill> : <Pill tone="green" className="moment-state">{countdown(m.expiresAt - Date.now())} left</Pill>}
      </button>
      <div className="moment-card-info">
        {m.caption && <span className="moment-caption clamp-1">{m.caption}</span>}
        <span className="moment-meta">{audience} · <Eye size={11} aria-hidden="true" /> {m.viewerIds.length}{reactions ? ` · ${reactions} reactions` : ''}</span>
        <span className="moment-meta">Posted {timeAgoLong(m.createdAt)}</span>
      </div>
      <button type="button" className="icon-btn moment-delete" onClick={onDelete} aria-label="Delete Moment"><Trash2 size={15} /></button>
    </div>
  );
}
