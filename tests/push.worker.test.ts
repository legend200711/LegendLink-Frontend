/** The push Worker's decisions: who may announce what, to which devices. No emulator needed. */
// @ts-nocheck — the Worker is plain JavaScript.
import { generateKeyPairSync, sign } from 'node:crypto';
import { cleanDevice, prepare, preview, verifyFirebaseToken, wants } from '../workers/push/src/index.js';

const now = () => new Date().toISOString();
const reader = docs => async path => docs[path] ?? null;
const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
const prefs = { messages: true, blocked: [], mentions: [], muted: {}, username: 'bob' };

describe('prepare', () => {
  const call = { callerId: 'ann', calleeId: 'bob', kind: 'video', status: 'ringing', createdAt: now() };
  const users = { 'users/ann': { displayName: 'Ann' } };

  test('a ringing call goes to the person called', async () => {
    const { to, alert } = await prepare({ type: 'call', id: 'c1' }, 'ann', reader({ ...users, 'calls/c1': call }));
    expect(to).toEqual(['bob']);
    expect(alert).toMatchObject({ title: 'Ann', body: 'Incoming video call', tag: 'call:c1', ttl: 45 });
  });

  test.each([
    ['someone else’s call', { ...call, callerId: 'cat' }],
    ['a finished call', { ...call, status: 'ended' }],
    ['an old call', { ...call, createdAt: '2026-01-01T00:00:00Z' }],
    ['a missing call', undefined],
  ])('refuses %s', async (_, doc) => {
    await expect(prepare({ type: 'call', id: 'c1' }, 'ann', reader({ ...users, 'calls/c1': doc }))).rejects.toMatchObject({ status: 403 });
  });

  const chat = { participantIds: ['ann', 'bob', 'cat'], kind: 'group', name: 'Crew' };
  const message = { senderId: 'ann', text: 'hi', createdAt: now() };
  const say = (m, c = chat) => prepare({ type: 'message', id: 'm1', conversationId: 'g1' }, 'ann', reader({ ...users, 'conversations/g1': c, 'conversations/g1/messages/m1': m }));

  test('a message goes to everyone else in the chat', async () => {
    const { to, alert } = await say(message);
    expect(to).toEqual(['bob', 'cat']);
    expect(alert).toMatchObject({ title: 'Ann in Crew', body: 'hi', route: '/messages/g1' });
  });

  test('refuses other people’s, deleted and unreadable messages', async () => {
    await expect(say({ ...message, senderId: 'bob' })).rejects.toMatchObject({ status: 403 });
    await expect(say({ ...message, deletedAt: now() })).rejects.toMatchObject({ status: 403 });
    await expect(say(message, null)).rejects.toMatchObject({ status: 403 });
  });

  test('refuses ids that could reach other paths', async () => {
    await expect(prepare({ type: 'call', id: '../users/ann' }, 'ann', reader({}))).rejects.toMatchObject({ status: 400 });
    await expect(prepare({ type: 'message', id: 'm', conversationId: 'a/b' }, 'ann', reader({}))).rejects.toMatchObject({ status: 400 });
  });
});

test('preview wording', () => {
  expect(preview({ mediaKind: 'image' })).toBe('📷 Photo');
  expect(preview({ mediaKind: 'image', mediaName: 'x.gif' })).toBe('GIF');
  expect(preview({ mediaKind: 'audio', voice: true })).toBe('🎤 Voice message');
  expect(preview({ sticker: 's', text: '🔥' })).toBe('🔥 Sticker');
});

describe('wants', () => {
  const msg = { kind: 'message', from: 'ann', conversationId: 'g1', text: 'hello' };
  test('blocked people never get through, not even with a call', () => {
    expect(wants({ ...prefs, blocked: ['ann'] }, msg)).toBe(false);
    expect(wants({ ...prefs, blocked: ['ann'] }, { kind: 'call', from: 'ann' })).toBe(false);
  });
  test('mutes, until they run out', () => {
    expect(wants({ ...prefs, muted: { g1: -1 } }, msg)).toBe(false);
    expect(wants({ ...prefs, muted: { g1: Date.now() + 1000 } }, msg)).toBe(false);
    expect(wants({ ...prefs, muted: { g1: Date.now() - 1000 } }, msg)).toBe(true);
  });
  test('mentions only', () => {
    const p = { ...prefs, mentions: ['g1'] };
    expect(wants(p, msg)).toBe(false);
    expect(wants(p, { ...msg, text: 'hey @Bob.' })).toBe(true);
    expect(wants(p, { ...msg, text: '@bobby' })).toBe(false);
    expect(wants(p, { ...msg, text: '@everyone' })).toBe(true);
  });
  test('messages off still lets calls ring', () => {
    expect(wants({ ...prefs, messages: false }, msg)).toBe(false);
    expect(wants({ ...prefs, messages: false }, { kind: 'call', from: 'ann' })).toBe(true);
  });
});

describe('cleanDevice', () => {
  test('accepts real push services', () => {
    for (const endpoint of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/x']) {
      expect(cleanDevice({ subscription: { endpoint, keys } }).subscription.endpoint).toBe(endpoint);
    }
  });
  test.each(['http://fcm.googleapis.com/x', 'https://evil.example/x', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'nonsense'])('refuses %s', endpoint => {
    expect(() => cleanDevice({ subscription: { endpoint, keys } })).toThrow();
  });
});

describe('verifyFirebaseToken', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
  const s = Math.floor(Date.now() / 1000);
  const good = { aud: 'p', iss: 'https://securetoken.google.com/p', sub: 'ann', iat: s - 5, exp: s + 3600 };
  const token = (claims, header = { alg: 'RS256', kid: 'k1' }) => {
    const head = [header, claims].map(x => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
    return `${head}.${sign('sha256', Buffer.from(head), privateKey).toString('base64url')}`;
  };
  test('accepts a real token', async () => expect(await verifyFirebaseToken(token(good), 'p', [jwk])).toBe('ann'));
  test.each([
    ['another project', token({ ...good, aud: 'q' })],
    ['an expired one', token({ ...good, exp: s - 1 })],
    ['an unsigned one', token(good, { alg: 'none', kid: 'k1' })],
    ['a changed one', token(good).replace(/\.[^.]+\./, `.${Buffer.from(JSON.stringify({ ...good, sub: 'bob' })).toString('base64url')}.`)],
  ])('refuses %s', async (_, t) => { await expect(verifyFirebaseToken(t, 'p', [jwk])).rejects.toMatchObject({ status: 401 }); });
});
