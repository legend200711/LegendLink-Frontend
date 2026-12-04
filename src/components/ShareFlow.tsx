/**
 * Universal Media Sharing — one flow for every destination:
 * private message, group conversation, Nexus Moments, Becoming Legends community.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Camera, CircleAlert, CircleCheck, Globe, ImagePlus, Lock, MessageCircle, RotateCcw, Upload, Users, UserRoundCheck } from 'lucide-react';
import type { MediaKind, MomentAudience } from '../types';
import type { ShareTarget } from '../models';
import { Modal } from './Modal';
import { FileMeta, FilePreview, MediaPickerButton } from './Media';
import { PeoplePicker } from './PeoplePicker';
import { DemoBadge, EmptyState, ProgressBar, Segmented } from './ui';
import { useToast } from './feedback';
import { isAbort, useStore } from '../state/store';
import { visibleStructure } from '../state/communitySelectors';
import { can, canPost, rankOf } from '../lib/communityAccess';
import { normalizeMediaFile, validateMedia } from '../lib/media';
import { navigate } from '../lib/router';
import { cx, errorMessage, formatBytes } from '../lib/util';

export interface ShareRequest {
  file?: File;
  target?: ShareTarget;
  title?: string;
}

type Step = 'pick' | 'compose' | 'uploading' | 'done' | 'error';
type TargetKind = ShareTarget['kind'];

export function ShareFlow({ request, onClose, onBusyChange }: { request: ShareRequest | null; onClose: () => void; onBusyChange?: (busy: boolean) => void }) {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const open = Boolean(request);

  const [step, setStep] = useState<Step>('pick');
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<MediaKind>('image');
  const [caption, setCaption] = useState('');
  const [targetKind, setTargetKind] = useState<TargetKind>('direct');
  const [directId, setDirectId] = useState<string[]>([]);
  const [groupId, setGroupId] = useState<string[]>([]);
  // Live mode: custom ('selected') audiences can't be enforced by the Firestore rules, so they fall back to friends.
  const startAudience = (): MomentAudience => {
    const a = state.settings.moments.defaultAudience;
    return mode === 'live' && a === 'selected' ? 'friends' : a;
  };
  const [audience, setAudience] = useState<MomentAudience>(startAudience);
  const [selectedUids, setSelectedUids] = useState<string[]>(state.settings.moments.defaultSelected);
  const [communityId, setCommunityId] = useState('');
  const [channelId, setChannelId] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [doneRoute, setDoneRoute] = useState('');
  const [dragging, setDragging] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => { onBusyChange?.(step === 'uploading'); }, [step, onBusyChange]);

  // Reset whenever the flow is (re)opened.
  useEffect(() => {
    if (!request) return;
    const t = request.target;
    setFile(null);
    setCaption('');
    setProgress(0);
    setError('');
    setDoneRoute('');
    setAudience(startAudience());
    setSelectedUids(state.settings.moments.defaultSelected);
    setTargetKind(mode === 'live' && t?.kind === 'group' ? 'direct' : t?.kind ?? 'direct');
    setDirectId(t?.kind === 'direct' && t.userId ? [t.userId] : []);
    setGroupId(t?.kind === 'group' && t.conversationId ? [t.conversationId] : []);
    setCommunityId(t?.kind === 'community' && t.communityId ? t.communityId : '');
    setChannelId(t?.kind === 'community' && t.channelId ? t.channelId : '');
    if (request.file) {
      const prefilled = normalizeMediaFile(request.file);
      const check = validateMedia(prefilled);
      if (check.ok) { setFile(prefilled); setKind(check.kind); setStep('compose'); return; }
      setError(check.error);
    }
    setStep('pick');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const friends = useMemo(() => state.friendIds.map(id => state.users[id]).filter(Boolean), [state.friendIds, state.users]);
  const directPeople = useMemo(() => {
    const ids = new Set(state.friendIds);
    state.conversations.filter(c => c.kind === 'direct').forEach(c => c.participantIds.forEach(p => p !== state.me.uid && ids.add(p)));
    return Array.from(ids).map(id => state.users[id]).filter(Boolean);
  }, [state.friendIds, state.conversations, state.users, state.me.uid]);
  const groups = state.conversations.filter(c => c.kind === 'group');
  const myCommunities = state.communities.filter(c => c.members.some(m => m.uid === state.me.uid) && can(c, state.me.uid, 'uploadMedia'));
  const community = myCommunities.find(c => c.id === communityId);
  const myRank = community ? rankOf(community, state.me.uid) : 0;
  const channels = useMemo(
    () => (community ? visibleStructure(state, community).channels.filter(ch => canPost(community, state.me.uid, ch)) : []),
    [community, state],
  );

  // Live mode: load the chosen community's channels.
  useEffect(() => (community ? actions.watchSpace(community.id, myRank) : undefined), [actions, community?.id, myRank]);

  useEffect(() => {
    if (community && !channels.some(c => c.id === channelId)) {
      setChannelId(channels.find(c => c.kind === 'media')?.id ?? channels[0]?.id ?? '');
    }
  }, [community, channels, channelId]);

  const accept = (picked: File) => {
    const f = normalizeMediaFile(picked);
    const check = validateMedia(f);
    if (!check.ok) { setError(check.error); return; }
    setError('');
    setFile(f);
    setKind(check.kind);
    setStep('compose');
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) accept(f);
  };

  const ready = Boolean(file) && (
    (targetKind === 'direct' && directId.length === 1) ||
    (targetKind === 'group' && groupId.length === 1) ||
    (targetKind === 'moment' && (audience !== 'selected' || selectedUids.length > 0)) ||
    (targetKind === 'community' && Boolean(communityId && channelId))
  );

  const destinationName = (() => {
    if (targetKind === 'direct') return directId[0] ? state.users[directId[0]]?.displayName ?? 'friend' : 'a friend';
    if (targetKind === 'group') return groups.find(g => g.id === groupId[0])?.name ?? 'a group';
    if (targetKind === 'moment') return 'Nexus Moments';
    return community ? `${community.title} · #${channels.find(c => c.id === channelId)?.name ?? ''}` : 'a community';
  })();

  const isLiveDestination = mode === 'live' && targetKind !== 'group';

  async function submit() {
    if (!file || !ready) return;
    const ctrl = new AbortController();
    controller.current = ctrl;
    setStep('uploading');
    setProgress(0);
    setError('');
    const controls = { onProgress: setProgress, signal: ctrl.signal, discardOnError: true };
    try {
      if (targetKind === 'direct') {
        const convId = await actions.startDirect(directId[0]);
        await actions.sendMessage(convId, { text: caption, file }, controls);
        setDoneRoute(`/messages/${convId}`);
      } else if (targetKind === 'group') {
        await actions.sendMessage(groupId[0], { text: caption, file }, controls);
        setDoneRoute(`/messages/${groupId[0]}`);
      } else if (targetKind === 'moment') {
        await actions.publishMoment({ file, caption, audience, selectedUids }, controls);
        setDoneRoute('/moments/archive');
      } else {
        await actions.sendChannelMessage(communityId, channelId, { text: caption, file }, controls);
        setDoneRoute(`/communities/${communityId}/channel/${channelId}`);
      }
      setProgress(100);
      setStep('done');
    } catch (err) {
      if (isAbort(err)) {
        setStep('compose');
        toast('Upload cancelled. Nothing was shared.', 'info');
      } else {
        setError(errorMessage(err, 'Upload failed. Check your connection and try again.'));
        setStep('error');
      }
    } finally {
      controller.current = null;
    }
  }

  const close = () => {
    if (step === 'uploading') return;
    onClose();
  };

  const view = () => {
    onClose();
    if (doneRoute) navigate(doneRoute);
  };

  const footer = (() => {
    if (step === 'compose') {
      return (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => { setFile(null); setStep('pick'); }}>Change file</button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={!ready}>
            <Upload size={16} aria-hidden="true" />
            {targetKind === 'moment' ? 'Share Moment' : targetKind === 'community' ? 'Post' : 'Send'}
          </button>
        </>
      );
    }
    if (step === 'uploading') {
      return <button type="button" className="btn btn-ghost" onClick={() => controller.current?.abort()}>Cancel upload</button>;
    }
    if (step === 'done') {
      return (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => { setFile(null); setCaption(''); setStep('pick'); }}>Share another</button>
          <button type="button" className="btn btn-primary" onClick={view} data-autofocus>View</button>
        </>
      );
    }
    if (step === 'error') {
      return (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setStep('compose')}>Back</button>
          <button type="button" className="btn btn-primary" onClick={submit}><RotateCcw size={15} aria-hidden="true" /> Try again</button>
        </>
      );
    }
    return null;
  })();

  return (
    <Modal
      open={open}
      onClose={close}
      title={request?.title ?? 'Share media'}
      subtitle={step === 'pick' ? 'Photos, videos or audio already on your device.' : undefined}
      size="lg"
      variant="sheet"
      footer={footer}
      dismissible={step !== 'uploading'}
      className="share-modal"
    >
      {step === 'pick' && (
        <div
          className={cx('dropzone', dragging && 'dragging')}
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="dropzone-icon" aria-hidden="true"><ImagePlus size={28} /></span>
          <b>Choose media from your device</b>
          <small>JPEG, PNG, WebP, GIF up to 20 MB · MP4, WebM, MOV up to 200 MB · MP3, M4A, WAV, OGG, AAC up to 50 MB</small>
          <MediaPickerButton onPick={accept} onError={setError} className="btn btn-primary">
            <Upload size={16} aria-hidden="true" /> Browse files
          </MediaPickerButton>
          <small className="muted hide-mobile">or drag a file here</small>
          {error && <p className="form-error" role="alert"><CircleAlert size={15} aria-hidden="true" /> {error}</p>}
        </div>
      )}

      {step === 'compose' && file && (
        <div className="share-compose">
          <div className="share-preview">
            <FilePreview file={file} kind={kind} />
            <FileMeta file={file} kind={kind} />
          </div>
          <div className="share-options">
            <label className="field">
              <span>Caption <small>(optional)</small></span>
              <textarea value={caption} onChange={e => setCaption(e.target.value)} rows={2} maxLength={500} placeholder="Add a little context…" />
            </label>

            <div className="field">
              <span id="share-dest-label">Share to</span>
              <Segmented<TargetKind>
                label="Share destination"
                value={targetKind}
                onChange={setTargetKind}
                options={[
                  { value: 'direct' as const, label: 'Message', icon: <MessageCircle size={14} aria-hidden="true" /> },
                  { value: 'group' as const, label: 'Group', icon: <Users size={14} aria-hidden="true" /> },
                  { value: 'moment' as const, label: 'Moment', icon: <Camera size={14} aria-hidden="true" /> },
                  { value: 'community' as const, label: 'Community', icon: <Globe size={14} aria-hidden="true" /> },
                ].filter(o => mode !== 'live' || o.value !== 'group')}
              />
            </div>

            {targetKind === 'direct' && (
              <PeoplePicker label="Choose a friend" people={directPeople} selected={directId} onChange={setDirectId} emptyText="Add friends to share privately." maxHeight={230} />
            )}

            {targetKind === 'group' && (
              groups.length ? (
                <div className="option-list" role="radiogroup" aria-label="Choose a group">
                  {groups.map(g => (
                    <button key={g.id} type="button" role="radio" aria-checked={groupId[0] === g.id} className={cx('option-row', groupId[0] === g.id && 'selected')} onClick={() => setGroupId([g.id])}>
                      <span className={cx('option-icon', `tone-${g.color}`)} aria-hidden="true"><Users size={15} /></span>
                      <span><b>{g.name}</b><small>{g.participantIds.length} members</small></span>
                    </button>
                  ))}
                </div>
              ) : (
                <EmptyState compact icon={<Users size={20} />} title="No group conversations yet" body={mode === 'live' ? 'Group chats need a backend contract that is not available yet.' : 'Create a group from Messages first.'} />
              )
            )}

            {targetKind === 'moment' && (
              <div className="field">
                <span>Audience</span>
                <Segmented<MomentAudience>
                  label="Moment audience"
                  value={audience}
                  onChange={setAudience}
                  options={[
                    { value: 'friends' as const, label: 'Friends', icon: <Users size={14} aria-hidden="true" /> },
                    { value: 'selected' as const, label: 'Custom', icon: <UserRoundCheck size={14} aria-hidden="true" /> },
                    { value: 'private' as const, label: 'Only me', icon: <Lock size={14} aria-hidden="true" /> },
                  ].filter(o => mode !== 'live' || o.value !== 'selected')}
                />
                <small className="muted">
                  {audience === 'friends' && `Visible to your ${friends.length} friends for 24 hours.`}
                  {audience === 'selected' && `Visible only to the ${selectedUids.length || 'people'} you choose for 24 hours.`}
                  {audience === 'private' && 'Only you can see it. It still expires after 24 hours and stays in your archive.'}
                </small>
                {audience === 'selected' && (
                  <PeoplePicker multiple label="Custom audience" people={friends} selected={selectedUids} onChange={setSelectedUids} maxHeight={200} />
                )}
              </div>
            )}

            {targetKind === 'community' && (
              myCommunities.length ? (
                <div className="field-row">
                  <label className="field">
                    <span>Community</span>
                    <select value={communityId} onChange={e => setCommunityId(e.target.value)}>
                      <option value="">Choose a community</option>
                      {myCommunities.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Channel</span>
                    <select value={channelId} onChange={e => setChannelId(e.target.value)} disabled={!community}>
                      {channels.map(ch => <option key={ch.id} value={ch.id}>#{ch.name}</option>)}
                    </select>
                  </label>
                </div>
              ) : (
                <EmptyState compact icon={<Globe size={20} />} title="You haven't joined a community" body="Join one in Becoming Legends to share there." />
              )
            )}

            <p className="share-note">
              {isLiveDestination
                ? 'Uploads securely to LegendLink storage.'
                : mode === 'live'
                  ? <><DemoBadge label="Local preview" hint="This destination has no backend contract yet." /> Stays on this device until the backend is connected.</>
                  : <><DemoBadge /> Upload is simulated in this browser.</>}
            </p>
          </div>
        </div>
      )}

      {step === 'uploading' && file && (
        <div className="share-status" aria-live="polite">
          <span className="status-icon uploading" aria-hidden="true"><Upload size={24} /></span>
          <b>Sharing to {destinationName}…</b>
          <small>{file.name} · {formatBytes(file.size)}</small>
          <ProgressBar value={progress} label="Upload progress" />
          <span className="progress-pct">{progress}%</span>
        </div>
      )}

      {step === 'done' && (
        <div className="share-status" role="status">
          <span className="status-icon success" aria-hidden="true"><CircleCheck size={26} /></span>
          <b>Shared to {destinationName}</b>
          <small>{targetKind === 'moment' ? 'Your Moment is live for 24 hours.' : 'Delivered.'}</small>
        </div>
      )}

      {step === 'error' && (
        <div className="share-status" role="alert">
          <span className="status-icon failed" aria-hidden="true"><CircleAlert size={26} /></span>
          <b>Couldn't share that</b>
          <small>{error}</small>
        </div>
      )}
    </Modal>
  );
}
