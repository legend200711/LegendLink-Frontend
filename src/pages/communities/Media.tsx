/**
 * Shared media: photos, videos and audio posted in the channels this member
 * can see. Each item links back to its conversation.
 */
import { useEffect, useState } from 'react';
import { AudioLines, Images, Play, RotateCcw } from 'lucide-react';
import type { MediaKind } from '../../types';
import type { CommunityMessage, CommunityView } from '../../models';
import { EmptyState, Segmented, Spinner } from '../../components/ui';
import { Modal } from '../../components/Modal';
import { MediaView } from '../../components/Media';
import { useStore, userOf } from '../../state/store';
import { visibleStructure } from '../../state/communitySelectors';
import { cx, dayLabel, errorMessage } from '../../lib/util';
import { SectionHeader } from './Space';
import { spaceHref } from './shared';

type Filter = 'all' | MediaKind;

export function MediaSection({ community }: { community: CommunityView }) {
  const { state, actions, mode } = useStore();
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<CommunityMessage[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<CommunityMessage | null>(null);
  const [reload, setReload] = useState(0);
  const { channels } = visibleStructure(state, community);
  const channelIds = channels.map(ch => ch.id).join(',');
  // Demo media lives in local state, so refresh whenever messages change.
  const localMessages = mode === 'demo' ? state.channelMessages : null;

  useEffect(() => {
    let cancelled = false;
    actions.loadSharedMedia(community.id)
      .then(list => { if (!cancelled) { setItems(list); setError(''); } })
      .catch(err => { if (!cancelled) setError(errorMessage(err, 'Could not load shared media.')); });
    return () => { cancelled = true; };
  }, [actions, community.id, channelIds, localMessages, reload]);

  const all = (items ?? []).filter(m => m.attachment);
  const shown = all.filter(m => filter === 'all' || m.attachment!.kind === filter);
  const count = (k: MediaKind) => all.filter(m => m.attachment!.kind === k).length;
  const channelOf = (m: CommunityMessage) => channels.find(ch => ch.id === m.channelId);

  return (
    <div className="space-page">
      <SectionHeader
        title="Shared media"
        icon={<Images size={18} aria-hidden="true" />}
        subtitle="Photos, videos and audio from channels you can see"
        actions={mode === 'live' && <button type="button" className="icon-btn" onClick={() => setReload(n => n + 1)} aria-label="Refresh shared media" title="Refresh"><RotateCcw size={17} /></button>}
      />
      <div className="space-scroll">
        <div className="space-content stack">
          <Segmented<Filter> label="Media type" value={filter} onChange={setFilter} options={[
            { value: 'all', label: `All ${all.length ? `(${all.length})` : ''}` },
            { value: 'image', label: `Photos ${count('image') ? `(${count('image')})` : ''}` },
            { value: 'video', label: `Videos ${count('video') ? `(${count('video')})` : ''}` },
            { value: 'audio', label: `Audio ${count('audio') ? `(${count('audio')})` : ''}` },
          ]} />
          {error ? (
            <EmptyState compact icon={<Images size={20} />} title="Couldn’t load shared media" body={error} action={<button type="button" className="btn btn-ghost" onClick={() => setReload(n => n + 1)}>Try again</button>} />
          ) : items === null ? (
            <div className="center-pad"><Spinner size={22} label="Loading shared media" /></div>
          ) : shown.length ? (
            <ul className="media-grid" aria-label="Shared media">
              {shown.map(m => {
                const a = m.attachment!;
                const ch = channelOf(m);
                return (
                  <li key={m.id}>
                    <button type="button" className={cx('media-tile', `media-tile-${a.kind}`)} onClick={() => setOpen(m)} aria-label={`${a.name || a.kind} in #${ch?.name ?? 'channel'} by ${userOf(state, m.authorId).displayName}`}>
                      {a.kind === 'image' && <img src={a.url} alt="" loading="lazy" />}
                      {a.kind === 'video' && <><video src={a.url} preload="metadata" muted playsInline aria-hidden="true" /><span className="tile-play" aria-hidden="true"><Play size={18} /></span></>}
                      {a.kind === 'audio' && <span className="tile-audio" aria-hidden="true"><AudioLines size={26} /><small>{a.name}</small></span>}
                      <span className="tile-caption" aria-hidden="true">#{ch?.name ?? '…'} · {userOf(state, m.authorId).displayName.split(' ')[0]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={<Images size={22} />} title={filter === 'all' ? 'No shared media yet' : 'Nothing of this type yet'} body="Photos, videos and audio posted in channels show up here." />
          )}
        </div>
      </div>
      {open && open.attachment && (
        <Modal open onClose={() => setOpen(null)} title={open.attachment.name || 'Shared media'} subtitle={`Shared by ${userOf(state, open.authorId).displayName} in #${channelOf(open)?.name ?? 'channel'} · ${dayLabel(open.createdAt)}`} size="lg"
          footer={channelOf(open) && <a className="btn btn-ghost" href={spaceHref(community.id, 'channel', open.channelId)} onClick={() => setOpen(null)}>Open in #{channelOf(open)!.name}</a>}>
          <div className="stack">
            <MediaView url={open.attachment.url} kind={open.attachment.kind} name={open.attachment.name} />
            {open.text && <p className="pre-line">{open.text}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
