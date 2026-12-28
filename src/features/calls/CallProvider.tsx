import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CallDoc, CallKind } from '../../services/liveCalls';
import { useStore, userOf } from '../../state/store';
import { useToast } from '../../components/feedback';
import { errorMessage } from '../../lib/util';
import { loadBackend } from '../../services/adapter';
import { Peer, callsSupported, openCamera, openMicrophone } from './peer';
import { startRinging } from './ringer';
import { onCallAction, ringOnDevice, takeLaunchCallAction, type CallAction } from '../../lib/deviceNotify';
import { inAndroidApp, tellAndroid } from '../../lib/androidApp';
import { CallScreen } from './CallScreen';

const loadCalls = () => import('../../services/liveCalls');
const loadPush = () => import('../../services/push');

/** How long a call rings before it counts as missed. */
const RING_MS = 45_000;
/** A call still marked ringing after this was left behind by a closed app. */
const STALE_MS = 90_000;
const CONNECT_MS = 25_000;
const RECONNECT_MS = 20_000;

export type CallPhase = 'incoming' | 'starting' | 'ringing' | 'connecting' | 'connected' | 'reconnecting';

export interface CallView {
  id: string;
  otherId: string;
  kind: CallKind;
  phase: CallPhase;
  connectedAt?: number;
  muted: boolean;
  camera: MediaStreamTrack | null;
  facing: 'user' | 'environment';
  remote: MediaStream | null;
  remoteCamera: boolean;
}

/** `on`: ready. `off`: the rules for calls aren't published yet, or this is the demo. */
export type CallsReady = 'loading' | 'on' | 'off';

interface CallsValue {
  ready: CallsReady;
  call: CallView | null;
  start: (uid: string, kind: CallKind) => void;
}

const Ctx = createContext<CallsValue>({ ready: 'off', call: null, start: () => {} });
export const useCalls = () => useContext(Ctx);

interface Session {
  id: string;
  otherId: string;
  kind: CallKind;
  role: 'caller' | 'callee';
  /** The call exists on Firestore, so its changes can be saved. */
  saved: boolean;
  answered: boolean;
  answering: boolean;
  over: boolean;
  offer?: string;
  peer?: Peer;
  mic?: MediaStreamTrack;
  camera: MediaStreamTrack | null;
  facing: 'user' | 'environment';
  outbox: string[];
  timers: Record<string, ReturnType<typeof setTimeout>>;
  stops: (() => void)[];
}

function mediaProblem(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Allow microphone access in your browser to make calls.';
  if (name === 'NotFoundError') return 'No microphone was found on this device.';
  if (name === 'NotReadableError') return 'Your microphone is being used by another app.';
  return errorMessage(err, 'Could not start the call.');
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const [ready, setReady] = useState<CallsReady>(mode === 'live' ? 'loading' : 'off');
  const [call, setCall] = useState<CallView | null>(null);
  const session = useRef<Session | null>(null);
  const latest = useRef(state);
  latest.current = state;

  const patch = useCallback((s: Session, change: Partial<CallView>) => {
    if (session.current === s) setCall(c => (c ? { ...c, ...change } : c));
  }, []);

  /** Release everything this device holds for the call. */
  const close = useCallback((s: Session) => {
    if (s.over) return;
    s.over = true;
    Object.values(s.timers).forEach(clearTimeout);
    s.stops.forEach(stop => stop());
    s.peer?.close();
    s.mic?.stop();
    s.camera?.stop();
    if (session.current === s) { session.current = null; setCall(null); }
  }, []);

  /** Tell the other person in the chat that they missed a call. Sent by the caller only. */
  const leaveMissedNote = useCallback(async (s: Session) => {
    try {
      const conversationId = await actions.startDirect(s.otherId);
      const note = await (await loadBackend()).sendMessage({ conversationId, senderId: latest.current.me.uid, text: s.kind === 'video' ? '📹 Missed video call' : '📞 Missed voice call' });
      (await loadPush()).pushMessage(conversationId, note.id, s.id);
    } catch { /* the call list still shows it */ }
  }, [actions]);

  const finish = useCallback((s: Session, status: 'ended' | 'declined' | 'busy' | 'missed') => {
    if (s.over) return;
    const { saved } = s;
    close(s);
    if (!saved) return;
    loadCalls().then(c => c.finishCall(s.id, status)).then(loadPush).then(p => p.pushCallOver(s.id)).catch(() => { /* the other side finished it first */ });
    if (status === 'missed' && s.role === 'caller') leaveMissedNote(s);
  }, [close, leaveMissedNote]);

  const send = useCallback((s: Session) => {
    if (!s.saved || s.over || !s.outbox.length) return;
    const batch = s.outbox.splice(0);
    loadCalls().then(c => (s.over ? undefined : c.addCandidates(s.id, s.role, batch))).catch(() => { /* the call just finished */ });
  }, []);

  const makePeer = useCallback((s: Session) => {
    const lost = (ms: number, message: string, tone: 'error' | 'info' = 'error') => {
      clearTimeout(s.timers.lost);
      s.timers.lost = setTimeout(() => { if (!s.over) { toast(message, tone); finish(s, 'ended'); } }, ms);
    };
    s.peer = new Peer(
      candidate => {
        s.outbox.push(candidate);
        clearTimeout(s.timers.outbox);
        s.timers.outbox = setTimeout(() => send(s), 120);
      },
      st => {
        if (s.over) return;
        if (st === 'connected') {
          clearTimeout(s.timers.lost);
          if (session.current === s) setCall(c => (c ? { ...c, phase: 'connected', connectedAt: c.connectedAt ?? Date.now() } : c));
        } else if (st === 'disconnected') {
          patch(s, { phase: 'reconnecting' });
          lost(RECONNECT_MS, 'The call was lost. Check your connection and try again.');
        } else if (st === 'failed') {
          toast('The call couldn’t connect. Try again, or switch between Wi‑Fi and mobile data.', 'error');
          finish(s, 'ended');
        }
      },
      // A normal hang-up arrives through the call itself; this covers an app that was closed.
      () => lost(1500, 'The other person left the call.', 'info'),
    );
    return { peer: s.peer, lost };
  }, [finish, patch, send, toast]);

  const wentWell = (s: Session) => !s.over && session.current === s;

  /** The camera is optional: without it, a video call goes on with sound only. */
  const tryCamera = useCallback(async (s: Session) => {
    try { return await openCamera(s.facing); } catch { toast('Your camera isn’t available, so only your voice is shared.', 'info'); return null; }
  }, [toast]);

  const watch = useCallback(async (s: Session) => {
    const c = await loadCalls();
    if (s.over) return;
    s.stops.push(c.watchCall(s.id, doc => {
      if (s.over) return;
      if (doc.status === 'active') {
        if (s.role === 'callee') {
          // Answered on another device.
          if (!s.answered && !s.answering) { close(s); return; }
        } else if (!s.answered && doc.answer) {
          s.answered = true;
          clearTimeout(s.timers.ring);
          s.stops.splice(0, 1)[0]?.(); // stop the ringback tone
          setCall(v => (v && v.phase === 'ringing' ? { ...v, phase: 'connecting' } : v));
          s.timers.lost = setTimeout(() => { toast('The call couldn’t connect. Try again, or switch between Wi‑Fi and mobile data.', 'error'); finish(s, 'ended'); }, CONNECT_MS);
          s.peer?.accept(doc.answer).catch(() => finish(s, 'ended'));
        }
      } else if (doc.status !== 'ringing') {
        const name = userOf(latest.current, s.otherId).displayName;
        if (s.role === 'caller' && doc.status === 'declined') toast(`${name} declined the call.`, 'info');
        if (s.role === 'caller' && doc.status === 'busy') { toast(`${name} is on another call.`, 'info'); leaveMissedNote(s); }
        if (doc.status === 'ended') toast('Call ended.', 'info');
        close(s);
        return;
      }
      s.peer?.addCandidates(s.role === 'caller' ? doc.calleeIce : doc.callerIce);
      patch(s, { remoteCamera: s.role === 'caller' ? doc.calleeCam : doc.callerCam });
    }, () => finish(s, 'ended')));
  }, [close, finish, leaveMissedNote, patch, toast]);

  const start = useCallback(async (uid: string, kind: CallKind) => {
    const name = userOf(latest.current, uid).displayName;
    if (session.current) { toast('Finish your current call first.', 'info'); return; }
    if (mode !== 'live') { toast('Calls aren’t available in the demo.', 'info'); return; }
    if (ready !== 'on') { toast('Calling isn’t switched on yet.', 'info'); return; }
    if (!callsSupported()) { toast('This browser can’t make calls.', 'error'); return; }
    if (!navigator.onLine) { toast('You’re offline. Connect to the internet to call.', 'error'); return; }
    if (!latest.current.friendIds.includes(uid)) { toast(`You can call ${name} once you’re friends.`, 'info'); return; }
    const c = await loadCalls();
    if (session.current) return;
    const s: Session = { id: c.newCallId(), otherId: uid, kind, role: 'caller', saved: false, answered: false, answering: false, over: false, camera: null, facing: 'user', outbox: [], timers: {}, stops: [] };
    session.current = s;
    setCall({ id: s.id, otherId: uid, kind, phase: 'starting', muted: false, camera: null, facing: 'user', remote: null, remoteCamera: false });
    try {
      const mic = await openMicrophone();
      if (!wentWell(s)) { mic.stop(); return; }
      s.mic = mic;
      const camera = kind === 'video' ? await tryCamera(s) : null;
      if (!wentWell(s)) { camera?.stop(); return; }
      s.camera = camera;
      const { peer } = makePeer(s);
      patch(s, { camera, remote: peer.remote });
      const offer = await peer.offer(mic, camera);
      if (!wentWell(s)) return;
      await c.startCall(s.id, uid, kind, offer, !!camera);
      s.saved = true;
      if (s.over) { c.finishCall(s.id, 'missed').catch(() => {}); return; } // hung up while it was being placed
      loadPush().then(p => p.pushCall(s.id)).catch(() => {});
      send(s);
      patch(s, { phase: 'ringing' });
      s.stops.push(startRinging(false));
      s.timers.ring = setTimeout(() => { toast(`${name} didn’t answer.`, 'info'); finish(s, 'missed'); }, RING_MS);
      await watch(s);
    } catch (err) {
      if (s.over) return;
      const refused = (err as { code?: string })?.code === 'permission-denied';
      toast(refused ? `You can’t call ${name} right now.` : mediaProblem(err), 'error');
      finish(s, 'missed');
    }
  }, [finish, makePeer, mode, patch, ready, send, toast, tryCamera, watch]);

  /** Rings here, and as a phone notification whenever the app isn't on screen. */
  const ringHere = useCallback((doc: CallDoc) => {
    let stopSound = () => {};
    // The Android app plays the phone's own ringtone while it isn't on screen.
    const sound = () => { stopSound(); stopSound = inAndroidApp && document.hidden ? () => {} : startRinging(true); };
    sound();
    if (inAndroidApp) document.addEventListener('visibilitychange', sound);
    let over = false;
    let takeAway = () => {};
    const alert = async () => {
      if (!document.hidden) { takeAway(); return; }
      await actions.ensureProfiles([doc.callerId]).catch(() => {});
      if (over || !document.hidden) return;
      takeAway = ringOnDevice({
        title: userOf(latest.current, doc.callerId).displayName, body: doc.kind === 'video' ? 'Incoming video call' : 'Incoming voice call',
        tag: `call:${doc.id}`, route: '/calls',
      });
    };
    alert();
    document.addEventListener('visibilitychange', alert);
    return () => { over = true; document.removeEventListener('visibilitychange', sound); stopSound(); takeAway(); document.removeEventListener('visibilitychange', alert); };
  }, [actions]);

  const ringFor = useCallback((doc: CallDoc) => {
    const s: Session = { id: doc.id, otherId: doc.callerId, kind: doc.kind, role: 'callee', saved: true, answered: false, answering: false, over: false, offer: doc.offer, camera: null, facing: 'user', outbox: [], timers: {}, stops: [ringHere(doc)] };
    session.current = s;
    setCall({ id: s.id, otherId: s.otherId, kind: s.kind, phase: 'incoming', muted: false, camera: null, facing: 'user', remote: null, remoteCamera: doc.callerCam });
    s.timers.ring = setTimeout(() => finish(s, 'missed'), RING_MS + 5_000);
    watch(s);
  }, [finish, ringHere, watch]);

  const answer = useCallback(async (withCamera: boolean) => {
    const s = session.current;
    if (!s || s.role !== 'callee' || s.answering || !s.offer) return;
    if (!callsSupported()) { toast('This browser can’t take calls.', 'error'); return; }
    s.answering = true;
    clearTimeout(s.timers.ring);
    s.stops.splice(0, 1)[0]?.(); // stop ringing
    patch(s, { phase: 'connecting' });
    try {
      const mic = await openMicrophone();
      if (!wentWell(s)) { mic.stop(); return; }
      s.mic = mic;
      const camera = withCamera ? await tryCamera(s) : null;
      if (!wentWell(s)) { camera?.stop(); return; }
      s.camera = camera;
      s.saved = false; // hold candidates back until the answer is saved
      const { peer, lost } = makePeer(s);
      patch(s, { camera, remote: peer.remote });
      const c = await loadCalls();
      const reply = await peer.answer(s.offer, mic, camera);
      if (s.over) return;
      await c.answerCall(s.id, reply, !!camera);
      loadPush().then(p => p.pushCallOver(s.id)).catch(() => {});
      s.saved = true;
      s.answered = true;
      if (s.over) { c.finishCall(s.id, 'ended').catch(() => {}); return; }
      if (peer.pc.connectionState !== 'connected') lost(CONNECT_MS, 'The call couldn’t connect. Try again, or switch between Wi‑Fi and mobile data.');
      send(s);
    } catch (err) {
      if (s.over) return;
      toast(mediaProblem(err), 'error');
      s.saved = true;
      finish(s, 'declined');
    }
  }, [finish, makePeer, patch, send, toast, tryCamera]);

  const hangUp = useCallback(() => {
    const s = session.current;
    if (!s) return;
    if (s.role === 'callee' && !s.answered) { s.saved = true; finish(s, 'declined'); } else finish(s, s.answered ? 'ended' : 'missed');
  }, [finish]);

  // Answer or Decline pressed on the phone's notification. The call itself may only arrive a moment later.
  const pressed = useRef<CallAction | null>(null);
  const actOnPress = useCallback(() => {
    const s = session.current;
    if (!pressed.current || s?.id !== pressed.current.id || s.role !== 'callee' || s.answering) return;
    const { action } = pressed.current;
    pressed.current = null;
    if (action === 'answer') answer(s.kind === 'video'); else hangUp();
  }, [answer, hangUp]);
  useEffect(() => {
    pressed.current ??= takeLaunchCallAction();
    return onCallAction(a => { pressed.current = a; actOnPress(); });
  }, [actOnPress]);

  const toggleMute = useCallback(() => {
    const s = session.current;
    if (!s?.mic) return;
    s.mic.enabled = !s.mic.enabled;
    patch(s, { muted: !s.mic.enabled });
  }, [patch]);

  const swapTrack = useCallback(async (s: Session, track: MediaStreamTrack | null) => {
    if (!wentWell(s)) { track?.stop(); return; }
    const before = s.camera;
    s.camera = track;
    await s.peer?.sendVideo(track);
    if (before !== track) before?.stop();
    patch(s, { camera: track, facing: s.facing });
    if (!!before !== !!track && s.saved) loadCalls().then(c => c.setCamera(s.id, s.role, !!track)).catch(() => {});
  }, [patch]);

  const toggleCamera = useCallback(async () => {
    const s = session.current;
    if (!s?.peer) return;
    if (s.camera) { await swapTrack(s, null); return; }
    try { await swapTrack(s, await openCamera(s.facing)); } catch { toast('Your camera isn’t available. Check that the browser may use it.', 'error'); }
  }, [toast, swapTrack]);

  const flipCamera = useCallback(async () => {
    const s = session.current;
    if (!s?.camera) return;
    const before = s.facing;
    s.facing = before === 'user' ? 'environment' : 'user';
    s.camera.stop(); // phones allow one open camera at a time
    try { await swapTrack(s, await openCamera(s.facing)); } catch { s.facing = before; await swapTrack(s, await openCamera(before).catch(() => null)); }
  }, [swapTrack]);

  // Incoming calls.
  const handleIncoming = useRef<(calls: CallDoc[]) => void>(() => {});
  handleIncoming.current = calls => {
    calls.forEach(doc => {
      if (session.current?.id === doc.id || latest.current.blockedIds.includes(doc.callerId)) return;
      if (Date.now() - doc.createdAt > STALE_MS) { loadCalls().then(c => c.finishCall(doc.id, 'missed')).catch(() => {}); return; }
      if (session.current) { loadCalls().then(c => c.finishCall(doc.id, 'busy')).catch(() => {}); return; }
      actions.ensureProfiles([doc.callerId]).catch(() => {});
      ringFor(doc);
      actOnPress();
    });
  };
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    let unsub = () => {};
    loadCalls().then(c => { if (!disposed) unsub = c.watchIncoming(list => { setReady('on'); handleIncoming.current(list); }, () => setReady('off')); }).catch(() => setReady('off'));
    return () => { disposed = true; unsub(); };
  }, [mode]);

  // Leaving the app or signing out ends the call.
  useEffect(() => {
    const leave = () => { if (session.current && (session.current.role === 'caller' || session.current.answered)) hangUp(); };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); if (session.current) { if (session.current.role === 'caller' || session.current.answered) hangUp(); else close(session.current); } };
  }, [hangUp, close]);

  // The Android app keeps the call going in the background, and shows it over the lock screen.
  const talkingTo = call && call.phase !== 'incoming' ? userOf(state, call.otherId).displayName : null;
  const talking = talkingTo !== null;
  useEffect(() => {
    if (!inAndroidApp || !talking) return;
    tellAndroid('call', { on: true, name: talkingTo });
    return () => { tellAndroid('call', { on: false }); };
  }, [talking]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the screen on during a call.
  const live = call?.phase === 'connected' || call?.phase === 'reconnecting';
  useEffect(() => {
    if (!live) return;
    let lock: { release: () => Promise<void> } | null = null;
    let done = false;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen')
        .then(l => { if (done) l.release(); else lock = l; }).catch(() => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { done = true; document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}); };
  }, [live]);

  const value = useMemo<CallsValue>(() => ({ ready, call, start }), [ready, call, start]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {call && <CallScreen call={call} other={userOf(state, call.otherId)} me={state.me} onAnswer={answer} onHangUp={hangUp} onMute={toggleMute} onCamera={toggleCamera} onFlip={flipCamera} />}
    </Ctx.Provider>
  );
}
