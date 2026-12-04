/**
 * Dialogs for creating and editing communities, categories, channels and events,
 * and for inviting friends. Used from the directory, the space and its settings.
 */
import { useMemo, useState, type FormEvent } from 'react';
import { Globe, Lock, Mail, Trash2 } from 'lucide-react';
import type { BannerStyle, ChannelKind, CommunityCategory, CommunityChannel, CommunityPrivacy, CommunityView, RoleRank } from '../../models';
import { Modal } from '../../components/Modal';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Segmented } from '../../components/ui';
import { useConfirm, useToast } from '../../components/feedback';
import { useStore } from '../../state/store';
import { visibleStructure } from '../../state/communitySelectors';
import {
  RANKS, RANK_AUDIENCE, TEMPLATES, effectiveViewRank, rankOf, roleOf, slugifyChannel, sortCategories, type TemplateId,
} from '../../lib/communityAccess';
import { navigate } from '../../lib/router';
import { cx, DAY, errorMessage, HOUR } from '../../lib/util';
import { BANNERS, BannerArt, CATEGORIES, CHANNEL_KINDS, COLORS, ChannelIcon, CommunityIcon, ICONS, spacePath } from './shared';

// ─── Shared fields ───────────────────────────────────────────────────────────

export function RankSelect({ value, onChange, label, min = 1, max = 4, hint, disabled }: {
  value: RoleRank;
  onChange: (rank: RoleRank) => void;
  label: string;
  min?: number;
  max?: number;
  hint?: string;
  disabled?: boolean;
}) {
  const options = RANKS.filter(r => r >= min && r <= max);
  const shown = Math.min(Math.max(value, options[0] ?? 1), options[options.length - 1] ?? 4) as RoleRank;
  return (
    <label className="field">
      <span>{label}</span>
      <select value={shown} onChange={e => onChange(Number(e.target.value) as RoleRank)} disabled={disabled}>
        {options.map(r => <option key={r} value={r}>{RANK_AUDIENCE[r]}</option>)}
      </select>
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

function IconAndColor({ icon, setIcon, color, setColor }: { icon: string; setIcon: (v: string) => void; color: string; setColor: (v: string) => void }) {
  return (
    <>
      <div className="field"><span>Icon</span>
        <div className="swatch-row" role="radiogroup" aria-label="Community icon">
          {ICONS.map(i => <button key={i} type="button" role="radio" aria-checked={icon === i} className={cx('swatch icon-swatch', icon === i && 'active')} onClick={() => setIcon(i)}>{i}</button>)}
        </div>
      </div>
      <div className="field"><span>Colour</span>
        <div className="swatch-row" role="radiogroup" aria-label="Community colour">
          {COLORS.map(c => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} className={cx('swatch color-swatch', `tone-${c}`, color === c && 'active')} onClick={() => setColor(c)} />)}
        </div>
      </div>
    </>
  );
}

export function BannerPicker({ value, onChange, tone }: { value: BannerStyle; onChange: (v: BannerStyle) => void; tone: string }) {
  return (
    <div className="field"><span>Banner</span>
      <div className="banner-picker" role="radiogroup" aria-label="Banner style">
        {BANNERS.map(b => (
          <button key={b.value} type="button" role="radio" aria-checked={value === b.value} className={cx('banner-choice', value === b.value && 'active')} onClick={() => onChange(b.value)}>
            <BannerArt style={b.value} tone={tone} className="banner-mini" />
            <small>{b.label}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export { IconAndColor };

// ─── Create a community ──────────────────────────────────────────────────────

export function CreateCommunityModal({ onClose }: { onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [welcome, setWelcome] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [privacy, setPrivacy] = useState<CommunityPrivacy>('public');
  const [icon, setIcon] = useState(ICONS[0]);
  const [color, setColor] = useState(COLORS[0]);
  const [banner, setBanner] = useState<BannerStyle>('aurora');
  const [template, setTemplate] = useState<TemplateId>('starter');
  const [error, setError] = useState('');

  const create = (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    if (title.trim().length < 3) { setError('Community name must be at least 3 characters.'); return; }
    if (description.trim().length < 10) { setError('Add a short description (at least 10 characters).'); return; }
    try {
      const id = actions.createCommunity({
        title, description, welcomeMessage: welcome, category, privacy, iconSymbol: icon, colorScheme: color, bannerStyle: banner, template,
      });
      onClose();
      navigate(spacePath(id));
      toast(`${title.trim()} is ready. You're the owner.`);
    } catch (err) {
      setError(errorMessage(err, 'Could not create the community.'));
    }
  };

  const chosen = TEMPLATES.find(t => t.id === template) ?? TEMPLATES[0];

  return (
    <Modal open onClose={onClose} title="Create a community" subtitle="You’ll be the owner. You can change everything later." size="lg" variant="sheet"
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="create-community" className="btn btn-primary">Create community</button>
      </>}>
      <form id="create-community" className="create-grid" onSubmit={create} noValidate>
        <div className="stack">
          <BannerArt style={banner} tone={color} className="create-banner">
            <CommunityIcon community={{ iconSymbol: icon, colorScheme: color }} size="lg" />
            <span><b>{title.trim() || 'Your community'}</b><small>{category} · {privacy === 'private' ? 'Private' : 'Public'}</small></span>
          </BannerArt>
          <label className="field"><span>Name</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={48} placeholder="e.g. Midnight Creators" data-autofocus /></label>
          <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={280} rows={2} placeholder="What is this community about?" /></label>
          <label className="field"><span>Welcome message <small>(shown on the community home)</small></span><textarea value={welcome} onChange={e => setWelcome(e.target.value)} maxLength={500} rows={2} placeholder="Welcome! Start in #introductions." /></label>
          <div className="field-row">
            <label className="field"><span>Category</span><select value={category} onChange={e => setCategory(e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
            <div className="field"><span>Privacy</span>
              <Segmented<CommunityPrivacy> label="Privacy" value={privacy} onChange={setPrivacy} options={[
                { value: 'public', label: 'Public', icon: <Globe size={14} aria-hidden="true" /> },
                { value: 'private', label: 'Private', icon: <Lock size={14} aria-hidden="true" /> },
              ]} />
            </div>
          </div>
          <small className="muted">{privacy === 'public' ? 'Anyone can find and join. Channels are for members.' : 'People can find it, but need an invite or approval to join.'}</small>
        </div>
        <div className="stack">
          <IconAndColor icon={icon} setIcon={setIcon} color={color} setColor={setColor} />
          <BannerPicker value={banner} onChange={setBanner} tone={color} />
          <div className="field"><span>Starting layout</span>
            <div className="template-row" role="radiogroup" aria-label="Starting layout">
              {TEMPLATES.map(t => (
                <button key={t.id} type="button" role="radio" aria-checked={template === t.id} className={cx('template-choice', template === t.id && 'active')} onClick={() => setTemplate(t.id)}>
                  <b>{t.label}</b><small>{t.hint}</small>
                </button>
              ))}
            </div>
            <ul className="template-preview" aria-label={`${chosen.label} layout`}>
              {chosen.categories.map(cat => (
                <li key={cat.name}>
                  <b>{cat.name} {cat.viewRank && cat.viewRank > 1 && <Lock size={11} aria-label="Staff only" />}</b>
                  <span>{cat.channels.map(ch => `#${ch.name}`).join('  ')}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {error && <p className="form-error create-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

// ─── Invite friends ──────────────────────────────────────────────────────────

export function InviteModal({ community, onClose }: { community: CommunityView; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const friends = state.friendIds.map(id => state.users[id]).filter(Boolean);
  const unavailable = [...community.members.map(m => m.uid), ...community.pendingInvites];
  const send = () => {
    try {
      actions.inviteToCommunity(community.id, selected);
      toast(`Invited ${selected.length} ${selected.length === 1 ? 'friend' : 'friends'} to ${community.title}.`);
      onClose();
    } catch (err) {
      toast(errorMessage(err, 'Could not send invites.'), 'error');
    }
  };
  return (
    <Modal open onClose={onClose} title={`Invite to ${community.title}`} subtitle={community.privacy === 'private' ? 'Invited friends can join without approval.' : undefined} size="sm" variant="sheet"
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={send} disabled={!selected.length}><Mail size={15} aria-hidden="true" /> Send {selected.length || ''} invite{selected.length === 1 ? '' : 's'}</button>
      </>}>
      <PeoplePicker multiple label="Friends to invite" people={friends} selected={selected} onChange={setSelected} disabledIds={unavailable} disabledHint="Already a member or invited" emptyText="Add friends to invite them." maxHeight={320} />
    </Modal>
  );
}

// ─── Categories ──────────────────────────────────────────────────────────────

export function CategoryEditor({ community, category, onClose }: { community: CommunityView; category?: CommunityCategory; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const myRank = rankOf(community, state.me.uid);
  const [name, setName] = useState(category?.name ?? '');
  const [viewRank, setViewRank] = useState<RoleRank>(category?.viewRank ?? 1);
  const [error, setError] = useState('');

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    try {
      if (category) {
        actions.updateCategory(community.id, category.id, { name, viewRank });
        toast(`${name.trim()} saved.`);
      } else {
        actions.createCategory(community.id, { name, viewRank });
        toast(`Category ${name.trim()} created.`);
      }
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the category.'));
    }
  };

  const remove = async () => {
    if (!category) return;
    const ok = await confirm({
      title: `Delete ${category.name}?`,
      body: 'Its channels move to the top of the channel list and keep who can see them. No messages are deleted.',
      confirmLabel: 'Delete category',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      actions.deleteCategory(community.id, category.id);
      toast(`${category.name} deleted.`);
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the category.'));
    }
  };

  return (
    <Modal open onClose={onClose} title={category ? 'Edit category' : 'New category'} size="sm" variant="sheet"
      footer={<>
        {category && <button type="button" className="btn btn-ghost danger-text push-left" onClick={remove}><Trash2 size={15} aria-hidden="true" /> Delete</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="category-form" className="btn btn-primary" disabled={!name.trim()}>{category ? 'Save' : 'Create category'}</button>
      </>}>
      <form id="category-form" className="stack" onSubmit={save}>
        <label className="field"><span>Name</span><input value={name} onChange={e => setName(e.target.value)} maxLength={32} placeholder="e.g. Entertainment" data-autofocus /></label>
        <RankSelect label="Who can see it" value={viewRank} onChange={setViewRank} max={myRank}
          hint={viewRank > 1 ? 'Private category: its channels are hidden from everyone below this role, and the server enforces it.' : 'Every member can see this category. Channels inside can still be made private.'} />
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

// ─── Channels ────────────────────────────────────────────────────────────────

export function ChannelEditor({ community, channel, defaultCategoryId = '', onClose }: {
  community: CommunityView;
  channel?: CommunityChannel;
  defaultCategoryId?: string;
  onClose: () => void;
}) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const myRank = rankOf(community, state.me.uid);
  const categories = useMemo(() => sortCategories(visibleStructure(state, community).categories), [state, community]);
  const [name, setName] = useState(channel?.name ?? '');
  const [kind, setKind] = useState<ChannelKind>(channel?.kind ?? 'text');
  const [topic, setTopic] = useState(channel?.description ?? '');
  const [categoryId, setCategoryId] = useState(channel?.categoryId ?? defaultCategoryId);
  const [ownViewRank, setOwnViewRank] = useState<RoleRank>(channel?.ownViewRank ?? 1);
  const [sendRank, setSendRank] = useState<RoleRank>(channel?.sendRank ?? 1);
  const [error, setError] = useState('');
  const category = categories.find(c => c.id === categoryId);
  const viewRank = effectiveViewRank(ownViewRank, category);
  const slug = slugifyChannel(name);

  const pickKind = (next: ChannelKind) => {
    setKind(next);
    // Announcements default to staff-only posting for new channels.
    if (!channel && next === 'announcements' && sendRank === 1) setSendRank(Math.min(3, Math.max(myRank, 1)) as RoleRank);
  };

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    const input = { name, kind, description: topic, categoryId, ownViewRank, sendRank: Math.max(sendRank, viewRank) as RoleRank };
    try {
      if (channel) {
        actions.updateChannel(community.id, channel.id, input);
        toast(`#${slug} saved.`);
        onClose();
      } else {
        const id = actions.createChannel(community.id, input);
        toast(`#${slug} created.`);
        onClose();
        navigate(spacePath(community.id, 'channel', id));
      }
    } catch (err) {
      setError(errorMessage(err, 'Could not save the channel.'));
    }
  };

  const remove = async () => {
    if (!channel) return;
    const ok = await confirm({
      title: `Delete #${channel.name}?`,
      body: 'The channel and its whole conversation history are removed for everyone. This can’t be undone.',
      confirmLabel: 'Delete channel',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      actions.deleteChannel(community.id, channel.id);
      toast(`#${channel.name} deleted.`);
      onClose();
      navigate(spacePath(community.id, 'channels'), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the channel.'));
    }
  };

  return (
    <Modal open onClose={onClose} title={channel ? `Edit #${channel.name}` : 'New channel'} size="md" variant="sheet"
      footer={<>
        {channel && <button type="button" className="btn btn-ghost danger-text push-left" onClick={remove}><Trash2 size={15} aria-hidden="true" /> Delete</button>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="channel-form" className="btn btn-primary" disabled={slug.length < 2}>{channel ? 'Save' : 'Create channel'}</button>
      </>}>
      <form id="channel-form" className="stack" onSubmit={save}>
        <label className="field">
          <span>Name</span>
          <span className="prefix-input"><b aria-hidden="true">#</b><input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="general-chat" data-autofocus autoCapitalize="none" /></span>
          {name && slug !== name && <small className="muted">Will be saved as #{slug || '…'}</small>}
        </label>
        <div className="field"><span>Type</span>
          <div className="kind-row" role="radiogroup" aria-label="Channel type">
            {CHANNEL_KINDS.map(k => (
              <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} className={cx('kind-choice', kind === k.value && 'active')} onClick={() => pickKind(k.value)}>
                <ChannelIcon kind={k.value} /> <span><b>{k.label}</b><small>{k.hint}</small></span>
              </button>
            ))}
          </div>
        </div>
        <label className="field"><span>Topic</span><input value={topic} onChange={e => setTopic(e.target.value)} maxLength={120} placeholder="What is this channel for?" /></label>
        <label className="field"><span>Category</span>
          <select value={categoryId} onChange={e => setCategoryId(e.target.value)}>
            <option value="">No category (top of the list)</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}{c.viewRank > 1 ? ` (${RANK_AUDIENCE[c.viewRank].toLowerCase()})` : ''}</option>)}
          </select>
        </label>
        <div className="field-row">
          <RankSelect label="Who can see it" value={ownViewRank} onChange={setOwnViewRank} max={myRank} min={1}
            hint={category && category.viewRank > ownViewRank ? `The ${category.name} category already limits it to ${RANK_AUDIENCE[category.viewRank].toLowerCase()}.` : undefined} />
          <RankSelect label="Who can post" value={Math.max(sendRank, viewRank) as RoleRank} onChange={setSendRank} min={viewRank} />
        </div>
        {roleOf(community, state.me.uid) && viewRank > 1 && <p className="notice">Private channel: only {RANK_AUDIENCE[viewRank].toLowerCase()} can find it, read it or see its name. The server enforces this.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

// ─── Events ──────────────────────────────────────────────────────────────────

function toDateInput(ts: number) {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toTimeInput(ts: number) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function combine(date: string, time: string): number {
  if (!date || !time) return NaN;
  return new Date(`${date}T${time}`).getTime();
}

export function EventEditor({ community, onClose }: { community: CommunityView; onClose: () => void }) {
  const { actions } = useStore();
  const toast = useToast();
  const start = new Date(Date.now() + DAY);
  start.setHours(19, 0, 0, 0);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(toDateInput(start.getTime()));
  const [from, setFrom] = useState(toTimeInput(start.getTime()));
  const [to, setTo] = useState(toTimeInput(start.getTime() + 2 * HOUR));
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    const startsAt = combine(date, from);
    let endsAt = to ? combine(date, to) : undefined;
    if (endsAt !== undefined && Number.isFinite(endsAt) && endsAt <= startsAt) endsAt += DAY; // ends after midnight
    try {
      actions.createEvent(community.id, { title, description, startsAt, endsAt: endsAt && Number.isFinite(endsAt) ? endsAt : undefined, location });
      toast(`${title.trim()} scheduled.`);
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Could not create the event.'));
    }
  };

  return (
    <Modal open onClose={onClose} title="New event" subtitle={community.title} size="sm" variant="sheet"
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="event-form" className="btn btn-primary" disabled={title.trim().length < 2}>Create event</button>
      </>}>
      <form id="event-form" className="stack" onSubmit={save}>
        <label className="field"><span>Title</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={80} placeholder="e.g. Friday beat battle" data-autofocus /></label>
        <div className="field-row three">
          <label className="field"><span>Date</span><input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
          <label className="field"><span>Starts</span><input type="time" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="field"><span>Ends <small>(optional)</small></span><input type="time" value={to} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <label className="field"><span>Where <small>(optional)</small></span><input value={location} onChange={e => setLocation(e.target.value)} maxLength={80} placeholder="#live-streams, a Twitch link or a place" /></label>
        <label className="field"><span>Details <small>(optional)</small></span><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={500} rows={3} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
