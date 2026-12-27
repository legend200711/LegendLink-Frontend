import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '../../components/Modal';
import { cx } from '../../lib/util';

/** Where a menu opens: next to a button, or at a point (right-click). */
export type Anchor = { x: number; y: number; bottom?: number };

export const anchorOf = (el: Element): Anchor => {
  const r = el.getBoundingClientRect();
  return { x: r.right, y: r.top, bottom: r.bottom };
};

/** After a long press opens a menu, lifting the finger must not count as a tap on whatever is now under it. */
export function ignoreNextClick(): void {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); done(); };
  const lifted = () => window.setTimeout(done, 80); // the click, if any, follows right after
  const done = () => {
    window.removeEventListener('click', stop, true);
    window.removeEventListener('pointerup', lifted, true);
    window.removeEventListener('pointercancel', lifted, true);
  };
  window.addEventListener('click', stop, true);
  window.addEventListener('pointerup', lifted, true);
  window.addEventListener('pointercancel', lifted, true);
}

const isPhone = () => window.matchMedia('(max-width: 719px)').matches;

/** A menu that is a bottom sheet on phones and a popover, kept inside the window, everywhere else. */
export function ActionMenu({ title, anchor, onClose, children, width = 236 }: { title: string; anchor: Anchor; onClose: () => void; children: ReactNode; width?: number }) {
  const [phone] = useState(isPhone);
  if (phone) {
    return <Modal open onClose={onClose} title={title} size="sm" variant="sheet" className="action-sheet"><div className="action-menu-items">{children}</div></Modal>;
  }
  return <Popover title={title} anchor={anchor} onClose={onClose} width={width}>{children}</Popover>;
}

function Popover({ title, anchor, onClose, children, width }: { title: string; anchor: Anchor; onClose: () => void; children: ReactNode; width: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Content can change height (submenus), so the position follows it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const h = el.offsetHeight;
      const below = anchor.bottom ?? anchor.y;
      const top = below + 6 + h <= window.innerHeight - 8 ? below + 6 : Math.max(8, Math.min(anchor.y - h - 6, window.innerHeight - h - 8));
      const left = Math.max(8, Math.min(anchor.bottom === undefined ? anchor.x : anchor.x - width, window.innerWidth - width - 8));
      setPos({ left, top });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [anchor, width]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    const outside = (e: Event) => { if (!ref.current?.contains(e.target as Node)) closeRef.current(); };
    const close = () => closeRef.current();
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', close);
    window.addEventListener('hashchange', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('hashchange', close);
      if (previous && document.contains(previous) && (document.activeElement === document.body || !document.activeElement)) previous.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if (e.key === 'Tab') { onClose(); return; }
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    items[(items.indexOf(document.activeElement as HTMLButtonElement) + step + items.length) % items.length]?.focus();
  };

  return createPortal(
    <div ref={ref} className={cx('action-menu')} role="menu" aria-label={title} onKeyDown={onKeyDown} style={{ width, ...(pos ?? { left: 0, top: 0, visibility: 'hidden' }) }}>
      <div className="action-menu-items">{children}</div>
    </div>,
    document.body,
  );
}

export function MenuItem({ icon, children, onClick, danger, hint }: { icon: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean; hint?: string }) {
  return (
    <button type="button" role="menuitem" className={cx('action-item', danger && 'danger-text')} onClick={onClick}>
      <span aria-hidden="true">{icon}</span><span>{children}{hint && <small>{hint}</small>}</span>
    </button>
  );
}
