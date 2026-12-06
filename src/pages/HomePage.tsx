import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Crown, Globe, MessageCircle, Plus, Sparkles, Trash2, Users, UserPlus, Lock } from 'lucide-react';
import type { HomePost, PostAudience, PostComment } from '../models';
import { Avatar, EmptyState, Segmented, Spinner } from '../components/ui';
import { MediaView } from '../components/Media';
import { Composer, ReactionBar, RichText } from '../components/social';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { loadHangout, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { hasUnseen, myMoments, storyGroups } from '../state/selectors';
import { CommunityAvatar } from './communityUi';
import { navigate, profilePath } from '../lib/router';
import { cx, errorMessage, greeting, timeAgo } from '../lib/util';

export function HomePage() {
  const { state } = useStore();
  const hang = useHangout();
  const me = state.me;
  const myCommunities = hang.communities.filter(c => hang.myRoles[c.id]);
  const onlineFriends = state.friendIds.map(id => userOf(state, id)).filter(u => u.status !== 'offline');

  return (
    <div className="page home-page">
      <section className="welcome-card">
        <div className="welcome-glow" aria-hidden="true" />
        <div className="welcome-text">
          <span className="eyebrow"><span aria-hidden="true" />WELCOME TO LEGENDS HANGOUT</span>
          <h1>{greeting()}, {me.displayName.split(' ')[0]}.</h1>
          <p>Where Legends Connect.</p>
        </div>
        <a href="#/profile" className="welcome-profile">
          <Avatar user={me} size="lg" showStatus />
          <span>
            <b>{me.displayName}</b>
            <small>@{me.username}</small>
            <span className="welcome-stats">
              <span><b>{state.friendIds.length}</b> friends</span>
              <span><b>{myCommunities.length}</b> communities</span>
              <span><b>{onlineFriends.length}</b> online</span>
            </span>
          </span>
        </a>
      </section>

      <MomentsStrip />

      <div className="home-columns">
        <div className="home-main">
          <PostComposer />
          <Feed />
        </div>
        <div className="home-side">
          <FriendsOnlineCard />
          <CommunityActivityCard />
        </div>
      </div>
    </div>
  );
}

function MomentsStrip() {
  const { state } = useStore();
  const { openShare, openStories } = useOverlays();
  const groups = storyGroups(state);
  const mine = myMoments(state).active;
  return (
    <section className="moments-strip" aria-label="Moments from friends">
      <button type="button" className="story-bubble add" onClick={() => (mine.length ? openStories([{ ownerId: state.me.uid, moments: [...mine].reverse() }], 0) : openShare({ target: { kind: 'moment' }, title: 'New Moment' }))}>
        <span className={cx('story-ring', mine.length > 0 && 'has')}><Avatar user={state.me} size="lg" />{!mine.length && <span className="story-plus"><Plus size={14} aria-hidden="true" /></span>}</span>
        <span>Your Moment</span>
      </button>
      {groups.map((g, i) => (
        <button key={g.ownerId} type="button" className="story-bubble" onClick={() => openStories(groups, i)}>
          <span className={cx('story-ring', hasUnseen(state, g) ? 'unseen' : 'seen')}><Avatar user={userOf(state, g.ownerId)} size="lg" /></span>
          <span>{userOf(state, g.ownerId).displayName.split(' ')[0]}</span>
        </button>
      ))}
      {groups.length === 0 && (
        <p className="strip-empty">Moments from friends appear here for 24 hours. <a href="#/moments" className="inline-link">Open Moments</a></p>
      )}
    </section>
  );
}

function PostComposer() {
  const { state } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const [audience, setAudience] = useState<PostAudience>('friends');
  if (!hang.available) {
    return <section className="card post-composer"><p className="muted-line">Posting needs the live connection. This preview isn’t connected to Firebase.</p></section>;
  }
  return (
    <section className="card post-composer" aria-label="Create a post">
      <h2 className="card-title"><Sparkles size={16} aria-hidden="true" /> Share something</h2>
      <Composer
        placeholder="What’s happening, legend?"
        submitLabel="Post"
        onSubmit={async ({ text, file }, onProgress) => {
          const h = await loadHangout();
          await h.createPost({ text, file, audience }, { onProgress });
          toast('Posted.');
          if (text) h.notifyMentions(text, h.uidForUsername, `${state.me.displayName} mentioned you in a post`, '/home').catch(() => {});
        }}
        extra={null}
      />
      <div className="post-audience">
        <span className="muted">Who can see this:</span>
        <Segmented size="sm" label="Audience" value={audience} onChange={setAudience} options={[
          { value: 'friends', label: 'Friends', icon: <Users size={13} aria-hidden="true" /> },
          { value: 'public', label: 'Everyone', icon: <Globe size={13} aria-hidden="true" /> },
        ]} />
      </div>
    </section>
  );
}

function Feed() {
  const hang = useHangout();
  const { state } = useStore();
  const blocked = new Set(state.blockedIds);
  const posts = hang.feed.filter(p => !blocked.has(p.authorId));
  return (
    <section className="feed" aria-label="What’s happening">
      <h2 className="section-label">What’s happening</h2>
      {!hang.feedReady ? <div className="center-pad"><Spinner label="Loading posts" /></div> : posts.length ? posts.map(p => <PostCard key={`${p.authorId}_${p.id}`} post={p} />) : (
        <EmptyState
          icon={<Sparkles size={26} />}
          title="Nothing here yet"
          body={state.friendIds.length ? 'Posts from you and your friends show up here. Share the first one.' : 'Add friends to fill your feed, or share your first post.'}
          action={!state.friendIds.length && <a href="#/friends/find" className="btn btn-ghost"><UserPlus size={16} aria-hidden="true" /> Find friends</a>}
        />
      )}
    </section>
  );
}

export function PostCard({ post }: { post: HomePost }) {
  const { state } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const me = state.me.uid;
  const author = post.authorId === me ? state.me : userOf(state, post.authorId);
  const saveId = `post_${post.authorId}_${post.id}`;
  const saved = hang.savedIds.has(saveId);

  const react = async (emoji: string) => {
    try {
      const h = await loadHangout();
      const added = await h.togglePostReaction(post, emoji);
      if (added && post.authorId !== me) h.notify(post.authorId, 'reaction', `${state.me.displayName} reacted ${emoji} to your post`, post.text?.slice(0, 120) ?? 'Your post', '/home');
    } catch (err) { toast(errorMessage(err, 'Reaction failed.'), 'error'); }
  };
  const remove = async () => {
    const ok = await confirm({ title: 'Delete this post?', body: 'It’s removed for everyone.', confirmLabel: 'Delete', tone: 'danger' });
    if (ok) (await loadHangout()).deletePost(post.id).catch(err => toast(errorMessage(err, 'Could not delete.'), 'error'));
  };
  const save = async () => {
    try {
      const added = await hang.toggleSaved({ id: saveId, kind: 'post', authorId: post.authorId, text: post.text, mediaUrl: post.mediaUrl, mediaKind: post.mediaKind, context: 'Home feed', route: '/home', createdAt: post.createdAt });
      toast(added ? 'Saved.' : 'Removed from Saved.');
    } catch (err) { toast(errorMessage(err, 'Could not save.'), 'error'); }
  };

  return (
    <article className="post-card">
      <header className="post-head">
        <button type="button" className="post-author" onClick={() => navigate(profilePath(post.authorId, me))}>
          <Avatar user={author} size="md" showStatus />
          <span><b>{author.displayName}</b><small>@{author.username} · {timeAgo(post.createdAt)} · {post.audience === 'public' ? <Globe size={11} aria-label="Everyone" /> : <Lock size={11} aria-label="Friends only" />}</small></span>
        </button>
        <span className="post-tools">
          <button type="button" className={cx('icon-btn', saved && 'active')} onClick={save} aria-label={saved ? 'Remove from Saved' : 'Save post'}>{saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}</button>
          {post.authorId === me && <button type="button" className="icon-btn" onClick={remove} aria-label="Delete post"><Trash2 size={17} /></button>}
        </span>
      </header>
      {post.text && <p className="post-text"><RichText text={post.text} /></p>}
      {post.mediaUrl && post.mediaKind && <MediaView url={post.mediaUrl} kind={post.mediaKind} className="post-media" />}
      <footer className="post-foot">
        <ReactionBar reactions={post.reactions} me={me} onToggle={react} nameOf={u => userOf(state, u).displayName} />
        <button type="button" className={cx('btn btn-ghost btn-sm', open && 'active')} onClick={() => setOpen(v => !v)} aria-expanded={open}>
          <MessageCircle size={15} aria-hidden="true" /> {post.commentCount ? `${post.commentCount} ${post.commentCount === 1 ? 'comment' : 'comments'}` : 'Comment'}
        </button>
      </footer>
      {open && <Comments post={post} />}
    </article>
  );
}

function Comments({ post }: { post: HomePost }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const me = state.me.uid;
  useEffect(() => {
    let unsub = () => {};
    let disposed = false;
    loadHangout().then(h => { if (!disposed) unsub = h.subscribeComments(post, setComments); });
    return () => { disposed = true; unsub(); };
  }, [post.id, post.authorId]);
  const key = (comments ?? []).map(c => c.authorId).join(',');
  useEffect(() => { if (key) actions.ensureProfiles(key.split(',')).catch(() => {}); }, [key, actions]);

  return (
    <div className="comments">
      {comments === null ? <Spinner label="Loading comments" /> : comments.map(c => {
        const u = c.authorId === me ? state.me : userOf(state, c.authorId);
        return (
          <div key={c.id} className="comment">
            <Avatar user={u} size="sm" />
            <div className="comment-body"><b>{u.displayName}</b> <small>{timeAgo(c.createdAt)}</small><p><RichText text={c.text} /></p></div>
            {(c.authorId === me || post.authorId === me) && (
              <button type="button" className="icon-btn" aria-label="Delete comment" onClick={() => loadHangout().then(h => h.deleteComment(post, c.id)).catch(err => toast(errorMessage(err, 'Could not delete.'), 'error'))}><Trash2 size={14} /></button>
            )}
          </div>
        );
      })}
      <Composer compact allowMedia={false} placeholder="Write a comment…" submitLabel="Comment" onSubmit={async ({ text }) => {
        const h = await loadHangout();
        await h.addComment(post, text);
        if (post.authorId !== me) h.notify(post.authorId, 'comment', `${state.me.displayName} commented on your post`, text, '/home');
        h.notifyMentions(text, h.uidForUsername, `${state.me.displayName} mentioned you in a comment`, '/home').catch(() => {});
      }} />
    </div>
  );
}

function FriendsOnlineCard() {
  const { state, actions } = useStore();
  const online = state.friendIds.map(id => userOf(state, id)).filter(u => u.status !== 'offline' && !state.blockedIds.includes(u.uid));
  const message = async (uid: string) => {
    const id = await actions.startDirect(uid).catch(() => null);
    if (id) navigate(`/messages/${id}`);
  };
  return (
    <section className="card">
      <header className="card-head"><h2 className="card-title"><span className="live-dot" aria-hidden="true" /> Friends online</h2><a href="#/friends" className="link-btn">Friends</a></header>
      {online.length ? (
        <ul className="people-mini">
          {online.slice(0, 8).map(u => (
            <li key={u.uid}>
              <button type="button" onClick={() => message(u.uid)} className="people-mini-row">
                <Avatar user={u} size="sm" showStatus />
                <span><b>{u.displayName}</b><small>Message</small></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted-line">{state.friendIds.length ? 'No friends online right now.' : 'You haven’t added friends yet.'}</p>}
    </section>
  );
}

function CommunityActivityCard() {
  const hang = useHangout();
  const mine = hang.communities.filter(c => hang.myRoles[c.id]);
  return (
    <section className="card">
      <header className="card-head"><h2 className="card-title"><Crown size={16} aria-hidden="true" /> Your communities</h2><a href="#/communities" className="link-btn">Browse</a></header>
      {mine.length ? (
        <ul className="people-mini">
          {mine.slice(0, 6).map(c => (
            <li key={c.id}>
              <a href={`#/communities/${c.id}`} className="people-mini-row">
                <CommunityAvatar community={c} size="sm" />
                <span><b>{c.title}</b><small>{hang.memberCounts[c.id] ?? 0} members</small></span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="muted-line">{hang.available ? 'Join a community to see its activity here.' : 'Communities need the live connection.'}</p>}
      {hang.invites.length > 0 && <a href="#/communities" className="btn btn-ghost btn-sm btn-block">{hang.invites.length} invitation{hang.invites.length === 1 ? '' : 's'} waiting</a>}
    </section>
  );
}
