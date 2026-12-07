/**
 * Friend walls: the Wall tab on a profile, the wall post card (also used in the home feed),
 * comments with replies, reactions, sharing, reporting and the owner's controls.
 * Live mode only — everything here reads and writes Firestore through services/liveWall.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban, Check, ChevronRight, Clock, Eye, EyeOff, Flag, Lock, MessageCircle, MoreHorizontal, Pencil, Send, Settings2,
  Share2, ShieldCheck, SmilePlus, StickyNote, ThumbsUp, Trash2, X,
} from 'lucide-react';
import type { WallComment, WallOccasion, WallPost, WallSettings } from '../../models';
import { Avatar, EmptyState, Pill, SearchField, Spinner, Toggle } from '../../components/ui';
import { MediaView } from '../../components/Media';
import { Modal } from '../../components/Modal';
import { Composer, EmojiPicker, RichText } from '../../components/social';
import { useConfirm, useToast } from '../../components/feedback';
import { useStore, userOf } from '../../state/store';
import { useHangout } from '../../state/hangout';
import { navigate, profilePath, wallPath } from '../../lib/router';
import { cx, errorMessage, timeAgo } from '../../lib/util';
import {
  DEFAULT_WALL_SETTINGS, LIKE, occasionOf, tallyReactions, WALL_COMMENT_MAX, WALL_OCCASIONS, WALL_REACTIONS,
  WALL_REPORT_REASONS, WALL_TEXT_MAX, type WallReportReason,
} from './wallModel';
import './wall.css';

type WallApi = typeof import('../../services/liveWall');
let wallApi: Promise<WallApi> | null = null;
/** Loads the wall service on first use (it pulls in Firestore, so never in demo mode). */
export const loadWall = (): Promise<WallApi> => (wallApi ??= import('../../services/liveWall'));

const PAGE = 10;
const fullDate = (ts: number) => new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const denied = (err: unknown) => (err as { code?: string })?.code === 'permission-denied';

/** Calls `onMore` when the sentinel scrolls into view. */
function LoadMore({ more, loading, onMore }: { more: boolean; loading?: boolean; onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onMore);
  cb.current = onMore;
  useEffect(() => {
    const el = ref.current;
    if (!el || !more || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) cb.current(); }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [more]);
  if (!more) return null;
  return (
    <div ref={ref} className="wall-more">
      {loading ? <Spinner label="Loading more" /> : <button type="button" className="btn btn-ghost btn-sm" onClick={onMore}>Load more</button>}
    </div>
  );
}
export { LoadMore as WallLoadMore };

// ─── The Wall tab ────────────────────────────────────────────────────────────

export function WallTab({ ownerId, isMe, isFriend, focusPending }: { ownerId: string; isMe: boolean; isFriend: boolean; focusPending?: boolean }) {
  const { state } = useStore();
  const hang = useHangout();
  const owner = isMe ? state.me : userOf(state, ownerId);
  if (!hang.available) {
    return <EmptyState icon={<StickyNote size={26} />} title="Walls need the live connection" body="This preview isn’t connected to Firebase, so there are no wall posts to show." />;
  }
  if (!isMe && !isFriend) {
    return <EmptyState icon={<Lock size={26} />} title={`Only ${owner.displayName}’s friends can see this wall`} body="Once you’re friends you can read their wall and leave messages, photos and wishes." />;
  }
  return <WallView ownerId={ownerId} isMe={isMe} focusPending={focusPending} />;
}

function WallView({ ownerId, isMe, focusPending }: { ownerId: string; isMe: boolean; focusPending?: boolean }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const owner = isMe ? state.me : userOf(state, ownerId);
  const first = owner.displayName.split(' ')[0];
  const [settings, setSettings] = useState<WallSettings | null>(null);
  const [max, setMax] = useState(PAGE);
  const [posts, setPosts] = useState<WallPost[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [held, setHeld] = useState<WallPost[]>([]);
  const [pending, setPending] = useState<WallPost[]>([]);
  const [hidden, setHidden] = useState<WallPost[]>([]);
  const [wallBlocked, setWallBlocked] = useState<string[]>([]);
  const [occasion, setOccasion] = useState<WallOccasion>('message');
  const [showSettings, setShowSettings] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const pendingRef = useRef<HTMLElement>(null);

  useEffect(() => { loadWall().then(w => w.setWallActorName(state.me.displayName)); }, [state.me.displayName]);

  // Settings, and the owner's queues or my own held posts.
  useEffect(() => {
    let disposed = false;
    const unsubs: (() => void)[] = [];
    loadWall().then(w => {
      if (disposed) return;
      unsubs.push(w.subscribeWallSettings(ownerId, setSettings));
      if (isMe) {
        unsubs.push(w.subscribeOwnerQueue('pending', setPending));
        unsubs.push(w.subscribeOwnerQueue('hidden', setHidden));
        unsubs.push(w.subscribeWallBlocked(setWallBlocked));
      } else {
        unsubs.push(w.subscribeMyHeldPosts(ownerId, setHeld));
      }
    });
    return () => { disposed = true; unsubs.forEach(u => u()); };
  }, [ownerId, isMe]);

  // Published posts; `max` grows as you scroll.
  useEffect(() => {
    let disposed = false;
    let unsub = () => {};
    loadWall().then(w => {
      if (disposed) return;
      unsub = w.subscribeWallPosts(ownerId, max, (p, m) => { setPosts(p); setMore(m); setError(''); },
        e => setError(denied(e) ? 'You can’t see this wall right now.' : errorMessage(e, 'Could not load the wall.')));
    });
    return () => { disposed = true; unsub(); };
  }, [ownerId, max]);

  const people = useMemo(() => Array.from(new Set([...(posts ?? []), ...pending, ...hidden, ...held].map(p => p.authorId).concat(wallBlocked))).join(','), [posts, pending, hidden, held, wallBlocked]);
  useEffect(() => { if (people) actions.ensureProfiles(people.split(',')).catch(() => {}); }, [people, actions]);

  useEffect(() => {
    if (focusPending && isMe && pendingRef.current) pendingRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusPending, isMe, pending.length]);

  const s = settings ?? DEFAULT_WALL_SETTINGS;
  const blocked = new Set(state.blockedIds);
  const visible = (posts ?? []).filter(p => !blocked.has(p.authorId));
  const canPost = isMe || s.allowPosts;

  const save = async (next: WallSettings) => {
    setSettings(next);
    try { await (await loadWall()).saveWallSettings(next); toast('Wall settings saved.'); }
    catch (err) { toast(errorMessage(err, 'Could not save.'), 'error'); }
  };

  return (
    <div className="wall">
      {isMe && (
        <section className="card wall-owner">
          <header className="wall-owner-head">
            <h2 className="card-title"><ShieldCheck size={16} aria-hidden="true" /> Your wall</h2>
            <span className="wall-owner-status">
              {!s.allowPosts ? <Pill tone="muted">Friends can’t post</Pill> : s.requireApproval ? <Pill tone="blue">Approval on</Pill> : <Pill tone="green">Open to friends</Pill>}
              <button type="button" className={cx('btn btn-ghost btn-sm', showSettings && 'active')} aria-expanded={showSettings} onClick={() => setShowSettings(v => !v)}>
                <Settings2 size={15} aria-hidden="true" /> Wall settings
              </button>
            </span>
          </header>
          {showSettings && (
            <div className="wall-settings">
              <Toggle label="Friends can post on my wall" description="Turn off to stop new posts. Existing posts stay." checked={s.allowPosts} onChange={v => save({ ...s, allowPosts: v })} />
              <Toggle label="Approve posts before they appear" description="Friends’ posts wait in your approval queue." checked={s.requireApproval} disabled={!s.allowPosts} onChange={v => save({ ...s, requireApproval: v })} />
              <div className="wall-blocked">
                <h3>Blocked from your wall</h3>
                {wallBlocked.length ? (
                  <ul>
                    {wallBlocked.map(uid => {
                      const u = userOf(state, uid);
                      return (
                        <li key={uid}>
                          <Avatar user={u} size="sm" />
                          <span>{u.displayName}</span>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadWall().then(w => w.setWallBlocked(uid, false)).then(() => toast(`${u.displayName} can post on your wall again.`)).catch(err => toast(errorMessage(err, 'Could not update.'), 'error'))}>Unblock</button>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="muted-line">Nobody. Use “Block from my wall” on a post to stop someone posting, commenting or reacting here.</p>}
              </div>
            </div>
          )}
        </section>
      )}

      {isMe && pending.length > 0 && (
        <section ref={pendingRef} className="card wall-queue" aria-label="Waiting for approval">
          <h2 className="card-title"><Clock size={16} aria-hidden="true" /> Waiting for your approval <span className="count">{pending.length}</span></h2>
          {pending.map(p => <WallPostCard key={p.id} post={p} wallBlocked={wallBlocked} />)}
        </section>
      )}
      {isMe && focusPending && pending.length === 0 && <p className="muted-line wall-note" ref={pendingRef as never}>No posts are waiting for approval.</p>}

      {canPost ? (
        <section className="card wall-composer" aria-label={isMe ? 'Post on your wall' : `Write on ${first}’s wall`}>
          <h2 className="card-title"><StickyNote size={16} aria-hidden="true" /> {isMe ? 'Post on your wall' : `Write on ${first}’s wall`}</h2>
          <div className="chip-row" role="radiogroup" aria-label="Kind of post">
            {WALL_OCCASIONS.map(o => (
              <button key={o.id} type="button" role="radio" aria-checked={occasion === o.id} className={cx('chip', occasion === o.id && 'active')} onClick={() => setOccasion(o.id)}>
                <span aria-hidden="true">{o.icon}</span> {o.label}
              </button>
            ))}
          </div>
          <Composer
            placeholder={occasionOf(occasion).prompt}
            submitLabel="Post"
            mediaKinds={['image', 'video']}
            maxLength={WALL_TEXT_MAX}
            onSubmit={async ({ text, file }, onProgress) => {
              const w = await loadWall();
              try {
                const where = await w.createWallPost(ownerId, { occasion, text, file }, s, { onProgress });
                toast(where === 'pending' ? `Sent. It appears once ${first} approves it.` : 'Posted on the wall.');
                setOccasion('message');
              } catch (err) {
                if (denied(err)) throw new Error(`${first} isn’t accepting posts from you right now.`);
                throw err;
              }
            }}
          />
          <p className="muted-line wall-hint">Add a photo (up to 20 MB) or video (up to 100 MB); your words become its caption.{!isMe && s.requireApproval ? ` ${first} approves posts before they appear.` : ''}</p>
        </section>
      ) : (
        <p className="composer-locked">{first} has turned off wall posts.</p>
      )}

      {!isMe && held.length > 0 && (
        <section className="card wall-queue" aria-label="Your posts not on the wall">
          <h2 className="card-title"><Clock size={16} aria-hidden="true" /> Only you and {first} can see these</h2>
          {held.map(p => <WallPostCard key={`${p.state}_${p.id}`} post={p} />)}
        </section>
      )}

      <section className="wall-list" aria-label={`${first}’s wall`}>
        <h2 className="section-label">{isMe ? 'Your wall' : `${first}’s wall`}</h2>
        {error ? <p className="form-error">{error}</p> : posts === null ? <div className="center-pad"><Spinner label="Loading wall" /></div> : visible.length ? (
          visible.map(p => <WallPostCard key={p.id} post={p} wallBlocked={wallBlocked} />)
        ) : (
          <EmptyState icon={<StickyNote size={26} />} title="Nothing on this wall yet" body={isMe ? 'When friends leave messages, photos or wishes, they show up here.' : `Be the first to write on ${first}’s wall.`} />
        )}
        <LoadMore more={more} onMore={() => setMax(m => m + PAGE)} />
      </section>

      {isMe && hidden.length > 0 && (
        <section className="card wall-queue" aria-label="Hidden posts">
          <button type="button" className="wall-collapse" aria-expanded={showHidden} onClick={() => setShowHidden(v => !v)}>
            <EyeOff size={16} aria-hidden="true" /> Hidden posts <span className="count">{hidden.length}</span> <ChevronRight size={16} className={cx('chev', showHidden && 'open')} aria-hidden="true" />
          </button>
          {showHidden && hidden.map(p => <WallPostCard key={p.id} post={p} wallBlocked={wallBlocked} />)}
        </section>
      )}
    </div>
  );
}

// ─── A wall post ─────────────────────────────────────────────────────────────

export function WallPostCard({ post, showWall, wallBlocked }: { post: WallPost; showWall?: boolean; wallBlocked?: string[] }) {
  const { state } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const me = state.me.uid;
  const author = post.authorId === me ? state.me : userOf(state, post.authorId);
  const owner = post.ownerId === me ? state.me : userOf(state, post.ownerId);
  const isOwner = post.ownerId === me;
  const isAuthor = post.authorId === me;
  const published = post.state === 'published';
  const occ = occasionOf(post.occasion);
  const mine = post.reactions[me] ?? null;
  const tally = tallyReactions(post.reactions);
  const total = Object.keys(post.reactions).length;

  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.text ?? '');
  const [draftOcc, setDraftOcc] = useState<WallOccasion>(post.occasion);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<WallComment[] | null>(null);
  const [busy, setBusy] = useState('');
  const [dialog, setDialog] = useState<'reactors' | 'share' | 'report' | null>(null);

  // Comments stay live, so the count and the thread update as friends write.
  useEffect(() => {
    if (!published) return;
    let disposed = false;
    let unsub = () => {};
    loadWall().then(w => { if (!disposed) unsub = w.subscribeWallComments(post, setComments); });
    return () => { disposed = true; unsub(); };
  }, [post.id, post.ownerId, published]);
  const blockedIds = new Set(state.blockedIds);
  const count = (comments ?? []).filter(c => !blockedIds.has(c.authorId)).length;

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    setMenu(false);
    try { await fn(); if (ok) toast(ok); } catch (err) { toast(errorMessage(err, 'Something went wrong.'), 'error'); } finally { setBusy(''); }
  };
  const react = (emoji: string | null) => run('react', async () => (await loadWall()).setWallReaction(post, emoji));
  const remove = async () => {
    const pendingPost = post.state === 'pending';
    const ok = await confirm({
      title: pendingPost && isOwner ? 'Decline this post?' : pendingPost ? 'Withdraw this post?' : 'Delete this post?',
      body: isAuthor ? 'It’s removed for everyone.' : `It’s removed from your wall. ${author.displayName} isn’t told.`,
      confirmLabel: pendingPost && isOwner ? 'Decline' : pendingPost ? 'Withdraw' : 'Delete', tone: 'danger',
    });
    if (ok) run('delete', async () => (await loadWall()).deleteWallPost(post), pendingPost && isOwner ? 'Declined.' : 'Deleted.');
  };
  const blockFromWall = async () => {
    const ok = await confirm({ title: `Block ${author.displayName} from your wall?`, body: 'They won’t be able to post, comment or react on your wall. You’re still friends, and you can undo this in Wall settings.', confirmLabel: 'Block from wall', tone: 'danger' });
    if (ok) run('block', async () => (await loadWall()).setWallBlocked(post.authorId, true), `${author.displayName} can no longer post on your wall.`);
  };
  const saveEdit = () => run('edit', async () => { await (await loadWall()).editWallPost(post, draft, draftOcc); setEditing(false); }, 'Post updated.');

  const canEdit = isAuthor && post.state !== 'hidden';
  const canDelete = isAuthor || isOwner;
  const authorBlockedHere = wallBlocked?.includes(post.authorId);
  const menuItems = [
    canEdit && <button key="e" type="button" role="menuitem" onClick={() => { setDraft(post.text ?? ''); setDraftOcc(post.occasion); setEditing(true); setMenu(false); }}><Pencil size={15} aria-hidden="true" /> Edit</button>,
    isOwner && published && <button key="h" type="button" role="menuitem" onClick={() => run('hide', async () => (await loadWall()).hideWallPost(post), 'Hidden from your wall.')}><EyeOff size={15} aria-hidden="true" /> Hide from my wall</button>,
    isOwner && post.state === 'hidden' && <button key="u" type="button" role="menuitem" onClick={() => run('unhide', async () => (await loadWall()).unhideWallPost(post), 'Back on your wall.')}><Eye size={15} aria-hidden="true" /> Show on my wall again</button>,
    isOwner && !isAuthor && !authorBlockedHere && <button key="b" type="button" role="menuitem" onClick={blockFromWall}><Ban size={15} aria-hidden="true" /> Block from my wall</button>,
    !isAuthor && published && <button key="r" type="button" role="menuitem" onClick={() => { setDialog('report'); setMenu(false); }}><Flag size={15} aria-hidden="true" /> Report</button>,
    canDelete && post.state !== 'pending' && <button key="d" type="button" role="menuitem" className="danger-text" onClick={() => { setMenu(false); remove(); }}><Trash2 size={15} aria-hidden="true" /> {isAuthor ? 'Delete' : 'Remove from my wall'}</button>,
  ].filter(Boolean);

  return (
    <article className={cx('post-card wall-post', `occasion-${post.occasion}`, post.state !== 'published' && 'held')} aria-label={`${occ.label} from ${author.displayName}`}>
      <header className="post-head">
        <div className="wall-byline">
          <button type="button" className="post-author" onClick={() => navigate(profilePath(post.authorId, me))}>
            <Avatar user={author} framed size="md" />
            <span><b>{author.displayName}</b><small>@{author.username}</small></span>
          </button>
          <span className="wall-meta">
            {(showWall || post.authorId !== post.ownerId) && (
              <button type="button" className="wall-target" onClick={() => navigate(wallPath(post.ownerId, me))}>
                <ChevronRight size={13} aria-hidden="true" /> {post.authorId === post.ownerId ? 'their wall' : `${owner.displayName}’s wall`}
              </button>
            )}
            <span className="wall-occasion"><span aria-hidden="true">{occ.icon}</span> {occ.label}</span>
            <time dateTime={new Date(post.createdAt).toISOString()} title={fullDate(post.createdAt)}>{timeAgo(post.createdAt)}</time>
            {post.editedAt && <span className="muted">· edited</span>}
          </span>
        </div>
        <span className="post-tools">
          {post.state === 'pending' && <Pill tone="blue">Waiting for approval</Pill>}
          {post.state === 'hidden' && <Pill tone="muted">Hidden by {isOwner ? 'you' : owner.displayName}</Pill>}
          {menuItems.length > 0 && (
            <span className="menu-wrap">
              <button type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={menu} aria-label="Post options" onClick={() => setMenu(v => !v)}><MoreHorizontal size={18} /></button>
              {menu && <div className="menu" role="menu">{menuItems}</div>}
            </span>
          )}
        </span>
      </header>

      {editing ? (
        <div className="wall-edit">
          <div className="chip-row" role="radiogroup" aria-label="Kind of post">
            {WALL_OCCASIONS.map(o => <button key={o.id} type="button" role="radio" aria-checked={draftOcc === o.id} className={cx('chip', draftOcc === o.id && 'active')} onClick={() => setDraftOcc(o.id)}>{o.icon} {o.label}</button>)}
          </div>
          <textarea className="input" rows={3} maxLength={WALL_TEXT_MAX} value={draft} onChange={e => setDraft(e.target.value)} aria-label="Edit post" autoFocus />
          <div className="wall-edit-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy === 'edit' || (!draft.trim() && !post.mediaUrl)} onClick={saveEdit}>{busy === 'edit' ? <Spinner size={14} label="Saving" /> : 'Save'}</button>
          </div>
        </div>
      ) : post.text && <p className="post-text"><RichText text={post.text} /></p>}
      {post.mediaUrl && post.mediaKind && <MediaView url={post.mediaUrl} kind={post.mediaKind} className="post-media" />}

      {post.state === 'pending' && (
        <footer className="post-foot wall-approve">
          {isOwner ? (
            <>
              <button type="button" className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => run('approve', async () => (await loadWall()).approveWallPost(post), 'Approved. It’s on your wall.')}><Check size={15} aria-hidden="true" /> Approve</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={remove}><X size={15} aria-hidden="true" /> Decline</button>
            </>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={remove}><Trash2 size={15} aria-hidden="true" /> Withdraw</button>
          )}
        </footer>
      )}

      {published && (
        <footer className="post-foot wall-foot">
          <span className="wall-react">
            <button type="button" className={cx('btn btn-ghost btn-sm wall-like', mine === LIKE && 'active')} aria-pressed={mine === LIKE} disabled={busy === 'react'} onClick={() => react(mine === LIKE ? null : LIKE)}>
              <ThumbsUp size={15} aria-hidden="true" /> {mine === LIKE ? 'Liked' : 'Like'}
            </button>
            <EmojiPicker label={mine && mine !== LIKE ? `Your reaction: ${mine}. Change reaction` : 'React'} icon={mine && mine !== LIKE ? <span className="wall-mine">{mine}</span> : <SmilePlus size={17} />} options={WALL_REACTIONS.map(r => r.emoji)} onPick={e => react(mine === e ? null : e)} />
            {total > 0 && (
              <button type="button" className="wall-tally" onClick={() => setDialog('reactors')} aria-label={`${total} ${total === 1 ? 'reaction' : 'reactions'}. See who reacted`}>
                <span aria-hidden="true">{tally.slice(0, 3).map(t => t.emoji).join('')}</span> {total}
              </button>
            )}
          </span>
          <span className="wall-actions">
            <button type="button" className={cx('btn btn-ghost btn-sm', open && 'active')} aria-expanded={open} onClick={() => setOpen(v => !v)}>
              <MessageCircle size={15} aria-hidden="true" /> {count ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Comment'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog('share')}><Share2 size={15} aria-hidden="true" /> Share</button>
          </span>
        </footer>
      )}
      {published && open && <WallComments post={post} comments={comments} />}

      <ReactorsDialog open={dialog === 'reactors'} onClose={() => setDialog(null)} reactions={post.reactions} />
      <ShareDialog open={dialog === 'share'} onClose={() => setDialog(null)} post={post} />
      <ReportDialog open={dialog === 'report'} onClose={() => setDialog(null)} post={post} />
    </article>
  );
}

// ─── Comments and replies ────────────────────────────────────────────────────

function WallComments({ post, comments }: { post: WallPost; comments: WallComment[] | null }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const me = state.me.uid;
  const [replyTo, setReplyTo] = useState<WallComment | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [reporting, setReporting] = useState<WallComment | null>(null);

  const key = (comments ?? []).map(c => c.authorId).join(',');
  useEffect(() => { if (key) actions.ensureProfiles(key.split(',')).catch(() => {}); }, [key, actions]);

  const blocked = new Set(state.blockedIds);
  const list = (comments ?? []).filter(c => !blocked.has(c.authorId));
  const top = list.filter(c => !c.parentId);
  const repliesOf = (id: string) => list.filter(c => c.parentId === id);

  const remove = async (c: WallComment) => {
    const ok = await confirm({ title: 'Delete this comment?', body: c.authorId === me ? 'It’s removed for everyone.' : 'It’s removed from your wall.', confirmLabel: 'Delete', tone: 'danger' });
    if (ok) (await loadWall()).deleteWallComment(post, c).catch(err => toast(errorMessage(err, 'Could not delete.'), 'error'));
  };
  const saveEdit = async (c: WallComment) => {
    try { await (await loadWall()).editWallComment(post, c, draft); setEditing(null); } catch (err) { toast(errorMessage(err, 'Could not save.'), 'error'); }
  };

  const row = (c: WallComment, reply: boolean) => {
    const u = c.authorId === me ? state.me : userOf(state, c.authorId);
    return (
      <div key={c.id} className={cx('comment', reply && 'wall-reply')}>
        <button type="button" className="avatar-btn" onClick={() => navigate(profilePath(c.authorId, me))} aria-label={`${u.displayName}’s profile`}><Avatar user={u} size="sm" framed /></button>
        <div className="comment-body">
          <b>{u.displayName}</b> <small title={fullDate(c.createdAt)}>{timeAgo(c.createdAt)}{c.editedAt ? ' · edited' : ''}</small>
          {editing === c.id ? (
            <div className="wall-edit">
              <textarea className="input" rows={2} maxLength={WALL_COMMENT_MAX} value={draft} onChange={e => setDraft(e.target.value)} aria-label="Edit comment" autoFocus />
              <div className="wall-edit-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!draft.trim()} onClick={() => saveEdit(c)}>Save</button>
              </div>
            </div>
          ) : <p><RichText text={c.text} /></p>}
          <span className="comment-actions">
            {!reply && <button type="button" onClick={() => setReplyTo(c)}>Reply</button>}
            {c.authorId === me && editing !== c.id && <button type="button" onClick={() => { setEditing(c.id); setDraft(c.text); }}>Edit</button>}
            {(c.authorId === me || post.ownerId === me) && <button type="button" onClick={() => remove(c)}>Delete</button>}
            {c.authorId !== me && <button type="button" onClick={() => setReporting(c)}>Report</button>}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="comments">
      {comments === null ? <Spinner label="Loading comments" /> : top.map(c => (
        <div key={c.id} className="wall-thread">
          {row(c, false)}
          {repliesOf(c.id).map(r => row(r, true))}
        </div>
      ))}
      <Composer
        compact
        allowMedia={false}
        maxLength={WALL_COMMENT_MAX}
        placeholder={replyTo ? 'Write a reply…' : 'Write a comment…'}
        submitLabel={replyTo ? 'Reply' : 'Comment'}
        replyTo={replyTo ? { name: (replyTo.authorId === me ? state.me : userOf(state, replyTo.authorId)).displayName, text: replyTo.text.slice(0, 80) } : null}
        onCancelReply={() => setReplyTo(null)}
        onSubmit={async ({ text }) => {
          try { await (await loadWall()).addWallComment(post, text, replyTo); setReplyTo(null); }
          catch (err) { if (denied(err)) throw new Error('You can’t comment on this wall right now.'); throw err; }
        }}
      />
      <ReportDialog open={!!reporting} onClose={() => setReporting(null)} post={post} comment={reporting ?? undefined} />
    </div>
  );
}

// ─── Dialogs ─────────────────────────────────────────────────────────────────

function ReactorsDialog({ open, onClose, reactions }: { open: boolean; onClose: () => void; reactions: Record<string, string> }) {
  const { state, actions } = useStore();
  const me = state.me.uid;
  const tally = tallyReactions(reactions);
  const [filter, setFilter] = useState<string>('all');
  const ids = Object.keys(reactions).join(',');
  useEffect(() => { if (open && ids) actions.ensureProfiles(ids.split(',')).catch(() => {}); }, [open, ids, actions]);
  const rows = Object.entries(reactions).filter(([, e]) => filter === 'all' || e === filter);
  return (
    <Modal open={open} onClose={onClose} title="Reactions" size="sm" variant="sheet">
      <div className="chip-scroll" role="tablist" aria-label="Filter reactions">
        <button type="button" role="tab" aria-selected={filter === 'all'} className={cx('chip', filter === 'all' && 'active')} onClick={() => setFilter('all')}>All {Object.keys(reactions).length}</button>
        {tally.map(t => <button key={t.emoji} type="button" role="tab" aria-selected={filter === t.emoji} className={cx('chip', filter === t.emoji && 'active')} onClick={() => setFilter(t.emoji)}>{t.emoji} {t.uids.length}</button>)}
      </div>
      <ul className="wall-people">
        {rows.map(([uid, emoji]) => {
          const u = uid === me ? state.me : userOf(state, uid);
          return (
            <li key={uid}>
              <button type="button" onClick={() => { onClose(); navigate(profilePath(uid, me)); }}>
                <Avatar user={u} size="sm" framed />
                <span><b>{u.displayName}</b><small>@{u.username}</small></span>
                <span className="wall-people-emoji" aria-label={WALL_REACTIONS.find(r => r.emoji === emoji)?.label}>{emoji}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

function ShareDialog({ open, onClose, post }: { open: boolean; onClose: () => void; post: WallPost }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [sent, setSent] = useState<Record<string, 'busy' | 'done'>>({});
  const owner = post.ownerId === state.me.uid ? state.me : userOf(state, post.ownerId);
  const author = post.authorId === state.me.uid ? state.me : userOf(state, post.authorId);
  const friends = state.friendIds.filter(id => !state.blockedIds.includes(id)).map(id => userOf(state, id))
    .filter(u => !q.trim() || `${u.displayName} ${u.username}`.toLowerCase().includes(q.trim().toLowerCase()));

  const share = async (uid: string) => {
    setSent(s => ({ ...s, [uid]: 'busy' }));
    try {
      const link = `${window.location.origin}${window.location.pathname}#${wallPath(post.ownerId)}`;
      const what = post.text ? `“${post.text.slice(0, 140)}${post.text.length > 140 ? '…' : ''}”` : post.mediaKind === 'video' ? 'a video' : 'a photo';
      const convId = await actions.startDirect(uid);
      await actions.sendMessage(convId, { text: `${occasionOf(post.occasion).icon} Shared from ${owner.displayName}’s wall — ${author.displayName}: ${what}\n${link}` });
      setSent(s => ({ ...s, [uid]: 'done' }));
    } catch (err) {
      setSent(s => { const n = { ...s }; delete n[uid]; return n; });
      toast(errorMessage(err, 'Could not share.'), 'error');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Share with friends" subtitle={`Sends a message with a link. Only ${owner.displayName}’s friends can open the wall.`} size="sm" variant="sheet">
      <SearchField value={q} onChange={setQ} placeholder="Search friends" label="Search friends" />
      {friends.length ? (
        <ul className="wall-people">
          {friends.map(u => (
            <li key={u.uid}>
              <div className="wall-people-row">
                <Avatar user={u} size="sm" />
                <span><b>{u.displayName}</b><small>@{u.username}</small></span>
                <button type="button" className={cx('btn btn-sm', sent[u.uid] === 'done' ? 'btn-ghost' : 'btn-primary')} disabled={!!sent[u.uid]} onClick={() => share(u.uid)}>
                  {sent[u.uid] === 'busy' ? <Spinner size={14} label="Sending" /> : sent[u.uid] === 'done' ? <><Check size={14} aria-hidden="true" /> Sent</> : <><Send size={14} aria-hidden="true" /> Send</>}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="muted-line">{q ? 'No friends match.' : 'Add friends to share posts with them.'}</p>}
    </Modal>
  );
}

function ReportDialog({ open, onClose, post, comment }: { open: boolean; onClose: () => void; post: WallPost; comment?: WallComment }) {
  const toast = useToast();
  const [reason, setReason] = useState<WallReportReason>('spam');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const first = await (await loadWall()).reportWall(post, reason, comment);
      toast(first ? 'Thanks. The report was sent.' : 'You already reported this.');
      onClose();
    } catch (err) { toast(errorMessage(err, 'Could not send the report.'), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={comment ? 'Report comment' : 'Report post'} subtitle="Reports are private. The person isn’t told who reported them." size="sm"
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-danger" disabled={busy} onClick={submit}>{busy ? <Spinner size={14} label="Sending" /> : <><Flag size={15} aria-hidden="true" /> Report</>}</button></>}>
      <div className="wall-reasons" role="radiogroup" aria-label="Reason">
        {WALL_REPORT_REASONS.map(r => (
          <label key={r.id} className={cx('wall-reason', reason === r.id && 'active')}>
            <input type="radio" name={`reason-${post.id}-${comment?.id ?? ''}`} checked={reason === r.id} onChange={() => setReason(r.id)} /> {r.label}
          </label>
        ))}
      </div>
    </Modal>
  );
}
