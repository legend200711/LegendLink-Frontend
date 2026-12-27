import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { AppUser } from '../models';
import { Avatar, SearchField, statusLabel } from './ui';
import { cx } from '../lib/util';

export function PeoplePicker({
  people,
  selected,
  onChange,
  multiple = false,
  label,
  emptyText = 'No people to show.',
  disabledIds = [],
  disabledHint = 'Already added',
  maxHeight,
  hideSearch,
}: {
  people: AppUser[];
  selected: string[];
  onChange: (ids: string[]) => void;
  multiple?: boolean;
  label: string;
  emptyText?: string;
  disabledIds?: string[];
  disabledHint?: string;
  maxHeight?: number;
  /** The caller has its own search field. */
  hideSearch?: boolean;
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    return people.filter(p => !q || p.displayName.toLowerCase().includes(q) || p.username.toLowerCase().includes(q));
  }, [people, query]);

  const toggle = (id: string) => {
    if (multiple) onChange(selected.includes(id) ? selected.filter(s => s !== id) : [...selected, id]);
    else onChange(selected[0] === id ? [] : [id]);
  };

  return (
    <div className="people-picker">
      {!hideSearch && people.length > 5 && <SearchField value={query} onChange={setQuery} placeholder="Search people" label={`Search ${label}`} />}
      <div className="people-list" role={multiple ? 'group' : 'radiogroup'} aria-label={label} style={maxHeight ? { maxHeight } : undefined}>
        {filtered.map(p => {
          const isSelected = selected.includes(p.uid);
          const isDisabled = disabledIds.includes(p.uid);
          return (
            <button
              key={p.uid}
              type="button"
              role={multiple ? 'checkbox' : 'radio'}
              aria-checked={isSelected || isDisabled}
              disabled={isDisabled}
              className={cx('person-option', isSelected && 'selected')}
              onClick={() => toggle(p.uid)}
            >
              <Avatar user={p} size="sm" showStatus />
              <span className="person-option-text">
                <b>{p.displayName}</b>
                <small>{isDisabled ? disabledHint : `@${p.username} · ${statusLabel(p.status, p.lastSeenAt)}`}</small>
              </span>
              <span className={cx('check', multiple ? 'check-box' : 'check-radio', (isSelected || isDisabled) && 'on')} aria-hidden="true">
                {(isSelected || isDisabled) && <Check size={13} />}
              </span>
            </button>
          );
        })}
        {filtered.length === 0 && <p className="muted small pad">{query ? `No one matches “${query}”.` : emptyText}</p>}
      </div>
    </div>
  );
}
