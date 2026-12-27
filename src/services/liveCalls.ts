/**
 * Call signalling on Firestore (live mode only).
 *
 *   calls/{id}  callerId, calleeId, kind, status, createdAt, answeredAt, endedAt
 *               offer, answer, callerIce[], calleeIce[], callerCam, calleeCam   (removed when the call finishes)
 *
 * Only ringing and connection details go through here. Audio and video travel directly between the two devices.
 * Ids start with an inverted time, so a plain equality query returns the newest calls first without an index.
 */
import {
  arrayUnion, collection, deleteField, doc, limit, onSnapshot, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, Timestamp,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db } from './firebase';

export type CallKind = 'voice' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'busy' | 'missed';

export interface CallDoc {
  id: string;
  callerId: string;
  calleeId: string;
  kind: CallKind;
  status: CallStatus;
  createdAt: number;
  answeredAt?: number;
  endedAt?: number;
  offer?: string;
  answer?: string;
  callerIce: string[];
  calleeIce: string[];
  callerCam: boolean;
  calleeCam: boolean;
}

type Unsub = () => void;

function me(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in again to continue.');
  return uid;
}

const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : undefined);

function toCall(id: string, d: DocumentData): CallDoc {
  return {
    id, callerId: d.callerId, calleeId: d.calleeId, kind: d.kind, status: d.status,
    createdAt: ms(d.createdAt) ?? Date.now(), answeredAt: ms(d.answeredAt), endedAt: ms(d.endedAt),
    offer: d.offer, answer: d.answer, callerIce: d.callerIce ?? [], calleeIce: d.calleeIce ?? [],
    callerCam: d.callerCam === true, calleeCam: d.calleeCam === true,
  };
}

export function newCallId(): string {
  return `${String(9_999_999_999_999 - Date.now()).padStart(13, '0')}_${crypto.randomUUID().slice(0, 12)}`;
}

export async function startCall(id: string, calleeId: string, kind: CallKind, offer: string, camera: boolean): Promise<void> {
  await setDoc(doc(db, 'calls', id), { callerId: me(), calleeId, kind, status: 'ringing', createdAt: serverTimestamp(), offer, callerCam: camera });
}

/** Answer on this device. Fails if the call stopped ringing or another device answered first. */
export async function answerCall(id: string, answer: string, camera: boolean): Promise<void> {
  const ref = doc(db, 'calls', id);
  await runTransaction(db, async tx => {
    if ((await tx.get(ref)).data()?.status !== 'ringing') throw new Error('This call has ended.');
    tx.update(ref, { status: 'active', answer, answeredAt: serverTimestamp(), calleeCam: camera });
  });
}

export async function addCandidates(id: string, role: 'caller' | 'callee', candidates: string[]): Promise<void> {
  await updateDoc(doc(db, 'calls', id), { [`${role}Ice`]: arrayUnion(...candidates) });
}

export async function setCamera(id: string, role: 'caller' | 'callee', on: boolean): Promise<void> {
  await updateDoc(doc(db, 'calls', id), { [`${role}Cam`]: on });
}

export async function finishCall(id: string, status: Exclude<CallStatus, 'ringing' | 'active'>): Promise<void> {
  const gone = deleteField();
  await updateDoc(doc(db, 'calls', id), {
    status, endedAt: serverTimestamp(), offer: gone, answer: gone, callerIce: gone, calleeIce: gone, callerCam: gone, calleeCam: gone,
  });
}

export function watchCall(id: string, onChange: (call: CallDoc) => void, onError: () => void): Unsub {
  return onSnapshot(doc(db, 'calls', id), s => { if (s.exists()) onChange(toCall(s.id, s.data({ serverTimestamps: 'estimate' }))); }, onError);
}

/** Calls ringing for me right now. */
export function watchIncoming(onChange: (calls: CallDoc[]) => void, onError: () => void): Unsub {
  return onSnapshot(query(collection(db, 'calls'), where('calleeId', '==', me()), where('status', '==', 'ringing')),
    s => onChange(s.docs.map(d => toCall(d.id, d.data({ serverTimestamps: 'estimate' })))), onError);
}

/** My recent calls, newest first. */
export function watchHistory(onChange: (calls: CallDoc[]) => void, onError: () => void, max = 40): Unsub {
  const parts: Record<string, CallDoc[]> = {};
  const unsubs = (['callerId', 'calleeId'] as const).map(side => onSnapshot(
    query(collection(db, 'calls'), where(side, '==', me()), limit(max)),
    s => {
      parts[side] = s.docs.map(d => toCall(d.id, d.data({ serverTimestamps: 'estimate' })));
      if (parts.callerId && parts.calleeId) onChange([...parts.callerId, ...parts.calleeId].sort((a, b) => b.createdAt - a.createdAt).slice(0, max));
    }, onError));
  return () => unsubs.forEach(u => u());
}
