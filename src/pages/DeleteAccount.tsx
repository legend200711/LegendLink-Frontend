import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import { Panel, Spinner } from '../components/ui';
import { useToast } from '../components/feedback';
import { useStore } from '../state/store';
import { errorMessage } from '../lib/util';

/** Settings → Account: permanently delete the signed-in account. */
export function DeleteAccount() {
  const { state, mode } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const show = () => {
    if (mode === 'demo') { toast('There’s no account to delete in the demo.', 'info'); return; }
    setPassword(''); setError(''); setOpen(true);
  };
  const remove = async (e: FormEvent) => {
    e.preventDefault();
    if (!navigator.onLine) { setError('You’re offline. Connect to the internet and try again.'); return; }
    setBusy(true);
    setError('');
    try {
      await (await import('../services/accountService')).deleteAccount(password);
      toast('Your account was deleted.');
      window.location.hash = '#/messages';
    } catch (err) {
      setError(errorMessage(err, 'Your account couldn’t be fully deleted. Check your connection and try again.'));
      setBusy(false);
    }
  };

  return (
    <Panel title="Delete account" subtitle="Permanently remove your account from Legends Hangout." className="danger-panel">
      <button type="button" className="btn btn-danger" onClick={show}><Trash2 size={16} aria-hidden="true" /> Delete my account</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete your account?" subtitle={`@${state.me.username}`} size="sm" dismissible={!busy} hideClose={busy}>
        <form className="stack" onSubmit={remove}>
          <p><b>This can’t be undone.</b></p>
          <ul className="plain-list">
            <li>Your profile, username, contacts and settings are deleted.</li>
            <li>You leave all your groups.</li>
            <li>Messages you already sent stay in other people’s chats, under “Deleted account”.</li>
          </ul>
          {/* Lets password managers fill in the right account. */}
          <input type="text" autoComplete="username" value={state.me.username} readOnly hidden />
          <label className="field"><span>Your password</span><input data-autofocus type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required disabled={busy} /></label>
          {error && <p className="danger-text" role="alert">{error}</p>}
          <div className="delete-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-danger" disabled={busy || !password}>{busy && <Spinner size={14} label="Deleting" />} Delete forever</button>
          </div>
        </form>
      </Modal>
    </Panel>
  );
}
