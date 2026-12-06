import { useEffect, useRef, useState } from 'react';
import { Sparkles, WifiOff, X } from 'lucide-react';
import type { BackendAdapter, UserProfile } from './types';
import type { AppNotification } from './models';
import { appMode, loadBackend } from './services/adapter';
import { StoreProvider, useStore } from './state/store';
import { ConfirmProvider, ToastProvider, useToast } from './components/feedback';
import { OverlayProvider, useOverlays } from './components/overlays';
import { MobileDrawer, NAV_ITEMS, Sidebar, Topbar } from './components/Navigation';
import { Spinner } from './components/ui';
import { isModalOpen } from './components/Modal';
import { AuthScreen } from './pages/AuthScreen';
import { MessagesPage } from './pages/MessagesPage';
import { FriendsPage } from './pages/FriendsPage';
import { MomentsPage } from './pages/MomentsPage';
import { CommunitiesPage } from './pages/CommunitiesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { navigate, pageFromSegments, useRoute } from './lib/router';
import { useOnline } from './lib/pwa';
import { errorMessage } from './lib/util';
import { STORAGE_KEYS } from './lib/storageKeys';

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <Boot />
      </ConfirmProvider>
    </ToastProvider>
  );
}

function Boot() {
  const toast = useToast();
  const [adapter, setAdapter] = useState<BackendAdapter | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [resolved, setResolved] = useState(false);
  const [bootError, setBootError] = useState('');

  useEffect(() => {
    let unsubscribe = () => {};
    let cancelled = false;
    loadBackend()
      .then(a => {
        if (cancelled) return;
        setAdapter(a);
        unsubscribe = a.onAuthStateChanged(u => {
          // During registration Firebase signs the user in before the profile
          // document exists; keep the profile returned by register() instead
          // of bouncing back to the sign-in screen.
          if (!u && a.getCurrentUser()) { setResolved(true); return; }
          setUser(u);
          setResolved(true);
        });
      })
      .catch(err => {
        if (cancelled) return;
        setBootError(errorMessage(err, 'Legends Hangout could not connect to its backend.'));
        setResolved(true);
      });
    return () => { cancelled = true; unsubscribe(); };
  }, []);

  const onIncoming = (n: AppNotification) => {
    toast(`${n.title}: ${n.body}`, 'info', n.route ? { label: 'Open', onClick: () => navigate(n.route!) } : undefined);
  };

  if (bootError) {
    return (
      <div className="boot-screen" role="alert">
        <span className="brand-mark brand-mark-lg" aria-hidden="true"><span>LH</span><i /></span>
        <h1>Can’t reach Legends Hangout</h1>
        <p>{bootError}</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  if (!resolved || !adapter) {
    return (
      <div className="boot-screen" aria-busy="true">
        <span className="brand-mark brand-mark-lg" aria-hidden="true"><span>LH</span><i /></span>
        <Spinner size={26} label="Connecting" />
        <p>Connecting to Legends Hangout…</p>
      </div>
    );
  }

  if (!user) return <AuthScreen adapter={adapter} mode={appMode} onAuthenticated={setUser} />;

  return (
    <StoreProvider key={user.uid} user={user} adapter={adapter} mode={appMode} onIncoming={onIncoming}>
      <OverlayProvider>
        <Shell />
      </OverlayProvider>
    </StoreProvider>
  );
}

const DEMO_BANNER_KEY = STORAGE_KEYS.demoBannerDismissed;

function Shell() {
  const segments = useRoute();
  const page = pageFromSegments(segments);
  const { state, mode } = useStore();
  const { openShare } = useOverlays();
  const online = useOnline();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bannerHidden, setBannerHidden] = useState(() => {
    try { return sessionStorage.getItem(DEMO_BANNER_KEY) === '1'; } catch { return false; }
  });

  // Default route — messenger-first: land on Chats.
  useEffect(() => {
    if (!segments.length) navigate('/messages', { replace: true });
    // Legacy routes: redirect Flames → Friends/flames, FilterStudio → messages, Home → messages
    if (segments[0] === 'flames') navigate('/friends/flames', { replace: true });
    if (segments[0] === 'studio') navigate('/messages', { replace: true });
    if (segments[0] === 'home') navigate('/messages', { replace: true });
  }, [segments.length, segments[0]]);

  // Theme preferences.
  useEffect(() => {
    const a = state.settings.appearance;
    const root = document.documentElement;
    root.dataset.theme = a.theme;
    root.dataset.accent = a.accent;
    root.dataset.motion = a.reduceMotion ? 'reduced' : 'full';
    root.dataset.text = a.largeText ? 'large' : 'standard';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', a.theme === 'abyss' ? '#000000' : a.theme === 'nebula' ? '#0c0a1d' : '#05080f');
  }, [state.settings.appearance]);

  // Title + focus management on page change (screen readers land on the new page).
  const label = NAV_ITEMS.find(n => n.page === page)?.label ?? 'Legends Hangout';
  useEffect(() => {
    document.title = `${label} · Legends Hangout`;
    if (firstRender.current) { firstRender.current = false; return; }
    window.scrollTo(0, 0);
    if (!isModalOpen()) mainRef.current?.focus({ preventScroll: true });
  }, [page, label]);

  const create = () => openShare();
  const openMenu = () => setDrawerOpen(true);
  const closeMenu = () => setDrawerOpen(false);
  const dismissBanner = () => {
    setBannerHidden(true);
    try { sessionStorage.setItem(DEMO_BANNER_KEY, '1'); } catch { /* ignore */ }
  };

  return (
    <div className="app">
      <button type="button" className="skip-link" onClick={() => mainRef.current?.focus()}>Skip to content</button>
      <Sidebar page={page} onCreate={create} />
      <MobileDrawer page={page} open={drawerOpen} onClose={closeMenu} />
      <div className="main-col">
        <Topbar page={page} onCreate={create} onMenuOpen={openMenu} />
        {!online && (
          <div className="offline-banner" role="status"><WifiOff size={15} aria-hidden="true" /> You’re offline. You can browse, but sending and uploading are paused until you reconnect.</div>
        )}
        {mode === 'demo' && !bannerHidden && (
          <div className="demo-banner" role="note">
            <Sparkles size={15} aria-hidden="true" />
            <span><b>Demo mode.</b> No backend is connected — people, messages and uploads are simulated in this browser and reset when you sign out.</span>
            <button type="button" className="icon-btn" onClick={dismissBanner} aria-label="Dismiss demo notice"><X size={15} /></button>
          </div>
        )}
        <main id="main" ref={mainRef} tabIndex={-1} className="main" aria-label={label}>
          {page === 'Messages'      && <MessagesPage conversationId={segments[1]} />}
          {page === 'Moments'       && <MomentsPage tab={segments[1]} />}
          {page === 'Friends'       && <FriendsPage tab={segments[1]} />}
          {page === 'Communities'   && <CommunitiesPage communityId={segments[1]} channelId={segments[2]} />}
          {page === 'Notifications' && <NotificationsPage />}
          {page === 'Profile'       && <ProfilePage section={segments[1]} />}
          {page === 'Settings'      && <ProfilePage section={segments[1]} />}
        </main>
        <footer className="app-footer"><span>© 2026 LEGENDS HANGOUT</span><span>WHERE LEGENDS CONNECT.</span></footer>
      </div>
    </div>
  );
}
