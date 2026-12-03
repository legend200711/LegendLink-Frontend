import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from '../lib/util';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), audio[controls], video[controls], [tabindex]:not([tabindex="-1"])';

/** Open modals, topmost last. Escape always closes the topmost one, wherever focus is. */
const stack: symbol[] = [];

export function isModalOpen(): boolean {
  return stack.length > 0;
}

/**
 * Accessible modal dialog: focus moves in on open, Tab is trapped, Escape
 * closes, and focus returns to the opener on close. Renders as a bottom sheet
 * on phones when `variant="sheet"`.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  variant = 'dialog',
  initialFocus,
  className,
  hideClose,
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'dialog' | 'sheet' | 'fullscreen';
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
  hideClose?: boolean;
  /** When false, Escape and backdrop clicks are ignored (e.g. during an upload). */
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;

  useEffect(() => {
    if (!open) return;
    const id = Symbol('modal');
    const previous = document.activeElement as HTMLElement | null;
    stack.push(id);
    document.body.classList.add('modal-open');
    const frame = requestAnimationFrame(() => {
      const target = initialFocus?.current ?? ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? ref.current?.querySelector<HTMLElement>(FOCUSABLE) ?? ref.current;
      target?.focus();
    });
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || stack[stack.length - 1] !== id) return;
      e.preventDefault();
      if (dismissibleRef.current) onCloseRef.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onEscape);
      const index = stack.indexOf(id);
      if (index >= 0) stack.splice(index, 1);
      if (stack.length === 0) document.body.classList.remove('modal-open');
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [open, initialFocus]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !ref.current) return;
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return createPortal(
    <div className={cx('modal-root', `modal-${variant}`)} onKeyDown={onKeyDown}>
      <div className="modal-backdrop" onClick={() => dismissible && onClose()} aria-hidden="true" />
      <div
        ref={ref}
        className={cx('modal', `modal-size-${size}`, className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {!hideClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={!dismissible}>
              <X size={20} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
