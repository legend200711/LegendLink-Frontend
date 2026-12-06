import { useMemo, useState } from 'react';
import { Crown, Globe, Lock, Mail, Plus, Users, Check, X } from 'lucide-react';
import type { CommunityPrivacy, HangoutCommunity } from '../models';
import { EmptyState, PageHeader, Pill, SearchField, Segmented, Spinner, TabPanel, Tabs } from '../components/ui';
import { Modal } from '../components/Modal';
import { useToast } from '../components/feedback';
import { loadHangout, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { navigate } from '../lib/router';
import { cx, errorMessage } from '../lib/util';
import { CATEGORIES, CommunityAvatar, ROLE_LABEL } from './communityUi';
import { CommunityPage } from './CommunityPage';

type Tab = 'discover' | 'joined' | 'invites';

export function CommunitiesPage({ communityId, section, channelId }: { communityId?: string; section?: string; channelId?: string }) {
  const hang = useHangout();
  if (!hang.available) {
    return (
      <div className="page">
        <PageHeader eyebrow="COMMUNITIES" title="Find your people" subtitle="Independent spaces with their own chat, channels, events and media." />
        <EmptyState icon={<Crown size={26} />} title="Communities need the live connection" body="This preview isn’t connected to Firebase, so there are no real communities to show." />
      </div>
    );
  }
  if (communityId) return <CommunityPage id={communityId} section={section} channelId={channelId} />;
  return <Directory />;
}

function Directory() {
  const hang = useHangout();
  const [tab, setTab] = useState<Tab>(hang.invites.length ? 'invites' : 'discover');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [createOpen, setCreateOpen] = useState(false);

  const joined = hang.communities.filter(c => hang.myRoles[c.id]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return hang.communities.filter(c =>
      (category === 'All' || c.category === category) &&
      (!q || c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)));
  }, [hang.communities, query, category]);
  const usedCategories = ['All', ...CATEGORIES.filter(c => hang.communities.some(x => x.category === c))];

  return (
    <div className="page">
      <PageHeader
        eyebrow="COMMUNITIES"
        title="Find your people"
        subtitle="Independent spaces with their own chat, channels, events and media."
        actions={<button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><Plus size={17} aria-hidden="true" /> Create community</button>}
      />
      <Tabs idBase="communities" label="Communities" value={tab} onChange={setTab} tabs={[
        { value: 'discover', label: 'Discover' },
        { value: 'joined', label: 'Your communities', count: joined.length },
        { value: 'invites', label: 'Invitations', count: hang.invites.length },
      ]} />
      <TabPanel idBase="communities" value={tab} className="tab-body">
        {tab === 'discover' && (
          <>
            <div className="filter-bar">
              <SearchField value={query} onChange={setQuery} placeholder="Search communities" label="Search communities" />
              {usedCategories.length > 1 && (
                <div className="chip-row" role="group" aria-label="Category">
                  {usedCategories.map(c => <button key={c} type="button" className={cx('chip', category === c && 'active')} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}
                </div>
              )}
            </div>
            {!hang.communitiesReady ? <div className="center-pad"><Spinner label="Loading communities" /></div> : list.length ? (
              <div className="community-cards">{list.map(c => <CommunityCard key={c.id} c={c} />)}</div>
            ) : (
              <EmptyState
                icon={<Crown size={26} />}
                title={hang.communities.length ? 'No communities match' : 'No communities yet'}
                body={hang.communities.length ? 'Try another search or category.' : 'Be the first to start one: give it a name and invite your friends.'}
                action={!hang.communities.length && <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><Plus size={16} aria-hidden="true" /> Create community</button>}
              />
            )}
          </>
        )}
        {tab === 'joined' && (joined.length
          ? <div className="community-cards">{joined.map(c => <CommunityCard key={c.id} c={c} />)}</div>
          : <EmptyState icon={<Users size={26} />} title="You haven’t joined a community" body="Join one from Discover or create your own." action={<button type="button" className="btn btn-ghost" onClick={() => setTab('discover')}>Discover communities</button>} />)}
        {tab === 'invites' && <Invites />}
      </TabPanel>
      <CreateCommunity open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

function CommunityCard({ c }: { c: HangoutCommunity }) {
  const hang = useHangout();
  const role = hang.myRoles[c.id];
  const count = hang.memberCounts[c.id] ?? 0;
  return (
    <a href={`#/communities/${c.id}`} className="community-card">
      <div className="cc-banner" style={c.bannerUrl ? { backgroundImage: `url("${c.bannerUrl}")` } : undefined} />
      <div className="cc-body">
        <CommunityAvatar community={c} size="lg" />
        <div className="cc-text">
          <h3>{c.title}</h3>
          <p>{c.description || 'No description yet.'}</p>
        </div>
        <div className="cc-meta">
          <span><Users size={13} aria-hidden="true" /> {count} {count === 1 ? 'member' : 'members'}</span>
          <span>{c.privacy === 'private' ? <><Lock size={13} aria-hidden="true" /> Private</> : <><Globe size={13} aria-hidden="true" /> Public</>}</span>
          <Pill tone="muted">{c.category}</Pill>
          {role && <Pill tone="blue">{ROLE_LABEL[role]}</Pill>}
        </div>
      </div>
    </a>
  );
}

function Invites() {
  const { state } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const [busy, setBusy] = useState('');
  if (!hang.invites.length) return <EmptyState icon={<Mail size={26} />} title="No invitations" body="When a community invites you, it shows up here." />;
  const respond = async (communityId: string, accept: boolean) => {
    setBusy(communityId);
    try {
      const h = await loadHangout();
      if (accept) {
        await h.joinCommunity(communityId);
        hang.setMyRole(communityId, 'member');
        navigate(`/communities/${communityId}`);
      } else {
        await h.declineInvite(communityId);
        toast('Invitation declined.');
      }
    } catch (err) {
      toast(errorMessage(err, 'Could not respond to the invitation.'), 'error');
    } finally { setBusy(''); }
  };
  return (
    <ul className="list-card">
      {hang.invites.map(i => (
        <li key={i.communityId} className="list-row">
          <span className="list-icon"><Mail size={18} aria-hidden="true" /></span>
          <span className="list-text"><b>{i.communityTitle}</b><small>Invited by {userOf(state, i.fromUid).displayName}</small></span>
          <span className="btn-row">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy === i.communityId} onClick={() => respond(i.communityId, true)}><Check size={15} aria-hidden="true" /> Join</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy === i.communityId} onClick={() => respond(i.communityId, false)}><X size={15} aria-hidden="true" /> Decline</button>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function CreateCommunity({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hang = useHangout();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General');
  const [privacy, setPrivacy] = useState<CommunityPrivacy>('public');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (title.trim().length < 3) { toast('Give your community a name of at least 3 characters.', 'error'); return; }
    setBusy(true);
    try {
      const h = await loadHangout();
      const id = await h.createCommunity({ title, description, category, privacy });
      hang.setMyRole(id, 'owner');
      onClose();
      setTitle(''); setDescription('');
      toast('Community created. Invite your friends!');
      navigate(`/communities/${id}`);
    } catch (err) {
      toast(errorMessage(err, 'Could not create the community.'), 'error');
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Create a community" subtitle="You’ll be the owner. It starts with #general, #announcements and #photos-and-videos." dismissible={!busy}
      footer={<div className="btn-row end"><button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button><button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>{busy && <Spinner size={15} label="Creating" />} Create</button></div>}>
      <div className="form-grid">
        <label className="field"><span>Name</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} placeholder="e.g. Midnight Gamers" autoFocus /></label>
        <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={600} placeholder="What is this community about?" /></label>
        <label className="field"><span>Category</span>
          <select value={category} onChange={e => setCategory(e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
        </label>
        <div className="field"><span>Privacy</span>
          <Segmented label="Privacy" value={privacy} onChange={setPrivacy} options={[
            { value: 'public', label: 'Public', icon: <Globe size={14} aria-hidden="true" /> },
            { value: 'private', label: 'Private', icon: <Lock size={14} aria-hidden="true" /> },
          ]} />
          <small className="muted">{privacy === 'public' ? 'Anyone can find it, read it and join.' : 'Anyone can find it, but only invited or approved members can see inside.'}</small>
        </div>
      </div>
    </Modal>
  );
}
