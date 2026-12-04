/**
 * One channel's full conversation: its own history, replies, reactions, media,
 * stream links, search, member information and notification preferences.
 */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowDown, AtSign, Bell, BellOff, Check, ChevronDown, ChevronUp, Copy, Ellipsis, Link2, Lock, Paperclip, Pencil, Reply, Search, Send, Smile, Trash2, X,
} from 'lucide-react';
import type { MediaKind } from '../../types';
import type { CommunityChannel, CommunityMessage, CommunityView, NotifyLevel, StreamLink } from '../../models';
import { Avatar, ProgressBar } from '../../components/ui';
import { FilePreview, KindIcon, MediaPickerButton, MediaView } from '../../components/Media';
import { useConfirm, useToast } from '../../components/feedback';
import { useOverlays } from '../../components/overlays';
import { isAbort, useStore, userOf } from '../../state/store';
import { channelKey, channelMessagesOf, mentionsMe, readMarker } from '../../state/communitySelectors';
import { RANK_AUDIENCE, can, canPost, rankOf, roleOf } from '../../lib/communityAccess';
import { NOTIFY_LABEL, notifyLevel, spacePrefs, useSpacePrefs } from '../../lib/spacePrefs';
import { previewText } from '../../lib/media';
import { clockTime, cx, dayLabel, errorMessage, formatBytes, MINUTE, uid } from '../../lib/util';
import { SectionHeader } from './Space';
import { ChannelEditor } from './editors';
import { ChannelIcon, EMOJI, PLATFORM_LABEL, Popover, QUICK_REACTIONS, RichText, RoleBadge, StreamCard, detectPlatform, spaceHref } from './shared';

/** Live mode streams this many of a channel's newest messages. */
const WINDOW = 200;

export function ChannelView({ community, channel }: { community: CommunityView; channel: CommunityChannel }) {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const prefs = useSpacePrefs();
  const me = state.me.uid;
  const cid = community.id;
  const key = channelKey(cid, channel.id);
  const messages = channelMessagesOf(state, cid, channel.id);
  const myRank = rankOf(community, me);
  const postAllowed = canPost(community, me, channel);
  const mediaAllowed = can(community, me, 'uploadMedia');
  const moderator = can(community, me, 'moderateMessages');
  const manage = can(community, me, 'manageChannels');
  const level = notifyLevel(prefs, cid, channel.id);
  const overridden = Boolean(prefs.notify[key]);

  const [draft, setDraft] = useState('');
  const [file, setFile] = useState<{ file: File; kind: MediaKind } | null>(null);
  const [replyTo, setReplyTo] = useState<CommunityMessage | null>(null);
  const [uploading, setUploading] = useState<number | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  const [flash, setFlash] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(channel.kind === 'streams');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  // Where "New" starts: what was unread when the channel was opened.
  const [newSince] = useState(() => readMarker(state, spacePrefs.get(), community, channel.id));
  const streamRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const controller = useRef<AbortController | null>(null);

  // Live: stream this channel's history while it is open.
  useEffect(() => actions.watchChannel(cid, channel.id), [actions, cid, channel.id]);
  // No notifications for the channel you're looking at.
  useEffect(() => {
    actions.setActiveChannel(key);
    return () => actions.setActiveChannel(null);
  }, [actions, key]);

  // Reading the channel moves this device's read marker.
  const last = messages[messages.length - 1];
  useEffect(() => {
    if (document.visibilityState === 'visible') spacePrefs.markRead(cid, channel.id, Math.max(Date.now(), last?.createdAt ?? 0));
  }, [cid, channel.id, last?.id, last?.createdAt]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') spacePrefs.markRead(cid, channel.id, Date.now()); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [cid, channel.id]);

  // Stay pinned to the newest message unless the member scrolled up.
  useLayoutEffect(() => {
    const el = streamRef.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q
    ? messages.filter(m => m.text?.toLowerCase().includes(q) || m.attachment?.name.toLowerCase().includes(q)).map(m => m.id)
    : []), [messages, q]);

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`cmsg-${id}`);
    if (!el) { toast('That message is no longer loaded.', 'info'); return; }
    el.scrollIntoView({ block: 'center', behavior: state.settings.appearance.reduceMotion ? 'auto' : 'smooth' });
    setFlash(id);
    window.setTimeout(() => setFlash(f => (f === id ? null : f)), 1600);
  };

  useEffect(() => {
    if (matches.length) scrollToMessage(matches[Math.min(matchIndex, matches.length - 1)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchIndex, matches.length]);

  const onScroll = () => {
    const el = streamRef.current;
    if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  const jumpToLatest = () => {
    const el = streamRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: state.settings.appearance.reduceMotion ? 'auto' : 'smooth' });
  };

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!postAllowed || uploading !== null) return;
    const text = draft.trim();
    let streamLink: StreamLink | undefined;
    if (linkOpen && linkUrl.trim()) {
      const platform = detectPlatform(linkUrl);
      if (!platform) { toast('Stream links must be https links to TikTok, Twitch or YouTube.', 'error'); return; }
      streamLink = { id: uid('link'), platform, url: linkUrl.trim(), label: linkLabel.trim() || `${PLATFORM_LABEL[platform]} stream` };
    }
    if (!text && !file && !streamLink) return;
    const pending = file;
    const reply = replyTo;
    setDraft('');
    setReplyTo(null);
    setAtBottom(true);
    if (streamLink) { setLinkUrl(''); setLinkLabel(''); }
    if (pending) {
      const ctrl = new AbortController();
      controller.current = ctrl;
      setUploading(0);
      try {
        await actions.sendChannelMessage(cid, channel.id, { text, file: pending.file, replyToId: reply?.id, streamLink }, { onProgress: setUploading, signal: ctrl.signal });
        setFile(current => (current === pending ? null : current));
      } catch (err) {
        if (isAbort(err)) {
          toast('Upload cancelled. Your attachment is still here.', 'info');
          setDraft(text);
          setReplyTo(reply);
        } else {
          setFile(current => (current === pending ? null : current));
          toast(errorMessage(err, 'Message not sent.'), 'error');
        }
      } finally {
        controller.current = null;
        setUploading(null);
      }
    } else {
      try {
        await actions.sendChannelMessage(cid, channel.id, { text, replyToId: reply?.id, streamLink });
      } catch (err) {
        setDraft(text);
        setReplyTo(reply);
        toast(errorMessage(err, 'Message not sent.'), 'error');
      }
    }
    inputRef.current?.focus();
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
    if (e.key === 'Escape' && replyTo) setReplyTo(null);
  };

  const react = (m: CommunityMessage, emoji: string) => {
    setMenuFor(null);
    try {
      actions.toggleChannelReaction(cid, channel.id, m.id, emoji);
    } catch (err) {
      toast(errorMessage(err, 'Reaction failed.'), 'error');
    }
  };

  const remove = async (m: CommunityMessage) => {
    setMenuFor(null);
    const own = m.authorId === me;
    const ok = await confirm({
      title: 'Delete message?',
      body: own ? 'It will be removed for everyone in this channel.' : `You’re removing ${userOf(state, m.authorId).displayName}’s message as a moderator.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      actions.deleteChannelMessage(cid, channel.id, m.id);
      toast('Message deleted.');
    } catch (err) {
      toast(errorMessage(err, 'Could not delete the message.'), 'error');
    }
  };

  const copy = async (m: CommunityMessage) => {
    setMenuFor(null);
    try {
      await navigator.clipboard.writeText(m.text ?? '');
      toast('Copied to clipboard.');
    } catch {
      toast('Copy is not available in this browser.', 'error');
    }
  };

  const setLevel = (next: NotifyLevel | null) => {
    if (next) spacePrefs.setNotify(cid, channel.id, next);
    else spacePrefs.clearNotify(cid, channel.id);
    setNotifyOpen(false);
    const effective = next ?? notifyLevel(spacePrefs.get(), cid);
    toast(`#${channel.name}: ${NOTIFY_LABEL[effective].toLowerCase()}.`, 'info');
  };

  const firstNew = messages.find(m => m.createdAt > newSince && m.authorId !== me)?.id;
  const fullHistory = mode === 'demo' || messages.length < WINDOW;
  const BellIcon = level === 'none' ? BellOff : level === 'mentions' ? AtSign : Bell;

  return (
    <section className="space-page channel-view" aria-label={`#${channel.name}`}>
      <SectionHeader
        title={channel.name}
        icon={<ChannelIcon kind={channel.kind} size={18} />}
        subtitle={channel.description || undefined}
        back={{ href: spaceHref(cid, 'channels'), label: 'Back to channels' }}
        strip={false}
        actions={<>
          <button type="button" className={cx('icon-btn', searchOpen && 'active')} onClick={() => { setSearchOpen(v => !v); setQuery(''); setMatchIndex(0); }} aria-pressed={searchOpen} aria-label={`Search #${channel.name}`} title="Search"><Search size={18} /></button>
          <div className="pop-wrap">
            <button type="button" className={cx('icon-btn', (notifyOpen || level !== 'all') && 'active')} onClick={() => setNotifyOpen(v => !v)} aria-haspopup="menu" aria-expanded={notifyOpen} aria-label={`Notifications: ${NOTIFY_LABEL[level]}`} title="Notification settings">
              <BellIcon size={18} />
            </button>
            {notifyOpen && (
              <Popover label={`Notifications for #${channel.name}`} onClose={() => setNotifyOpen(false)} className="notify-pop">
                <p className="pop-title">Notify me about #{channel.name}</p>
                {(['all', 'mentions', 'none'] as NotifyLevel[]).map(l => (
                  <button key={l} type="button" role="menuitemradio" aria-checked={overridden && level === l} onClick={() => setLevel(l)}>
                    {l === 'all' ? <Bell size={15} aria-hidden="true" /> : l === 'mentions' ? <AtSign size={15} aria-hidden="true" /> : <BellOff size={15} aria-hidden="true" />}
                    <span>{NOTIFY_LABEL[l]}</span>
                    {overridden && level === l && <Check size={15} aria-hidden="true" className="pop-check" />}
                  </button>
                ))}
                <button type="button" role="menuitemradio" aria-checked={!overridden} onClick={() => setLevel(null)}>
                  <span className="pop-spacer" aria-hidden="true" />
                  <span>Community default <small>({NOTIFY_LABEL[notifyLevel(prefs, cid)].toLowerCase()})</small></span>
                  {!overridden && <Check size={15} aria-hidden="true" className="pop-check" />}
                </button>
                <p className="pop-note">Saved on this device.</p>
              </Popover>
            )}
          </div>
          {manage && <button type="button" className="icon-btn" onClick={() => setEditOpen(true)} aria-label={`Edit #${channel.name}`} title="Edit channel"><Pencil size={17} /></button>}
        </>}
      />

      {searchOpen && (
        <div className="chat-search" role="search">
          <Search size={15} aria-hidden="true" />
          <label className="sr-only" htmlFor="channel-search">Search messages in #{channel.name}</label>
          <input id="channel-search" autoFocus value={query} onChange={e => { setQuery(e.target.value); setMatchIndex(0); }} placeholder={`Search #${channel.name}`} />
          <span className="muted small" aria-live="polite">{q ? (matches.length ? `${Math.min(matchIndex + 1, matches.length)} of ${matches.length}` : 'No matches') : ''}</span>
          <button type="button" className="icon-btn" disabled={!matches.length} onClick={() => setMatchIndex(i => (i - 1 + matches.length) % matches.length)} aria-label="Previous match"><ChevronUp size={16} /></button>
          <button type="button" className="icon-btn" disabled={!matches.length} onClick={() => setMatchIndex(i => (i + 1) % matches.length)} aria-label="Next match"><ChevronDown size={16} /></button>
          <button type="button" className="icon-btn" onClick={() => { setSearchOpen(false); setQuery(''); }} aria-label="Close search"><X size={16} /></button>
        </div>
      )}

      <div className="channel-stream" ref={streamRef} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions" aria-label={`Messages in #${channel.name}`}>
        {fullHistory ? (
          <div className="channel-start">
            <span className="channel-start-icon" aria-hidden="true"><ChannelIcon kind={channel.kind} size={26} /></span>
            <h2>Welcome to #{channel.name}</h2>
            <p>{channel.description ? `${channel.description} ` : ''}This is the start of the #{channel.name} channel.</p>
            {channel.viewRank > 1 && <p className="channel-private"><Lock size={13} aria-hidden="true" /> Private: only {RANK_AUDIENCE[channel.viewRank].toLowerCase()} can see this channel.</p>}
          </div>
        ) : (
          <p className="channel-window-note">Showing the latest {WINDOW} messages.</p>
        )}

        {messages.map((m, idx) => {
          const prev = messages[idx - 1];
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          const isFirstNew = firstNew === m.id;
          const grouped = Boolean(prev) && !newDay && !isFirstNew && !m.replyTo && prev!.authorId === m.authorId && m.createdAt - prev!.createdAt < 7 * MINUTE;
          const author = userOf(state, m.authorId);
          const mine = m.authorId === me;
          const canDelete = mine || (moderator && rankOf(community, m.authorId) < myRank);
          const reactions = Object.entries(m.reactions).filter(([, users]) => users.length);
          const mention = !mine && mentionsMe(state, m);
          const replyAuthor = m.replyTo ? (m.replyTo.authorId === me ? 'You' : userOf(state, m.replyTo.authorId).displayName) : '';
          return (
            <Fragment key={m.id}>
              {newDay && <div className="day-sep"><span>{dayLabel(m.createdAt)}</span></div>}
              {isFirstNew && <div className="new-sep" role="separator" aria-label="New messages"><span>New</span></div>}
              <article
                id={`cmsg-${m.id}`}
                className={cx('cmsg', grouped && 'grouped', mention && 'mention', m.pending && 'pending', flash === m.id && 'flash', matches.includes(m.id) && 'match', menuFor === m.id && 'menu-open')}
              >
                <div className="cmsg-gutter">
                  {grouped
                    ? <time className="cmsg-side-time" dateTime={new Date(m.createdAt).toISOString()}>{clockTime(m.createdAt)}</time>
                    : <button type="button" className="cmsg-avatar" onClick={() => openUser(author.uid)} aria-label={`View ${author.displayName}`}><Avatar user={author} size="sm" /></button>}
                </div>
                <div className="cmsg-body">
                  {!grouped && (
                    <header className="cmsg-head">
                      <button type="button" className="cmsg-author" onClick={() => openUser(author.uid)}>{author.displayName}</button>
                      <RoleBadge role={roleOf(community, m.authorId)} compact />
                      <time dateTime={new Date(m.createdAt).toISOString()}>{dayLabel(m.createdAt)} {clockTime(m.createdAt)}</time>
                    </header>
                  )}
                  {m.replyTo && (
                    <button type="button" className="quote cmsg-quote" onClick={() => scrollToMessage(m.replyTo!.id)}>
                      <Reply size={12} aria-hidden="true" /> <b>{replyAuthor}</b>
                      <span>{m.replyTo.text || 'Attachment'}</span>
                    </button>
                  )}
                  {m.text && <p className="cmsg-text"><RichText text={m.text} query={query} meHandle={state.me.username} /></p>}
                  {m.attachment && <MediaView url={m.attachment.url} kind={m.attachment.kind} name={m.attachment.name} className="cmsg-media" />}
                  {m.streamLink && <StreamCard link={m.streamLink} />}
                  {reactions.length > 0 && (
                    <div className="reactions">
                      {reactions.map(([emoji, users]) => {
                        const minePressed = users.includes(me);
                        return (
                          <button key={emoji} type="button" className={cx('reaction', minePressed && 'mine')} onClick={() => react(m, emoji)} aria-pressed={minePressed}
                            title={users.map(u => (u === me ? 'You' : userOf(state, u).displayName)).join(', ')}
                            aria-label={`${emoji} ${users.length}. ${minePressed ? 'Remove your reaction' : 'Add reaction'}`}>
                            <span aria-hidden="true">{emoji}</span> {users.length}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {m.pending && <small className="cmsg-pending">Sending…</small>}
                </div>
                {!m.pending && (
                  <div className="cmsg-tools">
                    <button type="button" className="icon-btn cmsg-more" onClick={() => setMenuFor(menuFor === m.id ? null : m.id)} aria-label="Message actions" aria-haspopup="menu" aria-expanded={menuFor === m.id}>
                      <Ellipsis size={16} />
                    </button>
                    {menuFor === m.id && (
                      <Popover label="Message actions" onClose={() => setMenuFor(null)} className="msg-menu left">
                        <div className="menu-reactions" role="group" aria-label="React">
                          {QUICK_REACTIONS.map(e => <button key={e} type="button" role="menuitem" onClick={() => react(m, e)} aria-label={`React ${e}`}>{e}</button>)}
                        </div>
                        {postAllowed && <button type="button" role="menuitem" onClick={() => { setMenuFor(null); setReplyTo(m); inputRef.current?.focus(); }}><Reply size={15} aria-hidden="true" /> Reply</button>}
                        {m.text && <button type="button" role="menuitem" onClick={() => copy(m)}><Copy size={15} aria-hidden="true" /> Copy text</button>}
                        {canDelete && <button type="button" role="menuitem" className="danger-text" onClick={() => remove(m)}><Trash2 size={15} aria-hidden="true" /> {mine ? 'Delete' : 'Delete as moderator'}</button>}
                      </Popover>
                    )}
                  </div>
                )}
              </article>
            </Fragment>
          );
        })}
      </div>

      {!atBottom && (
        <button type="button" className="jump-latest" onClick={jumpToLatest}><ArrowDown size={15} aria-hidden="true" /> Latest</button>
      )}

      {postAllowed ? (
        <form className="composer channel-composer" onSubmit={submit}>
          {replyTo && (
            <div className="composer-context">
              <Reply size={14} aria-hidden="true" />
              <span>
                <b>Replying to {replyTo.authorId === me ? 'yourself' : userOf(state, replyTo.authorId).displayName}</b>
                <small className="clamp-1">{replyTo.text || previewText(replyTo.attachment?.kind)}</small>
              </span>
              <button type="button" className="icon-btn" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><X size={16} /></button>
            </div>
          )}
          {file && (
            <div className="attachment-tray">
              <FilePreview file={file.file} kind={file.kind} className="tray-preview" />
              <div className="tray-info">
                <b><KindIcon kind={file.kind} size={13} /> {file.file.name}</b>
                <small>{formatBytes(file.file.size)} · {file.file.type}</small>
                {uploading !== null
                  ? <div className="tray-progress"><ProgressBar value={uploading} label="Upload progress" /><span>{uploading}%</span></div>
                  : <small className="muted">Add a caption below, then send.</small>}
              </div>
              {uploading !== null
                ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => controller.current?.abort()}>Cancel</button>
                : <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Remove attachment"><X size={16} /></button>}
            </div>
          )}
          {linkOpen && (
            <div className="link-fields">
              <label className="field"><span>Stream link</span><input type="url" inputMode="url" value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://www.twitch.tv/…" aria-invalid={Boolean(linkUrl) && !detectPlatform(linkUrl)} /></label>
              <label className="field"><span>Label</span><input value={linkLabel} onChange={e => setLinkLabel(e.target.value)} placeholder="e.g. Live now: speedrun night" maxLength={80} /></label>
            </div>
          )}
          <div className="composer-row">
            <MediaPickerButton
              className="icon-btn composer-btn"
              label={mediaAllowed ? 'Attach photo, video or audio' : 'Your role can’t share media here'}
              onPick={(f, kind) => { setFile({ file: f, kind }); inputRef.current?.focus(); }}
              onError={msg => toast(msg, 'error')}
              disabled={!mediaAllowed || uploading !== null}
            >
              <Paperclip size={19} />
            </MediaPickerButton>
            {channel.kind === 'streams' && (
              <button type="button" className={cx('icon-btn composer-btn', linkOpen && 'active')} onClick={() => setLinkOpen(v => !v)} aria-pressed={linkOpen} aria-label="Add a stream link"><Link2 size={19} /></button>
            )}
            <div className="composer-input">
              <label className="sr-only" htmlFor={`channel-composer-${channel.id}`}>Message #{channel.name}</label>
              <textarea
                id={`channel-composer-${channel.id}`}
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={file ? 'Add a caption…' : channel.kind === 'announcements' ? 'Write an announcement…' : `Message #${channel.name}`}
                maxLength={4000}
              />
              <div className="emoji-wrap pop-wrap">
                <button type="button" className="icon-btn" onClick={() => setEmojiOpen(v => !v)} aria-label="Insert emoji" aria-expanded={emojiOpen} aria-haspopup="true"><Smile size={18} /></button>
                {emojiOpen && (
                  <Popover label="Emoji" role="group" onClose={() => setEmojiOpen(false)} className="emoji-pop">
                    {EMOJI.map(e => (
                      <button key={e} type="button" onClick={() => { setDraft(d => d + e); setEmojiOpen(false); inputRef.current?.focus(); }} aria-label={`Insert ${e}`}>{e}</button>
                    ))}
                  </Popover>
                )}
              </div>
            </div>
            <button type="submit" className="send-btn" aria-label="Send message" disabled={uploading !== null || (!draft.trim() && !file && !(linkOpen && linkUrl.trim()))}>
              <Send size={17} />
            </button>
          </div>
        </form>
      ) : (
        <div className="composer composer-locked" role="note">
          <Lock size={15} aria-hidden="true" />
          <span>{RANK_AUDIENCE[channel.sendRank]} can post in #{channel.name}. You can read and react.</span>
        </div>
      )}

      {editOpen && <ChannelEditor community={community} channel={channel} onClose={() => setEditOpen(false)} />}
    </section>
  );
}
