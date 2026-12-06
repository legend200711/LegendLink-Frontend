import { useState } from 'react';
import { Bookmark, BookmarkX, ExternalLink } from 'lucide-react';
import type { SavedKind } from '../models';
import { Avatar, EmptyState, PageHeader, Spinner } from '../components/ui';
import { MediaView } from '../components/Media';
import { RichText } from '../components/social';
import { useToast } from '../components/feedback';
import { loadHangout, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { cx, errorMessage, timeAgo } from '../lib/util';
import { COMMUNITIES_ENABLED } from '../lib/features';

const FILTERS: { value: 'all' | SavedKind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'post', label: 'Posts' },
  ...(COMMUNITIES_ENABLED ? [{ value: 'community-message' as const, label: 'Community messages' }] : []),
];

export function SavedPage() {
  const { state } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const [filter, setFilter] = useState<'all' | SavedKind>('all');
  const [busy, setBusy] = useState('');
  const list = hang.saved.filter(s => (COMMUNITIES_ENABLED || s.kind !== 'community-message') && (filter === 'all' || s.kind === filter));

  if (!hang.available) {
    return (
      <div className="page">
        <PageHeader eyebrow="SAVED" title="Saved items" subtitle="Posts and messages you kept for later." />
        <EmptyState icon={<Bookmark size={26} />} title="Saved items need the live connection" body="This preview isn’t connected to Firebase." />
      </div>
    );
  }

  const remove = async (id: string) => {
    setBusy(id);
    try { await (await loadHangout()).unsaveItem(id); toast('Removed from Saved.'); }
    catch (err) { toast(errorMessage(err, 'Could not remove.'), 'error'); } finally { setBusy(''); }
  };

  return (
    <div className="page">
      <PageHeader eyebrow="SAVED" title="Saved items" subtitle="Only you can see what you save." />
      <div className="chip-row" role="group" aria-label="Filter saved items">
        {FILTERS.map(f => <button key={f.value} type="button" className={cx('chip', filter === f.value && 'active')} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>{f.label}</button>)}
      </div>
      {list.length ? (
        <div className="saved-list">
          {list.map(item => {
            const u = item.authorId === state.me.uid ? state.me : userOf(state, item.authorId);
            return (
              <article key={item.id} className="saved-card">
                <header>
                  <Avatar user={u} size="sm" />
                  <span><b>{u.displayName}</b><small>{item.context} · saved {timeAgo(item.savedAt)} ago</small></span>
                  <a href={`#${item.route}`} className="icon-btn" aria-label="Open where it was posted"><ExternalLink size={16} /></a>
                  <button type="button" className="icon-btn" onClick={() => remove(item.id)} disabled={busy === item.id} aria-label="Remove from Saved">
                    {busy === item.id ? <Spinner size={14} label="Removing" /> : <BookmarkX size={16} />}
                  </button>
                </header>
                {item.text && <p><RichText text={item.text} /></p>}
                {item.mediaUrl && item.mediaKind && <MediaView url={item.mediaUrl} kind={item.mediaKind} compact />}
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState icon={<Bookmark size={26} />} title={hang.saved.length ? 'Nothing in this filter' : 'Nothing saved yet'} body={COMMUNITIES_ENABLED ? 'Tap the bookmark on a post or community message to keep it here.' : 'Tap the bookmark on a post to keep it here.'} />
      )}
    </div>
  );
}
