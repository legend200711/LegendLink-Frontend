import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Camera, CircleAlert, CircleCheck, Crown, Eye, EyeOff, Flame, MessageCircle, Sparkles } from 'lucide-react';
import type { BackendAdapter, UserProfile } from '../types';
import type { AppMode } from '../models';
import { Spinner } from '../components/ui';
import { errorMessage } from '../lib/util';

type View = 'login' | 'register' | 'reset';

export function AuthScreen({ adapter, mode, onAuthenticated }: { adapter: BackendAdapter; mode: AppMode; onAuthenticated: (user: UserProfile) => void }) {
  const [view, setView] = useState<View>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [usernameState, setUsernameState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');

  const switchView = (next: View) => { setView(next); setError(''); setInfo(''); };

  useEffect(() => {
    if (view !== 'register') return;
    const clean = username.trim().replace(/^@/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (clean.length < 3) { setUsernameState('idle'); return; }
    setUsernameState('checking');
    let cancelled = false;
    const t = setTimeout(() => {
      adapter.isUsernameAvailable(clean)
        .then(ok => { if (!cancelled) setUsernameState(ok ? 'available' : 'taken'); })
        .catch(() => { if (!cancelled) setUsernameState('idle'); });
    }, 450);
    return () => { cancelled = true; clearTimeout(t); };
  }, [username, view, adapter]);

  async function run(fn: () => Promise<void>) {
    setError('');
    setInfo('');
    setLoading(true);
    try { await fn(); } catch (err) { setError(errorMessage(err, 'Something went wrong. Try again.')); } finally { setLoading(false); }
  }

  const login = (e: FormEvent) => { e.preventDefault(); run(async () => onAuthenticated(await adapter.signIn(email, password))); };
  const register = (e: FormEvent) => { e.preventDefault(); run(async () => onAuthenticated(await adapter.register(email, password, username, displayName))); };
  const reset = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await adapter.resetPassword(email);
      setInfo(mode === 'demo' ? 'Demo mode: no email is sent, but in the live app a reset link goes to this address.' : 'Password reset email sent. Check your inbox.');
    });
  };
  const enterDemo = () => run(async () => onAuthenticated(await adapter.signIn('demo@legendshangout.app', 'demo-legend')));

  const pwField = (placeholder: string, autoComplete: string) => (
    <label className="field">
      <span>Password</span>
      <span className="pw-wrap">
        <input type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={placeholder} required minLength={6} autoComplete={autoComplete} />
        <button type="button" className="pw-toggle" onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw}>
          {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </label>
  );

  return (
    <div className="auth-screen">
      <section className="auth-hero" aria-hidden="true">
        <div className="auth-hero-inner">
          <span className="brand-mark brand-mark-lg"><span>LH</span><i /></span>
          <h2>Where Legends<br /><span>Connect.</span></h2>
          <p>Your people. Your moments. Your community. All in one place.</p>
          <ul>
            <li><MessageCircle size={16} /> Private and group messaging</li>
            <li><Camera size={16} /> Nexus Moments that last 24 hours</li>
            <li><Flame size={16} /> Legend Flames with your closest friends</li>
            <li><Crown size={16} /> Becoming Legends communities{mode === 'live' && ' (coming soon)'}</li>
          </ul>
          <small>WHERE LEGENDS CONNECT.</small>
        </div>
      </section>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-brand">
            <span className="brand-mark" aria-hidden="true"><span>LH</span><i /></span>
            <div><strong>LEGENDS <span>HANGOUT</span></strong><small>WHERE LEGENDS CONNECT.</small></div>
          </div>

          {mode === 'demo' && (
            <div className="demo-callout">
              <Sparkles size={16} aria-hidden="true" />
              <div>
                <b>Demo mode — no backend connected</b>
                <p>Any email and a 6+ character password create a local demo session. Nothing leaves this browser.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={enterDemo} disabled={loading}>
                  Enter the demo <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {view === 'login' && (
            <>
              <h1 className="auth-title">Welcome back.</h1>
              <p className="auth-sub">Sign in to your legendary space.</p>
              <form onSubmit={login} className="auth-form" noValidate={false}>
                <label className="field"><span>Email</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@email.com" required autoComplete="email" /></label>
                {pwField('••••••••', 'current-password')}
                {error && <p className="form-error" role="alert"><CircleAlert size={15} aria-hidden="true" /> {error}</p>}
                <button className="btn btn-primary btn-block" type="submit" disabled={loading}>{loading && <Spinner size={16} label="Signing in" />} Sign in</button>
              </form>
              <div className="auth-links">
                <button type="button" className="link-btn" onClick={() => switchView('reset')}>Forgot password?</button>
                <button type="button" className="link-btn" onClick={() => switchView('register')}>Create account →</button>
              </div>
            </>
          )}

          {view === 'register' && (
            <>
              <h1 className="auth-title">Join Legends Hangout.</h1>
              <p className="auth-sub">Create your legendary identity.</p>
              <form onSubmit={register} className="auth-form">
                <label className="field"><span>Display name</span><input value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Your name" required autoComplete="name" /></label>
                <label className="field">
                  <span>Username</span>
                  <input value={username} onChange={e => setUsername(e.target.value)} placeholder="@handle" required minLength={3} autoComplete="username" aria-describedby="username-hint" />
                  <small id="username-hint" className={usernameState === 'taken' ? 'hint-bad' : usernameState === 'available' ? 'hint-good' : 'muted'}>
                    {usernameState === 'checking' && 'Checking availability…'}
                    {usernameState === 'available' && <><CircleCheck size={12} aria-hidden="true" /> Available</>}
                    {usernameState === 'taken' && 'That username is taken.'}
                    {usernameState === 'idle' && 'Letters, numbers and underscores. At least 3 characters.'}
                  </small>
                </label>
                <label className="field"><span>Email</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@email.com" required autoComplete="email" /></label>
                {pwField('At least 6 characters', 'new-password')}
                {error && <p className="form-error" role="alert"><CircleAlert size={15} aria-hidden="true" /> {error}</p>}
                <button className="btn btn-primary btn-block" type="submit" disabled={loading || usernameState === 'taken'}>{loading && <Spinner size={16} label="Creating account" />} Create account</button>
              </form>
              <div className="auth-links">
                <button type="button" className="link-btn" onClick={() => switchView('login')}>Already have an account? Sign in</button>
              </div>
            </>
          )}

          {view === 'reset' && (
            <>
              <h1 className="auth-title">Reset password.</h1>
              <p className="auth-sub">We'll send a reset link to your email.</p>
              <form onSubmit={reset} className="auth-form">
                <label className="field"><span>Email</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@email.com" required autoComplete="email" /></label>
                {error && <p className="form-error" role="alert"><CircleAlert size={15} aria-hidden="true" /> {error}</p>}
                {info && <p className="form-info" role="status"><CircleCheck size={15} aria-hidden="true" /> {info}</p>}
                <button className="btn btn-primary btn-block" type="submit" disabled={loading}>{loading && <Spinner size={16} label="Sending" />} Send reset email</button>
              </form>
              <div className="auth-links">
                <button type="button" className="link-btn" onClick={() => switchView('login')}>← Back to sign in</button>
              </div>
            </>
          )}
        </div>
        <p className="auth-foot">© 2026 Legends Hangout · Where Legends Connect.</p>
      </main>
    </div>
  );
}
