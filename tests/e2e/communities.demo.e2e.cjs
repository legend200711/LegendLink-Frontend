/**
 * LegendLink — community spaces, demo-mode flow tests (desktop 1366×820 + iPhone 13).
 *
 * Needs the `playwright` package with Chromium (not a project dependency).
 *   1. VITE_DEMO_MODE=true npx vite --port 5173
 *   2. node tests/e2e/communities.demo.e2e.cjs
 * Env: E2E_URL (default http://localhost:5173/), E2E_OUT (screenshots + results JSON).
 */
const { chromium, devices } = require('playwright');
const path = require('path');
const base = process.env.E2E_URL || 'http://localhost:5173/';
const shots = (process.env.E2E_OUT || path.join(require('os').tmpdir(), 'legendlink-e2e', 'demo')) + path.sep;
require('fs').mkdirSync(shots, { recursive: true });
let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push([ok ? 'PASS' : 'FAIL', name, detail]);
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const hashIs = (p, re) => p.waitForFunction(r => new RegExp(r).test(location.hash), re.source, { timeout: 5000 }).then(() => true, () => false);
const hash = p => p.evaluate(() => location.hash);
const spaceOpen = p => p.evaluate(() => document.body.dataset.space === 'open');

async function enterDemo(p) {
  await p.goto(base);
  await p.waitForTimeout(600);
  const demo = p.getByRole('button', { name: /demo/i }).first();
  if (await demo.count()) await demo.click();
  await p.waitForSelector('.app', { timeout: 8000 });
}

async function desktop(b) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 820 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await enterDemo(p);
  const nav = p.locator('.space-nav');

  // Main app keeps five destinations.
  const mainItems = await p.locator('.sidebar .nav-item').count();
  check('desktop: main app still has five primary destinations', mainItems === 5, `sidebar items: ${mainItems}`);

  // Directory
  await p.goto(base + '#/communities');
  await p.waitForSelector('.space-list');
  check('directory: My communities lists joined communities', await p.locator('.space-list a.space-row').count() === 3);
  await p.getByRole('tab', { name: /Discover/ }).click();
  check('directory: Discover tab shows previews', await hashIs(p, /#\/communities\/discover$/) && await p.locator('.community-card').count() >= 2);
  await p.getByRole('tab', { name: /Invitations/ }).click();
  check('directory: Invitations tab lists the pending invite', await hashIs(p, /invitations$/) && await p.getByText('Neon Lens Society').count() > 0);
  await p.getByRole('tab', { name: /My communities/ }).click();
  await p.fill('.directory-search input, input[type=search]', 'gaming');
  await p.waitForTimeout(200);
  check('directory: search filters communities', await p.locator('.space-list a.space-row').count() === 1);
  await p.fill('.directory-search input, input[type=search]', '');

  // Create community
  await p.getByRole('button', { name: /^Create$/ }).first().click();
  await p.waitForSelector('#create-community');
  await p.getByPlaceholder('e.g. Midnight Creators').fill('Test Space');
  await p.getByPlaceholder('What is this community about?').fill('A place for testing the community redesign.');
  await p.getByRole('button', { name: 'Create community' }).click();
  const created = await hashIs(p, /#\/communities\/(?!discover|invitations|new)[^/]+$/);
  await p.waitForTimeout(400);
  const newHash = await hash(p);
  const cid = decodeURIComponent(newHash.split('/')[2] || '');
  check('create community: lands on the new Community Home', created && await p.locator('.space-hero h1').innerText().catch(() => '') === 'Test Space', newHash);
  check('enter community: dedicated space layout (topbar hidden, own navigation)', await spaceOpen(p) && !(await p.locator('.topbar').isVisible()) && await nav.isVisible());
  check('community has its own rail entry', await p.locator('.space-rail .rail-item').count() === 4);
  await p.screenshot({ path: shots + 'desk-01-created.png' });

  // Create category
  await nav.getByRole('button', { name: 'Create a category' }).click();
  await p.getByPlaceholder('e.g. Entertainment').fill('Entertainment');
  await p.getByRole('button', { name: 'Create category' }).click();
  await p.waitForTimeout(300);
  check('create category: appears in the channel navigation', await nav.locator('section.tree-category[aria-label="Entertainment"]').count() === 1);

  // Create channels inside it
  for (const name of ['Music Talk', 'gaming']) {
    await nav.getByRole('button', { name: 'Create a channel in Entertainment' }).click();
    await p.getByPlaceholder('general-chat').fill(name);
    await p.getByRole('button', { name: 'Create channel' }).click();
    await p.waitForTimeout(400);
  }
  const ent = nav.locator('section.tree-category[aria-label="Entertainment"]');
  check('create channel: names are slugged and placed under the category', await ent.locator('.ch-link .ch-name', { hasText: 'music-talk' }).count() === 1 && await ent.locator('.ch-link .ch-name', { hasText: 'gaming' }).count() === 1);
  check('create channel: opens the new channel conversation', /\/channel\//.test(await hash(p)) && (await p.locator('.section-title-text b').first().innerText()).includes('gaming'));

  // Channel history isolation + switching
  const composer = p.locator('.channel-composer textarea');
  await composer.fill('hello gaming');
  await composer.press('Enter');
  await p.waitForTimeout(400);
  check('channel: message sends and shows in the conversation', await p.locator('.cmsg-text', { hasText: 'hello gaming' }).count() === 1);
  await ent.locator('.ch-link').filter({ has: p.locator('.ch-name', { hasText: /^music-talk$/ }) }).click();
  const switched = await hashIs(p, /\/channel\/[^/]+$/);
  await p.waitForTimeout(300);
  check('switch channels: header and URL follow the selection', switched && (await p.locator('.section-title-text b').first().innerText()).includes('music-talk'));
  check('switch channels: other channel history is not shown', await p.locator('.cmsg-text', { hasText: 'hello gaming' }).count() === 0);
  await composer.fill('hello music');
  await composer.press('Enter');
  await p.waitForTimeout(300);
  await ent.locator('.ch-link').filter({ has: p.locator('.ch-name', { hasText: /^gaming$/ }) }).click();
  await p.waitForTimeout(400);
  check('channel keeps its own history after switching back', await p.locator('.cmsg-text', { hasText: 'hello gaming' }).count() === 1 && await p.locator('.cmsg-text', { hasText: 'hello music' }).count() === 0);

  // Reply + reaction + search in the channel
  const msg = p.locator('article.cmsg').filter({ has: p.locator('.cmsg-text', { hasText: /^hello gaming$/ }) });
  await msg.hover();
  await msg.locator('.cmsg-more').click();
  await p.locator('.msg-menu').getByRole('menuitem', { name: /Reply/ }).click().catch(async () => { await p.locator('.msg-menu button', { hasText: 'Reply' }).click(); });
  await composer.fill('a reply');
  await composer.press('Enter');
  await p.waitForTimeout(300);
  check('channel: reply quotes the original message', await p.locator('article.cmsg', { hasText: 'a reply' }).locator('.cmsg-quote').count() === 1);
  await msg.hover();
  await msg.locator('.cmsg-more').click();
  await p.locator('.msg-menu .menu-reactions button').first().click();
  await p.waitForTimeout(200);
  check('channel: reaction is added', await msg.locator('.reactions .reaction').count() >= 1);
  await p.getByRole('button', { name: /Search/i }).first().click();
  await p.locator('.chat-search input').fill('reply');
  await p.waitForTimeout(250);
  check('channel: search highlights matches', await p.locator('article.cmsg.match').count() >= 1);
  await p.keyboard.press('Escape');

  // Notification preferences
  await p.locator('.pop-wrap > button.icon-btn').first().click();
  await p.locator('.notify-pop button', { hasText: /Only @mentions|mentions/i }).first().click();
  await p.waitForTimeout(200);
  const prefs = await p.evaluate(() => localStorage.getItem('legendlink.spaces.v1') || '');
  check('channel: notification preference is saved', /mentions/.test(prefs));

  // Collapse categories
  await p.goto(base + '#/communities/' + encodeURIComponent(cid));
  await p.waitForTimeout(300);
  await ent.locator('button.tree-toggle').click();
  await p.waitForTimeout(200);
  check('collapse category: aria-expanded=false and channels hidden', await ent.locator('button.tree-toggle').getAttribute('aria-expanded') === 'false' && await ent.locator('.ch-link').count() === 0);
  await nav.locator('section.tree-category[aria-label="Entertainment"] button.tree-toggle').click();
  await p.waitForTimeout(200);
  check('expand category again', await nav.locator('section.tree-category[aria-label="Entertainment"] .ch-link').count() === 2);

  // Reorder channels
  await p.goto(base + '#/communities/' + encodeURIComponent(cid) + '/settings/channels');
  await p.waitForSelector('.manage-list');
  await p.getByRole('button', { name: 'Move #gaming up' }).click();
  await p.waitForTimeout(250);
  const order = await nav.locator('section.tree-category[aria-label="Entertainment"] .ch-name').allInnerTexts();
  check('reorder channels: move up changes the navigation order', order[0]?.includes('gaming') && order[1]?.includes('music-talk'), order.join(','));

  // Manage members (Midnight Creators, ME = admin)
  await p.goto(base + '#/communities/midnight-creators/settings/members');
  await p.waitForSelector('text=Join requests');
  await p.getByRole('button', { name: /Approve/ }).first().click();
  await p.waitForTimeout(300);
  check('manage members: approving a join request adds the member', await p.locator('.people-row', { hasText: 'Leo' }).locator('select').count() === 1);
  await p.getByLabel('Role for Nova Hayes').selectOption('moderator');
  await p.waitForTimeout(300);
  await p.goto(base + '#/communities/midnight-creators/members');
  await p.waitForSelector('.member-groups');
  const modGroup = p.locator('.space-main section.member-group', { has: p.locator('h3', { hasText: /Moderators/i }) });
  check('manage members: role change shows in the member list', await modGroup.locator('.member-row', { hasText: 'Nova Hayes' }).count() === 1);
  const ownerSelect = await p.goto(base + '#/communities/midnight-creators/settings/members').then(() => p.waitForTimeout(300)).then(() => p.getByLabel('Role for Alex Morgan').count());
  check('manage members: admins cannot change the owner role', ownerSelect === 0);

  // Permissions
  await p.goto(base + '#/communities/midnight-creators/settings/permissions');
  await p.waitForSelector('.perm-list');
  await p.getByLabel('Create events: lowest role').selectOption('1');
  await p.getByRole('button', { name: 'Save permissions' }).click();
  await p.waitForTimeout(300);
  await p.goto(base + '#/communities/midnight-creators/settings');
  await p.goto(base + '#/communities/midnight-creators/settings/permissions');
  await p.waitForSelector('.perm-list');
  check('change permissions: community permission saved', await p.getByLabel('Create events: lowest role').inputValue() === '1');
  const feedbackRow = p.locator('li.channel-perm', { has: p.locator('.perm-channel b', { hasText: /^feedback$/ }) }).first();
  await feedbackRow.locator('select').first().selectOption('2');
  await p.waitForTimeout(300);
  const fbLink = nav.locator('.ch-link', { has: p.locator('.ch-name', { hasText: /^feedback/ }) }).first();
  check('change permissions: channel becomes private (lock shown)', await fbLink.locator('.ch-name svg').count() === 1);

  // Private channels hidden from lower roles (ME is moderator in Gaming Realm)
  await p.locator('.space-rail .rail-item[title="The Gaming Realm"]').click();
  const switchedC = await hashIs(p, /#\/communities\/gaming-realm$/);
  await p.waitForTimeout(400);
  check('community switching (desktop rail)', switchedC && (await nav.locator('.space-nav-identity b').innerText()) === 'The Gaming Realm');
  check('private channel hidden from a role below it (admin-room)', await nav.locator('.ch-name', { hasText: 'admin-room' }).count() === 0 && await nav.locator('.ch-name', { hasText: 'moderators' }).count() === 1);
  await p.goto(base + '#/communities/gaming-realm/channel/admin-room');
  check('direct link to a hidden channel is redirected', await hashIs(p, /gaming-realm\/channels$/));

  // Desktop panels collapse
  await p.goto(base + '#/communities/gaming-realm/channel/general-chat');
  await p.waitForSelector('.channel-view');
  await p.getByRole('button', { name: 'Hide channel list' }).click();
  await p.waitForTimeout(200);
  const navHidden = await p.locator('.space-nav').count() === 0;
  await p.getByRole('button', { name: 'Show channel list' }).click();
  await p.waitForTimeout(200);
  check('desktop: channel list collapses and reopens', navHidden && await p.locator('.space-nav').count() === 1);
  const panelBefore = await p.locator('.member-panel').count();
  await p.locator('.section-head').getByRole('button', { name: /members/i }).click();
  await p.waitForTimeout(200);
  const panelAfter = await p.locator('.member-panel').count();
  check('desktop: member panel toggles', panelBefore !== panelAfter, `${panelBefore} → ${panelAfter}`);
  if (panelAfter === 0) await p.locator('.section-head').getByRole('button', { name: /members/i }).click();

  // Events: create one
  await p.goto(base + '#/communities/' + encodeURIComponent(cid) + '/events');
  await p.getByRole('button', { name: /New event/ }).first().click();
  await p.getByPlaceholder('e.g. Friday beat battle').fill('Test night');
  await p.getByRole('button', { name: 'Create event' }).click();
  await p.waitForTimeout(300);
  check('events: owner can create an event', await p.locator('.event-card', { hasText: 'Test night' }).count() === 1);
  await p.locator('.space-sections a', { hasText: 'Home' }).click();
  await p.waitForTimeout(300);
  check('community home: upcoming event listed', await p.locator('.event-mini-list', { hasText: 'Test night' }).count() === 1);

  // Collapsed state persists across reloads (seeded community; demo data itself resets on reload)
  await p.goto(base + '#/communities/midnight-creators');
  await p.waitForSelector('.space-nav');
  await nav.locator('section.tree-category[aria-label="Media"] button.tree-toggle').click();
  await p.waitForTimeout(200);
  await p.reload();
  await p.waitForTimeout(600);
  const demoAgain = p.getByRole('button', { name: /demo/i }).first();
  if (await demoAgain.count()) await demoAgain.click();
  await p.goto(base + '#/communities/midnight-creators');
  await p.waitForSelector('.space-nav');
  check('collapse category: state persists after reload', await nav.locator('section.tree-category[aria-label="Media"] button.tree-toggle').getAttribute('aria-expanded') === 'false' && await nav.locator('section.tree-category[aria-label="Media"] .ch-link').count() === 0);
  await nav.locator('section.tree-category[aria-label="Media"] button.tree-toggle').click();
  await p.waitForTimeout(200);

  // Return to LegendLink
  await p.locator('.space-rail .rail-back').click();
  const back = await hashIs(p, /#\/communities$/);
  await p.waitForTimeout(250);
  check('return to LegendLink: back to the directory, main layout restored', back && !(await spaceOpen(p)) && await p.locator('.topbar').isVisible() && await p.locator('.space-list a.space-row').count() >= 3);
  await p.locator('.sidebar .nav-item', { hasText: 'Chats' }).click();
  check('main app navigation still works (Chats)', await hashIs(p, /#\/messages/));

  check('desktop: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

async function phone(b) {
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await enterDemo(p);
  check('phone: bottom navigation has five destinations', await p.locator('.tabbar a, .tabbar button').count() === 5);
  await p.locator('.tabbar').getByText('Communities').click();
  check('phone: Communities tab opens the directory', await hashIs(p, /#\/communities$/) && await p.locator('.tabbar').isVisible());
  await p.locator('a.space-row', { hasText: 'Midnight Creators' }).click();
  await hashIs(p, /midnight-creators$/);
  await p.waitForTimeout(300);
  check('phone: entering a community opens a full-screen section (tab bar hidden)', await p.locator('.space-mobile').isVisible() && !(await p.locator('.tabbar').isVisible()) && await p.locator('.section-back').isVisible());
  check('phone: no permanent sidebars inside a community', await p.locator('.space-nav').count() === 0 && await p.locator('.space-rail').count() === 0 && !(await p.locator('.member-panel').count()));
  await p.screenshot({ path: shots + 'phone-01-home.png' });
  await p.locator('.section-strip a', { hasText: 'Channels' }).click();
  await hashIs(p, /\/channels$/);
  await p.locator('.ch-link').filter({ has: p.locator('.ch-name', { hasText: /^general-chat$/ }) }).click();
  await hashIs(p, /\/channel\/general-chat$/);
  await p.waitForTimeout(300);
  check('phone: channel opens as a dedicated conversation view', await p.locator('.channel-view').isVisible() && await p.locator('.section-strip').count() === 0 && await p.locator('.channel-composer').isVisible());
  await p.screenshot({ path: shots + 'phone-02-channel.png' });
  await p.locator('.section-head').getByRole('button', { name: /Show members/ }).click();
  check('phone: members open as a sheet', await p.getByRole('dialog').filter({ hasText: 'People in #general-chat' }).count() === 1);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  await p.locator('.section-back').click();
  check('phone: back from channel goes to the channel list', await hashIs(p, /\/channels$/));
  await p.locator('section.tree-category[aria-label="Creative"] button.tree-toggle').click();
  await p.waitForTimeout(200);
  check('phone: categories collapse on the channel list', await p.locator('section.tree-category[aria-label="Creative"] .ch-link').count() === 0);
  await p.locator('section.tree-category[aria-label="Creative"] button.tree-toggle').click();
  await p.locator('.section-back').click();
  check('phone: back from channels goes to Community Home', await hashIs(p, /midnight-creators$/));
  // Community switcher
  await p.locator('.section-title.as-button').click();
  const sheet = p.getByRole('dialog').filter({ hasText: 'Switch community' });
  await sheet.getByText('The Gaming Realm').click();
  check('phone: community switching from the Home title', await hashIs(p, /gaming-realm$/));
  await p.waitForTimeout(250);
  // Create a channel on phone
  await p.locator('.section-strip a', { hasText: 'Channels' }).click();
  await hashIs(p, /\/channels$/);
  await p.waitForSelector('.channel-tree');
  check('phone: moderators get no channel-creation controls (manage channels is admin+ by default)',
    await p.locator('.section-actions').getByRole('button', { name: /Channel/ }).count() === 0 && await p.locator('.tree-add').count() === 0);
  check('phone: moderator sees the staff category but not admin-room', await p.locator('.ch-name', { hasText: /^moderators/ }).count() === 1 && await p.locator('.ch-name', { hasText: 'admin-room' }).count() === 0);
  // Back out to the main app
  await p.goto(base + '#/communities/legends-unfiltered');
  await p.waitForFunction(() => document.querySelector('.section-title-text b')?.textContent?.includes('Legends Unfiltered'));
  await p.locator('.section-back').click();
  const backHome = await hashIs(p, /#\/communities$/);
  await p.waitForTimeout(250);
  check('phone: back from Community Home returns to LegendLink (tab bar back)', backHome && await p.locator('.tabbar').isVisible() && !(await spaceOpen(p)), await hash(p));
  // Owner can create channels on phone
  await p.goto(base + '#/communities/legends-unfiltered/channels');
  await p.waitForSelector('.channel-tree');
  await p.locator('.section-actions').getByRole('button', { name: /Channel/ }).click();
  await p.getByPlaceholder('general-chat').fill('phone-made');
  await p.getByRole('button', { name: 'Create channel' }).click();
  check('phone: owner creates a channel and lands in it', await hashIs(p, /\/channel\/[^/]+$/) && /phone-made/.test(await p.locator('.section-title-text b').first().innerText()));
  // Settings on phone
  await p.goto(base + '#/communities/legends-unfiltered/settings');
  await p.locator('a.settings-card', { hasText: 'Permissions' }).click();
  check('phone: management screens open with a back button', await hashIs(p, /settings\/permissions$/) && await p.locator('.section-back').isVisible());
  await p.locator('.section-back').click();
  check('phone: back from a management screen returns to settings', await hashIs(p, /settings$/));
  check('phone: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await ctx.close();
}

(async () => {
  const b = await chromium.launch();
  try { await desktop(b); } catch (e) { check('desktop flow crashed', false, e.message.split('\n')[0]); }
  try { await phone(b); } catch (e) { check('phone flow crashed', false, e.message.split('\n')[0]); }
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  require('fs').writeFileSync(shots + 'results.json', JSON.stringify(results, null, 1));
  process.exitCode = fail ? 1 : 0;
})();
