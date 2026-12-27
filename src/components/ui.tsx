import { SOCIAL_ENABLED } from '../lib/features';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { LoaderCircle, Users } from 'lucide-react';
import type { AppUser, ChatConversation, UserStatus } from '../models';
import { cx, initials, timeAgoLong } from '../lib/util';
import { useAvatarFrame } from '../lib/avatarFrame';

// ─── Avatars ──────────────────────────────────────────────────────────────────

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export function Avatar({ user, size = 'md', showStatus = false, className, framed = false }: {
  user?: (Pick<AppUser, 'displayName' | 'color' | 'avatarUrl' | 'status'> & { uid?: string }) | null;
  size?: AvatarSize;
  showStatus?: boolean;
  className?: string;
  /** Show the member's equipped profile frame around the photo (needs user.uid). */
  framed?: boolean;
}) {
  const frame = useAvatarFrame();
  if (!user) return <span className={cx('avatar', `avatar-${size}`, className)} aria-hidden="true">?</span>;
  const el = (
    <span className={cx('avatar', `avatar-${size}`, `tone-${user.color}`, className)} aria-hidden="true">
      {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initials(user.displayName)}
      {showStatus && <i className={cx('status-dot', `status-${user.status}`)} />}
    </span>
  );
  return SOCIAL_ENABLED && framed && frame && user.uid ? <>{frame({ uid: user.uid, size, children: el })}</> : el;
}

export function GroupAvatar({ conversation, members, size = 'md' }: { conversation: ChatConversation; members: AppUser[]; size?: AvatarSize }) {
  const [a, b] = members;
  if (conversation.avatarUrl) {
    return <span className={cx('avatar', `avatar-${size}`, `tone-${conversation.color}`)} aria-hidden="true"><img src={conversation.avatarUrl} alt="" /></span>;
  }
  if (!a) {
    return <span className={cx('avatar', `avatar-${size}`, `tone-${conversation.color}`)} aria-hidden="true"><Users size={16} /></span>;
  }
  return (
    <span className={cx('group-avatar', `avatar-${size}`)} aria-hidden="true">
      <Avatar user={a} size="xs" />
      {b ? <Avatar user={b} size="xs" /> : <span className={cx('avatar', 'avatar-xs', `tone-${conversation.color}`)}><Users size={10} /></span>}
    </span>
  );
}

export function statusLabel(status: UserStatus, lastSeenAt?: number): string {
  switch (status) {
    case 'online': return 'Online';
    case 'away': return 'Away';
    case 'busy': return 'Do not disturb';
    default: return lastSeenAt ? `Last seen ${timeAgoLong(lastSeenAt)}` : 'Offline';
  }
}

// ─── Labels & badges ──────────────────────────────────────────────────────────

export function Pill({ children, tone, className, title }: { children: ReactNode; tone?: 'blue' | 'green' | 'purple' | 'orange' | 'red' | 'muted' | 'demo'; className?: string; title?: string }) {
  return <span className={cx('pill', tone && `pill-${tone}`, className)} title={title}>{children}</span>;
}

/** Marks content that is simulated locally rather than served by the backend. */
export function DemoBadge({ label = 'Demo data', hint = 'Simulated locally in this browser. Not connected to a backend yet.' }: { label?: string; hint?: string }) {
  return <Pill tone="demo" title={hint}><span className="pill-dot" aria-hidden="true" />{label}<span className="sr-only"> — {hint}</span></Pill>;
}

export function CountBadge({ count, label }: { count: number; label?: string }) {
  if (count <= 0) return null;
  return <span className="count-badge" aria-label={label ?? `${count} unread`}>{count > 99 ? '99+' : count}</span>;
}

export function Spinner({ size = 18, label = 'Loading' }: { size?: number; label?: string }) {
  return <span className="spinner" role="status"><LoaderCircle size={size} className="spin" aria-hidden="true" /><span className="sr-only">{label}</span></span>;
}

// ─── Layout ───────────────────────────────────────────────────────────────────

export function PageHeader({ eyebrow, title, subtitle, actions, badge }: { eyebrow?: string; title: string; subtitle?: string; actions?: ReactNode; badge?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        {eyebrow && <div className="eyebrow"><span aria-hidden="true" />{eyebrow}</div>}
        <h1>{title} {badge}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

export function Panel({ title, subtitle, action, children, className, id }: { title?: ReactNode; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={cx('panel', className)} aria-labelledby={title && id ? `${id}-title` : undefined}>
      {(title || action) && (
        <div className="panel-head">
          <div>
            {title && <h2 id={id ? `${id}-title` : undefined}>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ icon, title, body, action, compact }: { icon: ReactNode; title: string; body?: string; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx('empty-state', compact && 'compact')}>
      <span className="empty-icon" aria-hidden="true">{icon}</span>
      <b>{title}</b>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

// ─── Controls ─────────────────────────────────────────────────────────────────

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="toggle-row" onClick={() => onChange(!checked)} disabled={disabled}>
      <span className="toggle-text"><b>{label}</b>{description && <small>{description}</small>}</span>
      <span className={cx('toggle', checked && 'on')} aria-hidden="true"><i /></span>
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label, size }: {
  value: T;
  options: { value: T; label: ReactNode; icon?: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  size?: 'sm';
}) {
  return (
    <div className={cx('segmented', size === 'sm' && 'segmented-sm')} role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} className={cx(value === o.value && 'active')} onClick={() => onChange(o.value)}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

/** Accessible tabs with arrow-key navigation (WAI-ARIA tabs pattern). */
export function Tabs<T extends string>({ value, tabs, onChange, label, idBase }: {
  value: T;
  tabs: { value: T; label: ReactNode; count?: number }[];
  onChange: (v: T) => void;
  label: string;
  idBase: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, index: number) => {
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    if (next >= 0) {
      e.preventDefault();
      onChange(tabs[next].value);
      refs.current[next]?.focus();
    }
  };
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.value}
          ref={el => { refs.current[i] = el; }}
          role="tab"
          type="button"
          id={`${idBase}-tab-${t.value}`}
          aria-selected={value === t.value}
          aria-controls={`${idBase}-panel`}
          tabIndex={value === t.value ? 0 : -1}
          className={cx('tab', value === t.value && 'active')}
          onClick={() => onChange(t.value)}
          onKeyDown={e => onKey(e, i)}
        >
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ idBase, value, children, className }: { idBase: string; value: string; children: ReactNode; className?: string }) {
  return <div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-tab-${value}`} className={className}>{children}</div>;
}

export function ProgressBar({ value, label, tone }: { value: number; label: string; tone?: 'green' | 'orange' | 'red' }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cx('progress', tone && `progress-${tone}`)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function SearchField({ value, onChange, placeholder, label, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; autoFocus?: boolean }) {
  return (
    <label className="search-field">
      <span className="sr-only">{label}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} />
    </label>
  );
}
