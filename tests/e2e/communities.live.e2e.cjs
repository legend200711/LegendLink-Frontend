/**
 * LegendLink — community spaces, live-mode test against the Firebase emulators.
 * Three real accounts drive the UI, and direct REST calls with each account's own
 * token prove that firestore.rules (not the UI) enforce access.
 *
 * Needs the `playwright` package with Chromium (not a project dependency).
 *   1. firebase emulators:start --project demo-legendlink --only auth,firestore
 *   2. VITE_FIREBASE_API_KEY=demo-key VITE_FIREBASE_PROJECT_ID=demo-legendlink VITE_FIREBASE_APP_ID=1:1:web:1 \
 *      VITE_FIREBASE_AUTH_DOMAIN=localhost VITE_USE_EMULATORS=true npx vite --port 5174
 *   3. node tests/e2e/communities.live.e2e.cjs   (start from empty emulators)
 * Env: E2E_URL (default http://localhost:5174/), E2E_OUT (screenshots + results JSON).
 */
const { chromium } = require('playwright');
const path = require('path');
const URL = process.env.E2E_URL || 'http://localhost:5174/';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-legendlink/databases/(default)/documents';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key';
const shots = (process.env.E2E_OUT || path.join(require('os').tmpdir(), 'legendlink-e2e', 'live')) + path.sep;
require('fs').mkdirSync(shots, { recursive: true });
let pass = 0, fail = 0;
const results = [];
const check = (name, ok, detail = '') => { results.push([ok ? 'PASS' : 'FAIL', name, detail]); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const until = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (await fn()) return true; } catch { /* retry */ } await new Promise(r => setTimeout(r, 250)); } return false; };
const hash = p => p.evaluate(() => location.hash);
const errorsOf = new Map();

async function register(browser, name, handle) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const p = await ctx.newPage();
  const errors = [];
  errorsOf.set(handle, errors);
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await p.goto(URL);
  await p.getByRole('button', { name: /Create account/ }).first().click();
  await p.getByPlaceholder('Your name').fill(name);
  await p.getByPlaceholder('@handle').fill(handle);
  await p.getByPlaceholder('you@email.com').fill(`${handle}@example.com`);
  const pw = p.locator('input[type="password"]');
  for (let i = 0; i < await pw.count(); i++) await pw.nth(i).fill('secret123');
  await p.waitForTimeout(700);
  await p.getByRole('button', { name: /^Create account$/ }).click();
  await p.waitForSelector('.app', { timeout: 20000 });
  return p;
}

async function token(handle) {
  const r = await fetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${handle}@example.com`, password: 'secret123', returnSecureToken: true }) });
  const j = await r.json();
  return { idToken: j.idToken, uid: j.localId };
}
const rest = async (method, path, tok, body) => {
  const r = await fetch(FS + path, { method, headers: { authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return r.status;
};

const nav = p => p.locator('.space-nav');
const chLink = (p, name) => nav(p).locator('.ch-link').filter({ has: p.locator('.ch-name', { hasText: new RegExp('^' + name + '(,|$)') }) });
async function openChannel(p, name) {
  await chLink(p, name).click();
  await until(async () => (await p.locator('.section-title-text b').first().innerText()).includes(name));
  return decodeURIComponent((await hash(p)).split('/').pop());
}
async function send(p, text) {
  const box = p.locator('.channel-composer textarea');
  await box.fill(text);
  await box.press('Enter');
}
const seesMessage = (p, text, ms = 10000) => until(async () => await p.locator('.cmsg-text', { hasText: text }).count() > 0, ms);

async function createCommunity(p, title, description, privacy) {
  await p.goto(URL + '#/communities');
  await p.getByRole('button', { name: /^Create$/ }).first().click();
  await p.getByPlaceholder('e.g. Midnight Creators').fill(title);
  await p.getByPlaceholder('What is this community about?').fill(description);
  if (privacy === 'private') await p.locator('#create-community').getByRole('radio', { name: /Private/ }).or(p.locator('#create-community').getByRole('button', { name: /^Private/ })).first().click();
  await p.getByRole('button', { name: 'Create community' }).click();
  await until(async () => /#\/communities\/[^/]+$/.test(await hash(p)) && !/discover|invitations|new$/.test(await hash(p)), 15000);
  await until(async () => await nav(p).locator('.ch-link').count() >= 5, 15000);
  return decodeURIComponent((await hash(p)).split('/')[2]);
}

(async () => {
  const b = await chromium.launch();
  try {
    // ── Ava creates a public community from the Starter layout ──
    const A = await register(b, 'Ava Stone', 'avastone');
    const cid = await createCommunity(A, 'Night Owls', 'Late night creators sharing work in progress.', 'public');
    check('live: create community writes categories and channels (Starter layout)', await nav(A).locator('section.tree-category').count() === 3, cid);
    check('live: owner sees the private Staff category', await chLink(A, 'moderators').count() === 1);
    const general = await openChannel(A, 'general-chat');
    await send(A, 'Hello from Ava');
    check('live: owner message is stored and shown', await seesMessage(A, 'Hello from Ava'));
    const mods = await openChannel(A, 'moderators');
    await send(A, 'staff only note');
    await seesMessage(A, 'staff only note');
    const announcements = await openChannel(A, 'announcements');
    await send(A, 'Welcome everyone');
    await seesMessage(A, 'Welcome everyone');
    await A.screenshot({ path: shots + 'a-announcements.png' });

    // ── Ben joins as a member ──
    const B = await register(b, 'Ben Cole', 'bencole');
    await B.goto(URL + '#/communities/discover');
    const card = B.locator('.community-card', { hasText: 'Night Owls' });
    check('live: second account discovers the public community', await until(async () => await card.count() === 1));
    await B.goto(URL + '#/communities/' + encodeURIComponent(cid));
    check('live: non-member gets a preview, no channel names', await until(async () => await B.locator('.space-preview').count() === 1) && await B.locator('.ch-link').count() === 0 && await B.getByText('moderators').count() === 0);
    await B.locator('.space-preview').getByRole('button', { name: /^Join$/ }).click();
    check('live: joining opens the community space', await until(async () => await nav(B).count() === 1, 15000));
    check('live: member sees public channels', await until(async () => await chLink(B, 'general-chat').count() === 1));
    check('live: member does not see the Staff category or #moderators', await nav(B).locator('section.tree-category[aria-label="Staff"]').count() === 0 && await chLink(B, 'moderators').count() === 0);
    await openChannel(B, 'general-chat');
    check('live: member reads channel history', await seesMessage(B, 'Hello from Ava'));
    await send(B, 'Ben here, glad to join');
    check('live: owner receives the member message in real time', await (async () => { await openChannel(A, 'general-chat'); return seesMessage(A, 'Ben here, glad to join'); })());
    // Reactions through the UI
    const reactVia = async (p, text, emoji) => {
      const art = p.locator('article.cmsg').filter({ has: p.locator('.cmsg-text', { hasText: new RegExp('^' + text + '$') }) });
      await art.hover();
      await art.locator('.cmsg-more').click();
      await p.locator(`.msg-menu .menu-reactions button[aria-label="React ${emoji}"]`).click();
      return art;
    };
    const avaArt = await reactVia(A, 'Hello from Ava', '👍');
    await reactVia(B, 'Hello from Ava', '🔥');
    const avaMsgId = (await avaArt.getAttribute('id')).replace(/^cmsg-/, '');
    check('live: reactions from two members reach the author in real time', await until(async () => await avaArt.locator('.reaction').count() === 2));
    await openChannel(B, 'announcements');
    check('live: announcement channel is read-only for members', await until(async () => await B.locator('.composer-locked').count() === 1));
    await B.goto(URL + '#/communities/' + encodeURIComponent(cid) + '/channel/' + encodeURIComponent(mods));
    check('live: direct link to a hidden channel redirects to the channel list', await until(async () => /\/channels$/.test(await hash(B))));
    await B.screenshot({ path: shots + 'b-member.png' });

    // ── Backend enforcement: Ben's own token against the Firestore emulator ──
    const tb = await token('bencole');
    const ta = await token('avastone');
    const chPath = id => `/communities/${cid}/channels/${id}`;
    check('rules: member can read a public channel’s messages', await rest('GET', chPath(general) + '/messages', tb.idToken) === 200);
    check('rules: member cannot read #moderators messages', await rest('GET', chPath(mods) + '/messages', tb.idToken) === 403);
    check('rules: member cannot read the #moderators channel document', await rest('GET', chPath(mods), tb.idToken) === 403);
    const msg = { fields: { authorId: { stringValue: tb.uid }, text: { stringValue: 'sneaky' }, reactions: { mapValue: {} }, createdAt: { integerValue: String(Date.now()) } } };
    check('rules: member can post the same message shape in #general-chat (control)', await rest('POST', chPath(general) + '/messages', tb.idToken, msg) === 200);
    check('rules: member cannot post in announcements', await rest('POST', chPath(announcements) + '/messages', tb.idToken, msg) === 403);
    check('rules: member cannot post in #moderators', await rest('POST', chPath(mods) + '/messages', tb.idToken, msg) === 403);
    check('rules: member cannot promote themselves', await rest('PATCH', `/communities/${cid}/members/${tb.uid}?updateMask.fieldPaths=role`, tb.idToken, { fields: { role: { stringValue: 'admin' } } }) === 403);
    check('rules: member cannot change community permissions', await rest('PATCH', `/communities/${cid}?updateMask.fieldPaths=permissions.manageChannels`, tb.idToken, { fields: { permissions: { mapValue: { fields: { manageChannels: { integerValue: '1' } } } } } }) === 403);
    check('rules: member cannot create channels', await rest('POST', `/communities/${cid}/channels`, tb.idToken, { fields: { name: { stringValue: 'hack' }, kind: { stringValue: 'text' }, position: { integerValue: '9' }, categoryId: { stringValue: '' }, ownViewRank: { integerValue: '1' }, viewRank: { integerValue: '1' }, sendRank: { integerValue: '1' } } }) === 403);
    const msgPath = chPath(general) + '/messages/' + avaMsgId;
    const mask = f => '?updateMask.fieldPaths=' + encodeURIComponent(f);
    const reactBody = (emoji, uids) => ({ fields: { reactions: { mapValue: { fields: { [emoji]: { arrayValue: uids.length ? { values: uids.map(u => ({ stringValue: u })) } : {} } } } } } });
    check('rules: member cannot remove someone else’s reaction', await rest('PATCH', msgPath + mask('reactions.`👍`'), tb.idToken, reactBody('👍', [])) === 403);
    check('rules: member cannot react on someone else’s behalf', await rest('PATCH', msgPath + mask('reactions.`😮`'), tb.idToken, reactBody('😮', [ta.uid])) === 403);
    check('rules: member can add their own reaction (control)', await rest('PATCH', msgPath + mask('reactions.`😮`'), tb.idToken, reactBody('😮', [tb.uid])) === 200);
    check('rules: owner can read #moderators (control)', await rest('GET', chPath(mods) + '/messages', ta.idToken) === 200);

    // ── Ava promotes Ben to moderator; Ben's space updates live ──
    await A.goto(URL + '#/communities/' + encodeURIComponent(cid) + '/settings/members');
    await until(async () => await A.getByLabel('Role for Ben Cole').count() === 1);
    await A.getByLabel('Role for Ben Cole').selectOption('moderator');
    await B.goto(URL + '#/communities/' + encodeURIComponent(cid));
    check('live: promotion to moderator reveals the Staff category without a reload', await until(async () => await chLink(B, 'moderators').count() === 1, 15000));
    await openChannel(B, 'moderators');
    check('live: moderator reads staff-only history', await seesMessage(B, 'staff only note'));
    check('rules: moderator can now read #moderators', await rest('GET', chPath(mods) + '/messages', (await token('bencole')).idToken) === 200);

    // ── Ava builds structure; Ben sees it live ──
    await A.goto(URL + '#/communities/' + encodeURIComponent(cid));
    await nav(A).getByRole('button', { name: 'Create a category' }).click();
    await A.getByPlaceholder('e.g. Entertainment').fill('Entertainment');
    await A.getByRole('button', { name: 'Create category' }).click();
    await until(async () => await nav(A).locator('section.tree-category[aria-label="Entertainment"]').count() === 1);
    await nav(A).getByRole('button', { name: 'Create a channel in Entertainment' }).click();
    await A.getByPlaceholder('general-chat').fill('music');
    await A.getByRole('button', { name: 'Create channel' }).click();
    check('live: owner creates a category and a channel in it', await until(async () => await nav(A).locator('section.tree-category[aria-label="Entertainment"] .ch-name', { hasText: 'music' }).count() === 1));
    check('live: other members see the new channel in real time', await until(async () => await nav(B).locator('section.tree-category[aria-label="Entertainment"] .ch-name', { hasText: 'music' }).count() === 1, 15000));

    // ── Channel-level permission change ──
    await A.goto(URL + '#/communities/' + encodeURIComponent(cid) + '/settings/permissions');
    await until(async () => await A.locator('li.channel-perm').count() >= 6);
    const introRow = A.locator('li.channel-perm', { has: A.locator('.perm-channel b', { hasText: /^introductions$/ }) });
    await introRow.locator('select').first().selectOption('3');
    check('live: making #introductions admin-only hides it from the moderator', await until(async () => await chLink(B, 'introductions').count() === 0, 15000));

    // ── Events (moderators can create by default) ──
    await B.goto(URL + '#/communities/' + encodeURIComponent(cid) + '/events');
    await B.getByRole('button', { name: /New event/ }).first().click();
    await B.getByPlaceholder('e.g. Friday beat battle').fill('Listening party');
    await B.getByRole('button', { name: 'Create event' }).click();
    check('live: moderator creates an event', await until(async () => await B.locator('.event-card', { hasText: 'Listening party' }).count() === 1));
    await A.goto(URL + '#/communities/' + encodeURIComponent(cid));
    check('live: event shows on the owner’s Community Home', await until(async () => await A.locator('.event-mini-list', { hasText: 'Listening party' }).count() === 1, 15000));

    // ── Private community + join request ──
    const pid = await createCommunity(A, 'Secret Lab', 'Invite only experiments and drafts.', 'private');
    const C = await register(b, 'Cara Diaz', 'caradiaz');
    const tc = await token('caradiaz');
    check('rules: non-member reads no channels of a private community', await rest('GET', `/communities/${pid}/channels/${'x'}`, tc.idToken).then(s => s === 403 || s === 404));
    check('rules: non-member cannot list a private community’s members', await rest('GET', `/communities/${pid}/members`, tc.idToken) === 403);
    check('rules: a public community’s member list stays readable (control)', await rest('GET', `/communities/${cid}/members`, tc.idToken) === 200);
    await C.goto(URL + '#/communities/' + encodeURIComponent(pid));
    await until(async () => await C.locator('.space-preview').count() === 1);
    check('live: private preview hides members', await C.getByText('Members are visible once you join.').count() === 1);
    check('live: private preview shows no member count', !(await C.locator('.space-preview .preview-text small').innerText()).includes('members'));
    await C.locator('.space-preview').getByRole('button', { name: /Request to join/ }).click();
    check('live: join request is pending', await until(async () => await C.locator('.space-preview').getByRole('button', { name: /Cancel request|Requested/ }).count() === 1));
    check('rules: a requester can read their own pending row', await until(async () => await rest('GET', `/communities/${pid}/members/${tc.uid}`, tc.idToken) === 200), 'status after wait: ' + await rest('GET', `/communities/${pid}/members/${tc.uid}`, tc.idToken));
    check('rules: a requester still cannot list the members', await rest('GET', `/communities/${pid}/members`, tc.idToken) === 403);
    await A.goto(URL + '#/communities/' + encodeURIComponent(pid) + '/settings/members');
    await until(async () => await A.getByRole('button', { name: /Approve/ }).count() === 1, 15000);
    await A.getByRole('button', { name: /Approve/ }).click();
    check('live: approved member enters the private community', await until(async () => await nav(C).count() === 1 && await chLink(C, 'general-chat').count() === 1, 15000));
    check('rules: approved member can list the members', await until(async () => await rest('GET', `/communities/${pid}/members`, tc.idToken) === 200));
    await C.goto(URL + '#/communities/' + encodeURIComponent(pid) + '/members');
    check('live: approved member sees the member list', await until(async () => await C.locator('.space-main .member-row').count() >= 2, 15000));

    // ── Community switching and returning to LegendLink ──
    await A.goto(URL + '#/communities/' + encodeURIComponent(pid));
    await A.locator('.space-rail .rail-item[title="Night Owls"]').click();
    check('live: community switching via the rail', await until(async () => (await hash(A)).endsWith('/' + encodeURIComponent(cid))));
    await A.locator('.space-rail .rail-back').click();
    check('live: return to LegendLink restores the main layout', await until(async () => (await hash(A)) === '#/communities' && await A.locator('.topbar').isVisible()));
    await A.locator('.sidebar .nav-item', { hasText: 'Chats' }).click();
    check('live: messaging destination still loads', await until(async () => (await hash(A)).startsWith('#/messages')));
    await A.screenshot({ path: shots + 'a-messages.png' });
  } catch (e) {
    check('live flow crashed', false, e.message.split('\n')[0]);
  }
  for (const [h, errs] of errorsOf) {
    const real = errs.filter(e => !/Failed to load resource|ERR_|favicon/i.test(e));
    check(`live: no page errors for ${h}`, real.length === 0, real.slice(0, 3).join(' | '));
  }
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  require('fs').writeFileSync(shots + 'results.json', JSON.stringify(results, null, 1));
  process.exitCode = fail ? 1 : 0;
})();
