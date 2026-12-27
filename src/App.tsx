import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Sparkles, WifiOff, X } from 'lucide-react';
import type { BackendAdapter, Page, UserProfile } from './types';
import type { AppNotification } from './models';
import { appMode, loadBackend } from './services/adapter';
import { StoreProvider, useStore } from './state/store';
import { ConfirmProvider, ToastProvider, useToast } from './components/feedback';
import { OverlayProvider } from './components/overlays';
import { BottomBar, CommunityRail, PAGE_LABEL, Sidebar, Topbar } from './components/Navigation';
import { RightRail } from './components/RightRail';
import { HangoutProvider } from './state/hangout';
import { FlamesProvider } from './features/flames/FlamesProvider';
import { RewardsProvider } from './features/flames/rewards/RewardsProvider';
import { CallProvider } from './features/calls/CallProvider';
import { HomePage } from './pages/HomePage';
import { SavedPage } from './pages/SavedPage';
import { SettingsPage } from './pages/SettingsPage';
import { Spinner } from './components/ui';
import { isModalOpen } from './components/Modal';
import { AuthScreen } from './pages/AuthScreen';
import { MessagesPage } from './pages/MessagesPage';
import { FriendsPage } from './pages/FriendsPage';
import { CallsPage } from './pages/CallsPage';
import { GroupsPage } from './pages/GroupsPage';
import { FlamesPage } from './pages/FlamesPage';
import { MomentsPage } from './pages/MomentsPage';
import { CommunitiesPage } from './pages/CommunitiesPage';
import { COMMUNITIES_ENABLED, isHiddenRoute } from './lib/features';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { navigate, pageFromSegments, useRoute } from './lib/router';
import { useOnline } from './lib/pwa';
import { cx, errorMessage } from './lib/util';
import { PushSync } from './components/PushSync';
import { clearFromDevice, onNotificationTap, showOnDevice } from './lib/deviceNotify';
import { unreadTotal } from './state/selectors';
import { STORAGE_KEYS } from './lib/storageKeys';

// The photo editor is loaded when it is opened.
const FilterStudioPage = lazy(() => import('./pages/FilterStudioPage').then(m => ({ default: m.FilterStudioPage })));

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
        setBootError(errorMessage(err, 'Legends Hangout could not connect. Check your internet and try again.'));
        setResolved(true);
      });
    return () => { cancelled = true; unsubscribe(); };
  }, []);

  useEffect(() => onNotificationTap(navigate), []);

  const onIncoming = (n: AppNotification) => {
    if (document.hidden) showOnDevice({ title: n.title, body: n.body, tag: n.route ?? n.kind, route: n.route });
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
        <span className="boot-ring" aria-hidden="true" />
        <Spinner size={22} label="Connecting" />
        <p>Entering Legends Hangout…</p>
        <small>WHERE LEGENDS CONNECT.</small>
      </div>
    );
  }

  if (!user) return <AuthScreen adapter={adapter} mode={appMode} onAuthenticated={setUser} />;

  return (
    <StoreProvider key={user.uid} user={user} adapter={adapter} mode={appMode} onIncoming={onIncoming}>
      <HangoutProvider>
        <FlamesProvider>
          <RewardsProvider>
            <OverlayProvider>
              <CallProvider><Shell /><PushSync /></CallProvider>
            </OverlayProvider>
          </RewardsProvider>
        </FlamesProvider>
      </HangoutProvider>
    </StoreProvider>
  );
}

const DEMO_BANNER_KEY = STORAGE_KEYS.demoBannerDismissed;

/** Social pages show the activity column on wide screens. Messaging pages keep the focus on people and chats. */
const RAIL_PAGES: Page[] = ['Home', 'Moments', 'Communities', 'Flames'];

/** Where the app opens: Chats. */
const START = '/messages';

function Shell() {
  const segments = useRoute();
  const page = isHiddenRoute(segments.join('/')) && !['profile', 'people'].includes(segments[0]) ? 'Messages' : pageFromSegments(segments);
  const { state, mode } = useStore();
  const online = useOnline();
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  const [bannerHidden, setBannerHidden] = useState(() => {
    try { return sessionStorage.getItem(DEMO_BANNER_KEY) === '1'; } catch { return false; }
  });

  // Default + legacy routes.
  useEffect(() => {
    if (!segments.length) navigate(START, { replace: true });
    if (isHiddenRoute(segments.join('/'))) { navigate(segments[0] === 'profile' ? '/profile' : segments[0] === 'people' ? `/people/${segments[1]}` : START, { replace: true }); return; }
    if (segments[0] === 'flames') navigate('/friends/flames', { replace: true });
    // Old "profile/<settings section>" links now live under /settings.
    if (segments[0] === 'profile' && segments[1] && segments[1] !== 'wall') navigate(`/settings/${segments[1]}`, { replace: true });
  }, [segments.join('/')]); // eslint-disable-line react-hooks/exhaustive-deps

  // An open chat's notifications have been seen.
  useEffect(() => {
    if (mode !== 'live' || segments[0] !== 'messages' || !segments[1]) return;
    const seen = () => { if (!document.hidden) clearFromDevice(`/messages/${segments[1]}`); };
    seen();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [mode, segments.join('/')]); // eslint-disable-line react-hooks/exhaustive-deps

  // Theme preferences.
  useEffect(() => {
    const a = state.settings.appearance;
    const root = document.documentElement;
    root.dataset.theme = a.theme;
    root.dataset.accent = a.accent;
    root.dataset.motion = a.reduceMotion ? 'reduced' : 'full';
    root.dataset.text = a.largeText ? 'large' : 'standard';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', a.theme === 'abyss' ? '#000000' : a.theme === 'nebula' ? '#060a1c' : '#050914');
  }, [state.settings.appearance]);

  const inCommunity = COMMUNITIES_ENABLED && page === 'Communities' && !!segments[1];
  const label = PAGE_LABEL[page] ?? 'Legends Hangout';
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    window.scrollTo(0, 0);
    if (!isModalOpen()) mainRef.current?.focus({ preventScroll: true });
  }, [page, label]);

  // Unread count in the browser tab and on the installed app's icon.
  const unread = unreadTotal(state);
  useEffect(() => {
    document.title = `${unread ? `(${unread}) ` : ''}${label} · Legends Hangout`;
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    (unread ? nav.setAppBadge?.(unread) : nav.clearAppBadge?.())?.catch(() => {});
  }, [unread, label]);

  const dismissBanner = () => {
    setBannerHidden(true);
    try { sessionStorage.setItem(DEMO_BANNER_KEY, '1'); } catch { /* ignore */ }
  };
  const showRail = RAIL_PAGES.includes(page) && !inCommunity;

  return (
    <div className={cx('app', `page-${page.toLowerCase()}`, showRail && 'with-rail', inCommunity && 'in-community')}>
      <button type="button" className="skip-link" onClick={() => mainRef.current?.focus()}>Skip to content</button>
      <CommunityRail page={page} communityId={inCommunity ? segments[1] : undefined} />
      {!inCommunity && <Sidebar page={page} />}
      <div className="main-col">
        <Topbar page={page} title={label} />
        {!online && (
          <div className="offline-banner" role="status"><WifiOff size={15} aria-hidden="true" /> You’re offline. You can browse, but sending and uploading are paused until you reconnect.</div>
        )}
        {mode === 'demo' && !bannerHidden && (
          <div className="demo-banner" role="note">
            <Sparkles size={15} aria-hidden="true" />
            <span><b>Demo.</b> These are sample people and messages. Nothing you do here is sent to anyone.</span>
            <button type="button" className="icon-btn" onClick={dismissBanner} aria-label="Dismiss demo notice"><X size={15} /></button>
          </div>
        )}
        <main id="main" ref={mainRef} tabIndex={-1} className="main" aria-label={label}>
          <div className="page-transition" key={page === 'Messages' ? page : `${page}:${segments[1] ?? ''}`}>
            {page === 'Home'          && <HomePage />}
            {page === 'Messages'      && <MessagesPage conversationId={segments[0] === 'messages' ? segments[1] : undefined} />}
            {page === 'Friends'       && <FriendsPage tab={segments[1]} />}
            {page === 'Calls'         && <CallsPage />}
            {page === 'Groups'        && <GroupsPage />}
            {page === 'Flames'        && <FlamesPage tab={segments[1]} sub={segments.slice(2)} />}
            {page === 'Studio'        && <Suspense fallback={<div className="center-pad"><Spinner label="Opening Filter Studio" /></div>}><FilterStudioPage /></Suspense>}
            {page === 'Moments'       && <MomentsPage tab={segments[1]} />}
            {page === 'Communities' && COMMUNITIES_ENABLED && <CommunitiesPage communityId={segments[1]} section={segments[2]} channelId={segments[3]} />}
            {page === 'Notifications' && <NotificationsPage />}
            {page === 'Saved'         && <SavedPage />}
            {page === 'Profile'       && <ProfilePage uid={segments[0] === 'people' ? segments[1] : undefined} section={segments.slice(segments[0] === 'people' ? 2 : 1)} />}
            {page === 'Settings'      && <SettingsPage section={segments[1]} />}
          </div>
        </main>
      </div>
      {showRail && <RightRail />}
      <BottomBar page={page} />
    </div>
  );
}
