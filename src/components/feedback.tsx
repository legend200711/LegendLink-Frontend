import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { Modal } from './Modal';
import { cx, uid } from '../lib/util';

// ─── Toasts ───────────────────────────────────────────────────────────────────

type ToastTone = 'success' | 'error' | 'info';
interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  action?: { label: string; onClick: () => void };
}

type ToastFn = (message: string, tone?: ToastTone, action?: ToastItem['action']) => void;
const ToastContext = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: string) => setItems(list => list.filter(t => t.id !== id)), []);
  const toast = useCallback<ToastFn>((message, tone = 'success', action) => {
    const id = uid('toast');
    setItems(list => [...list.slice(-2), { id, message, tone, action }]);
    window.setTimeout(() => dismiss(id), tone === 'error' ? 6500 : action ? 5000 : 3400);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-region" aria-live="polite" aria-relevant="additions">
        {items.map(t => (
          <div key={t.id} className={cx('toast', `toast-${t.tone}`)} role={t.tone === 'error' ? 'alert' : 'status'}>
            {t.tone === 'success' ? <CircleCheck size={17} aria-hidden="true" /> : t.tone === 'error' ? <CircleAlert size={17} aria-hidden="true" /> : <Info size={17} aria-hidden="true" />}
            <span>{t.message}</span>
            {t.action && <button type="button" className="toast-action" onClick={() => { t.action?.onClick(); dismiss(t.id); }}>{t.action.label}</button>}
            <button type="button" className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss notification"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ─── Confirmation dialogs ─────────────────────────────────────────────────────

interface ConfirmOptions {
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
}
type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<ConfirmFn>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback<ConfirmFn>(opts => new Promise<boolean>(resolve => {
    resolver.current?.(false);
    resolver.current = resolve;
    setOptions(opts);
  }), []);

  const close = (result: boolean) => {
    resolver.current?.(result);
    resolver.current = null;
    setOptions(null);
  };

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Modal
        open={Boolean(options)}
        onClose={() => close(false)}
        title={options?.title ?? ''}
        size="sm"
        initialFocus={cancelRef}
        footer={(
          <>
            <button ref={cancelRef} type="button" className="btn btn-ghost" onClick={() => close(false)}>{options?.cancelLabel ?? 'Cancel'}</button>
            <button type="button" className={cx('btn', options?.tone === 'danger' ? 'btn-danger' : 'btn-primary')} onClick={() => close(true)}>
              {options?.confirmLabel ?? 'Confirm'}
            </button>
          </>
        )}
      >
        <div className="confirm-body">{options?.body}</div>
      </Modal>
    </ConfirmContext.Provider>
  );
}
