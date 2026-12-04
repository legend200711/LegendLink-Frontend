import { useMemo, useState } from 'react';
import { Check, Clock, Crown, Globe, Hash, Lock, Mail, Plus, Users } from 'lucide-react';
import type { CommunityPrivacy, CommunityView } from '../models';
import { DemoBadge, EmptyState, PageHeader, Pill, SearchField, Segmented, TabPanel, Tabs } from '../components/ui';
import { Modal } from '../components/Modal';
import { useToast } from '../components/feedback';
import { CommunityDetail } from './CommunityDetail';
import { useStore } from '../state/store';
import { roleOf } from '../state/selectors';
import { navigate } from '../lib/router';
import { compactNumber, cx, errorMessage } from '../lib/util';

const CATEGORIES = ['Creative', 'Gaming', 'Music', 'Photography', 'Lifestyle', 'Community'];
export const ICONS = ['✦', '⌘', '◈', '◎', '♫', '⬢', '✶', '☾', 'ϟ', '♛'];
export const COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'cyan'];

type Tab = 'discover' | 'joined' | 'invites';

export function CommunitiesPage({ communityId, channelId }: { communityId?: string; channelId?: string }) {
  const { state, mode } = useStore();
  if (mode === 'live') {
    // Communities have no backend yet (no Firestore rules for channels or posts), so live mode
    // shows an honest "coming soon" state instead of locally simulated communities.
    return (
      <div className="page">
        <PageHeader eyebrow="BECOMING LEGENDS" title="Find your people" subtitle="Communities built around the things that bring us together." />
        <EmptyState
          icon={<Crown size={26} />}
          title="Communities are coming soon"
          body="Becoming Legends communities will open here once their backend is ready. Until then, share with friends in Messages and Moments."
          action={<a className="btn btn-ghost" href="#/moments">Go to Moments</a>}
        />
      </div>
    );
  }
  if (communityId) {
    const community = state.communities.find(c => c.id === communityId);
    if (!community) {
      return (
        <div className="page">
          <EmptyState icon={<Crown size={26} />} title="Community not found" body="It may have been deleted or the link is wrong." action={<a className="btn btn-ghost" href="#/communities">Back to communities</a>} />
        </div>
      );
    }
    return <CommunityDetail community={community} channelId={channelId} />;
  }
  return <Discovery />;
}

function Discovery() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.me.uid;
  const [tab, setTab] = useState<Tab>('discover');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [createOpen, setCreateOpen] = useState(false);

  const joined = state.communities.filter(c => roleOf(c, me));
  const invites = state.communities.filter(c => c.pendingInvites.includes(me) && !roleOf(c, me));
  const base = tab === 'joined' ? joined : tab === 'invites' ? invites : state.communities;
  const list = useMemo(() => base.filter(c => {
    if (category !== 'All' && c.category !== category) return false;
    const q = query.trim().toLowerCase();
    return !q || c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
  }), [base, category, query]);

  const act = (c: CommunityView) => {
    try {
      if (c.pendingInvites.includes(me)) {
        actions.respondCommunityInvite(c.id, true);
        toast(`Welcome to ${c.title}!`);
        return;
      }
      if (c.joinRequests.includes(me)) {
        actions.cancelJoinRequest(c.id);
        toast('Join request withdrawn.', 'info');
        return;
      }
      const result = actions.joinCommunity(c.id);
      toast(result === 'joined' ? `You joined ${c.title}.` : `Request sent to ${c.title}. An admin will review it.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not join.'), 'error');
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="BECOMING LEGENDS"
        title="Find your people"
        badge={<DemoBadge hint="Communities have no backend contract yet. Everything here is simulated locally." />}
        subtitle="Communities built around the things that bring us together."
        actions={<button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><Plus size={16} aria-hidden="true" /> Create community</button>}
      />
      <Tabs idBase="communities" label="Community lists" value={tab} onChange={setTab} tabs={[
        { value: 'discover', label: 'Discover' },
        { value: 'joined', label: 'Joined', count: joined.length },
        { value: 'invites', label: 'Invitations', count: invites.length },
      ]} />
      <TabPanel idBase="communities" value={tab} className="stack">
        <div className="toolbar wrap">
          <SearchField value={query} onChange={setQuery} placeholder="Search communities" label="Search communities" />
          <div className="chip-scroll" role="group" aria-label="Filter by category">
            {['All', ...CATEGORIES].map(cat => (
              <button key={cat} type="button" className={cx('chip', category === cat && 'active')} aria-pressed={category === cat} onClick={() => setCategory(cat)}>{cat}</button>
            ))}
          </div>
        </div>
        {list.length ? (
          <div className="community-grid">
            {list.map(c => {
              const role = roleOf(c, me);
              const invited = c.pendingInvites.includes(me) && !role;
              const requested = c.joinRequests.includes(me);
              return (
                <article key={c.id} className={cx('panel community-card', `tone-${c.colorScheme}`)}>
                  <a className="community-art" href={`#/communities/${c.id}`} aria-label={`Open ${c.title}`}>
                    <span className="community-symbol" aria-hidden="true">{c.iconSymbol}</span>
                    <small>{c.tag}</small>
                  </a>
                  <div className="community-body">
                    <h3><a href={`#/communities/${c.id}`}>{c.title}</a></h3>
                    <div className="chip-row">
                      <Pill tone="muted">{c.privacy === 'private' ? <><Lock size={11} aria-hidden="true" /> Private</> : <><Globe size={11} aria-hidden="true" /> Public</>}</Pill>
                      {role && <Pill tone="blue"><Crown size={11} aria-hidden="true" /> {role}</Pill>}
                      {invited && <Pill tone="green"><Mail size={11} aria-hidden="true" /> Invited</Pill>}
                    </div>
                    <p className="clamp-2">{c.description}</p>
                    <div className="community-meta">
                      <span><Users size={13} aria-hidden="true" /> {compactNumber(c.memberCount)} members</span>
                      <span><Hash size={13} aria-hidden="true" /> {c.channelList.length} channels</span>
                    </div>
                    <div className="btn-row">
                      <a className="btn btn-ghost btn-sm" href={`#/communities/${c.id}`}>View</a>
                      {!role && (
                        <button type="button" className={cx('btn btn-sm', requested ? 'btn-ghost' : 'btn-primary')} onClick={() => act(c)}>
                          {invited ? <><Check size={14} aria-hidden="true" /> Accept invite</> : requested ? <><Clock size={14} aria-hidden="true" /> Requested · Withdraw</> : c.privacy === 'private' ? 'Request to join' : 'Join'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={tab === 'invites' ? <Mail size={24} /> : <Crown size={24} />}
            title={tab === 'invites' ? 'No invitations' : tab === 'joined' ? 'You haven’t joined a community yet' : 'No communities match'}
            body={tab === 'invites' ? 'When someone invites you to a private community, it shows up here.' : tab === 'joined' ? 'Discover one you like or create your own.' : 'Try another search or category.'}
            action={tab !== 'invites' ? <button type="button" className="btn btn-primary" onClick={() => (tab === 'joined' ? setTab('discover') : setCreateOpen(true))}>{tab === 'joined' ? 'Discover communities' : 'Create a community'}</button> : undefined}
          />
        )}
      </TabPanel>
      {createOpen && <CreateCommunity onClose={() => setCreateOpen(false)} />}
    </div>
  );
}

function CreateCommunity({ onClose }: { onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [privacy, setPrivacy] = useState<CommunityPrivacy>('public');
  const [icon, setIcon] = useState(ICONS[0]);
  const [color, setColor] = useState(COLORS[0]);
  const [error, setError] = useState('');

  const create = () => {
    setError('');
    if (description.trim().length < 10) { setError('Add a short description (at least 10 characters).'); return; }
    try {
      const id = actions.createCommunity({ title, description, category, privacy, iconSymbol: icon, colorScheme: color });
      onClose();
      navigate(`/communities/${id}`);
      toast(`${title.trim()} is live. You're the owner.`);
    } catch (err) {
      setError(errorMessage(err, 'Could not create the community.'));
    }
  };

  return (
    <Modal open onClose={onClose} title="Create a community" subtitle="You’ll be the owner. You can change everything later." size="md" variant="sheet"
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={create} disabled={title.trim().length < 3}>Create community</button></>}>
      <div className="stack">
        <div className={cx('create-preview', `tone-${color}`)} aria-hidden="true"><span>{icon}</span><b>{title || 'Your community'}</b><small>{category.toUpperCase()} · {privacy === 'private' ? 'PRIVATE' : 'PUBLIC'}</small></div>
        <label className="field"><span>Name</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={48} placeholder="e.g. Midnight Creators" data-autofocus /></label>
        <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={280} rows={3} placeholder="What is this community about?" /></label>
        <div className="field-row">
          <label className="field"><span>Category</span><select value={category} onChange={e => setCategory(e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
          <div className="field"><span>Privacy</span>
            <Segmented<CommunityPrivacy> label="Privacy" value={privacy} onChange={setPrivacy} options={[{ value: 'public', label: 'Public', icon: <Globe size={14} aria-hidden="true" /> }, { value: 'private', label: 'Private', icon: <Lock size={14} aria-hidden="true" /> }]} />
          </div>
        </div>
        <small className="muted">{privacy === 'public' ? 'Anyone can find, read and join.' : 'People can find it, but must be invited or approved to join and read channels.'}</small>
        <div className="field"><span>Icon</span>
          <div className="swatch-row" role="radiogroup" aria-label="Community icon">
            {ICONS.map(i => <button key={i} type="button" role="radio" aria-checked={icon === i} className={cx('swatch icon-swatch', icon === i && 'active')} onClick={() => setIcon(i)}>{i}</button>)}
          </div>
        </div>
        <div className="field"><span>Color</span>
          <div className="swatch-row" role="radiogroup" aria-label="Community color">
            {COLORS.map(c => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} className={cx('swatch color-swatch', `tone-${c}`, color === c && 'active')} onClick={() => setColor(c)} />)}
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
