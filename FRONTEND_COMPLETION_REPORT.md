# Legends Hangout — Frontend Completion Report

**Date:** 2026-12-03 · **Scope:** Frontend (React 18 + TypeScript + Vite 6) · **Backend owner:** IBM Bob

---

## 1. Summary

The Legends Hangout frontend is complete as a mobile-first Progressive Web App with ten working destinations: Home, Messages, Friends, Nexus Moments, Legend Flames, Becoming Legends, Filter Studio, Notifications, Profile and Settings.

The app now runs in two modes, selected automatically at startup:

| Mode | When | What it uses |
|---|---|---|
| **Demo** | No Firebase keys in `.env.local`, or `VITE_DEMO_MODE=true` | A new local `BackendAdapter` implementation (`src/services/demoBackend.ts`) plus seeded demo data. Nothing leaves the browser. A visible banner and "Demo data" badges say so. |
| **Live** | Firebase keys present | IBM Bob's existing Firebase adapter (`src/services/backend.ts`), loaded on demand. Features without a backend contract keep running locally and stay labelled as demo or local preview. |

**Important finding:** before this work, the app showed a blank page whenever `.env.local` was missing. `main.tsx` imported `firebase.ts` on load, and `getAuth()` throws `auth/invalid-api-key` without an API key. The new adapter selector fixes this without changing any Firebase file.

**Verification:** `tsc -b` passes with 0 errors, the production build succeeds, and an automated browser test passed **104 of 104 checks** with **0 console errors** on desktop and phone sizes (details in §5).

---

## 2. Features completed

### Navigation and design system
- Responsive navigation:
  - **Phone (<720px):** bottom nav with Home, Messages, a raised Create button, Moments and More. More opens a sheet with the other seven destinations.
  - **Tablet:** icon rail.
  - **Desktop (≥1100px):** full sidebar grouped into Connect, Share, Belong and You, with a status selector and a mode indicator.
- Hash routing (`#/messages/<id>`, `#/communities/<id>/<channel>`, …). Navigation never reloads the page, and the Android back button works inside the installed app.
- Unread badges for messages, friend requests, notifications and flames at risk.
- Visual style:
  - Midnight-black base, electric-blue and neon-green accents, dark glass panels.
  - Static blue-flame lighting in the background. Nothing flashes, and motion is limited to short fades.
- Themes: **Midnight**, **Abyss** (true black for OLED screens) and **Nebula**. Accents: **Electric blue** and **Neon green**. Options for reduced motion and larger text.
- Accessibility:
  - Skip link, visible focus rings, and focus moves to the new page after navigation.
  - Modals are accessible: focus is trapped inside, Escape closes the top one, and focus returns to the opener.
  - Tabs follow the ARIA pattern with arrow-key navigation. Switches use `role="switch"`. Toasts are announced through `aria-live`.
  - Every icon-only button has a label.
  - Primary buttons meet WCAG AA contrast.

### Home dashboard
- Greeting with your avatar and online status.
- Quick-create buttons: Share, Photo, Video, Audio, Moment, Filters.
- Stat tiles, a Moments story rail, recent conversations, friends online, active flames with an expiry warning, community highlights, a notifications preview, and suggested friends and communities. Every tile is actionable.

### Messaging
- One-to-one and group conversations.
- Conversation list with All / Unread / Groups filters.
- Search across conversation names **and** message text. Picking a result opens the conversation and highlights the message.
- Message types: text, image, video and audio.
- **Attachment preview before sending:** a tray shows the thumbnail or player, filename, size and type, plus a caption field, upload progress and Cancel.
- Replies with a quoted message you can click to jump to the original.
- Edit (marked "edited") and delete (with confirmation; shows "This message was deleted").
- Six quick emoji reactions you can toggle. Hovering a reaction shows who reacted.
- Read receipts: sending → sent → delivered → read. Groups show "Seen by …". Both respect the read-receipts privacy setting.
- Typing indicators, timestamps with day separators, online and last-seen status, and unread counts that clear when you open the conversation.
- In-conversation search with previous/next match navigation.
- Group info: rename, members, admin badges, add members, remove members (with confirmation), promote or demote admins, shared media, mute, and leave (with confirmation).
- Failed messages offer **Retry** and **Delete**.
- On phones, an open conversation fills the screen with a back button and safe-area padding.
- Demo mode simulates the other person: delivery, read receipt, typing, then a reply. If you're not in that conversation, you also get a notification and a toast.

### Universal media sharing
- One reusable picker (`MediaPickerButton`) that selects **existing** photos, videos and audio from the device. Drag-and-drop also works on desktop.
- One share flow (`ShareFlow`) with four destinations: **private message**, **group**, **Nexus Moments** (audience: Friends, Custom people, or Only me) and **community channel**.
- Shows a file preview, filename, size and type, plus a caption field, upload progress, Cancel, a success screen with **View** and **Share another**, and an error screen with **Try again**.
- Client checks mirror Bob's storage rules exactly (type allowlist and size limits).
- **Format aliases are normalized** before validation and upload. For example, Windows reports WAV files as `audio/x-wav`, iOS reports M4A as `audio/x-m4a`, and some browsers send `image/jpg`. Only the declared type is rewritten; the file bytes are untouched. Without this, those files would be rejected by both the client and Bob's storage rules.

### Nexus Moments
- Photo, video and audio Moments.
- Story rail with unseen and seen rings; feed grid with NEW badges and time remaining.
- **Story viewer:**
  - Segmented progress bars and auto-advance: 5 seconds for photos, the media's own length for video and audio.
  - Tap zones, arrow keys and Space to pause.
  - Emoji reactions and **private replies**, which arrive in the owner's direct messages with a Moment reference.
  - For your own Moments: viewers list and delete (with confirmation).
- Audience control per Moment, with defaults in Settings.
- **My Moments** tab separates **Active** Moments (time left, audience, views, reactions) from an **Archive** of expired ones. Expired Moments are greyed out, have a dashed border, show an "Expired · X ago" badge, and are labelled as visible only to you.

### Legend Flames
- Summary tiles: active, longest current streak, best ever, at risk today.
- Countdown to the daily reset, which happens at 00:00 UTC (also shown in your local time).
- Filters: All, Needs you, At risk, Burned out.
- Flame cards show a tier (Spark, Burning, Blazing, Legendary), whether each person has contributed today, a progress bar, and an expiry warning.
- Each card has **Send media**, which opens the share flow aimed at that friend, and **History**, which shows a 14-day grid.
- An explainer covers how flames work.
- **No client-side streak increments.** After you send media, the card shows "Sent — awaiting validation". Only the backend can change a streak count.

### Becoming Legends communities
- Discovery with search and category chips, plus Discover / Joined / Invitations tabs.
- Public and private communities.
- **Create community** form: name, description, category, privacy, icon and colour, with a live preview.
- Community page with join, request to join, accept invite, decline, withdraw request, and leave (with confirmation; the owner cannot leave).
- **Channels:** text, announcements, media and streams. Only the owner and admins can post in announcements.
- **Posts:** text, image, video or audio, plus TikTok, Twitch and YouTube links. Links must be https on those domains and show as link cards.
- Reactions on posts. Authors and moderators can delete posts, with confirmation.
- **Members tab:** roles are owner, admin, moderator and member, assigned by rank. Includes removal with confirmation, join-request approval, and the list of pending invites.
- **About tab:** description, rules and stream links.
- **Manage tab:** edit details, privacy, icon, colour and rules; add or remove channels; add or remove stream links; delete the community (owner only, with confirmation).
- Invite friends from a people picker.

### Filter Studio
- Real per-pixel processing on canvas: colour grading, gradient maps, split toning, bloom, vignette, deterministic film grain and an RGB channel split.
- The ten filters: **Electric Blue, Blue Flame, Midnight Shadow, Neon Green, Dark Storm, Ghost Glow, Raven, Legend Fire, Cyber Shadow, Ice Blue**.
- Live preview on a working copy up to 1280px. Each filter is rendered once, cached, and then blended for the intensity slider.
- Filter thumbnails are real renders of your photo.
- **Before/after comparison** with a draggable split line plus an accessible slider. **Reset** returns to the original.
- **Export** at full quality up to 3072px on the long side (JPEG, quality 0.92). **Save to device**.
- Share the edit to **Messages**, **Moments** or a **Community**, or through **Device** sharing where the browser supports sharing files.
- Photos only. The page says video filters aren't supported.

### Friends and notifications
- **Friends:**
  - Friends list sorted online first, with a filter box.
  - Message button and remove friend (with confirmation).
  - Requests tab with received requests (accept or decline) and sent requests (cancel).
  - Find people search with relationship states: Friends, Requested, Respond, Add.
  - Opening anyone shows a profile sheet.
- **Notifications:**
  - Covers new messages, friend requests, reactions, community invitations, Moment activity and flame warnings.
  - Unread items are highlighted, grouped by day, and can be filtered: All, Unread, Social, Activity.
  - Inline Accept/Decline for friend requests and Join/Decline for invitations.
  - Mark one as read, dismiss one, **Mark all read**, and **Clear all** (with confirmation).
  - Each type can be turned off in Settings.

### Profile and settings
- **Profile:**
  - Cover image and avatar, both changeable, with upload progress; remove photo.
  - Display name, username, bio, and a status selector (Online, Away, Busy, Invisible).
  - Stats, a friends grid, joined communities, and recent activity.
- **Settings sections:**
  - Edit profile.
  - Privacy: who can message you, who can send friend requests, profile visibility, online status, read receipts, typing indicators.
  - Moment audience defaults.
  - Notification preferences.
  - Theme.
  - Account: password reset email, connection status, sign out with confirmation.
  - **Install app**, with a one-tap install button where the browser allows it, plus steps for Android, iPhone and desktop.
  - About, including a table showing which features use the backend in live mode.

### PWA
- `manifest.webmanifest`:
  - Name, short name, id, start URL and scope.
  - Standalone display, theme colour, and shortcuts to Messages, Moments and Filter Studio.
  - Icons: 192px, 512px, **maskable** 512px and SVG, plus an Apple touch icon and favicon.
- `public/sw.js` caches the **app shell only** so the app opens without a connection:
  - Page loads go to the network first and fall back to the cached shell.
  - Build files and icons are served from the cache first.
  - It never touches requests to other origins, so Firebase Auth, Firestore, Storage and fonts are never cached. Private messages and media never enter the offline cache.
  - Each build gets a unique ID, so old caches are cleared on deploy.
- The service worker registers only in production builds, never during development.
- Offline banner in the app. Safe-area insets for notched phones (`viewport-fit=cover`, `env(safe-area-inset-*)`), and `100dvh` layouts.

---

## 3. Architecture

```
UI pages/components
   │  useStore() → state + actions
   ▼
src/state/store.tsx ──► BackendAdapter (selected at runtime)
   │                     ├─ demo:  src/services/demoBackend.ts   (local)
   │                     └─ live:  src/services/backend.ts       (IBM Bob, Firebase — unchanged)
   │
   └─ Features with no adapter contract (groups, edit/delete, Moments, flames,
      communities, notifications, settings) run on local state and are labelled.
```

- **`src/services/adapter.ts`** picks the mode. It loads Bob's adapter with a dynamic `import()`, so the Firebase SDK (535 kB) is split out of the main bundle and never downloaded in demo mode.
- **Covered operations go through the same code path in both modes.** Auth, profile, friends, direct conversations, messages, reactions, read receipts, typing and uploads all call `adapter.*`, so running the demo also exercises the code that live mode uses.
- **Live-mode subscriptions:** `onConversationsChanged`, `onMessagesChanged` and `onTypingChanged` for the open conversation, plus `listFriends` and `listFriendRequests`.
- **`src/models.ts`** extends the contract types in `src/types.ts` with fields the UI needs, and defines `ProposedBackendExtensions`, a typed list of every operation the UI needs that the adapter doesn't have yet.
- **Registration race handled.** When Firebase signs a new user in before their profile document exists, the app keeps the profile returned by `register()` instead of bouncing back to the sign-in screen.

---

## 4. Files

### Created
| File | Purpose |
|---|---|
| `src/models.ts` | Frontend view models and the `ProposedBackendExtensions` contract proposal |
| `src/services/adapter.ts` | Picks demo or live mode, loads the Firebase adapter on demand, and wraps the service functions not yet on the adapter |
| `src/services/demoBackend.ts` | Demo `BackendAdapter` implementation (local, simulated) |
| `src/state/store.tsx` | App state, actions, live subscriptions, demo simulator |
| `src/state/demoSeed.ts` | Realistic demo data (13 people, 7 conversations, 12 Moments, 6 flames, 6 communities, 15 posts, 9 notifications) |
| `src/state/selectors.ts` | Story grouping, Moment visibility, flame status, role checks |
| `src/lib/filters.ts` | Filter Studio processing engine (10 filters, blending, export, thumbnails) |
| `src/lib/media.ts` | Media validation matching the backend rules, plus format-alias normalization |
| `src/lib/router.ts` | Hash router |
| `src/lib/pwa.ts` | Service worker registration, install prompt, online status |
| `src/lib/util.ts` | Formatting, ids (with a fallback for plain-http LAN testing), error mapping |
| `src/lib/demoMedia.ts` | Generated demo artwork (inline SVG) and synthesized WAV audio, so the demo works offline |
| `src/components/ui.tsx` | Avatar, badges, tabs, switches, segmented controls, empty states, progress bar, … |
| `src/components/Modal.tsx` | Accessible modal, bottom sheet and full-screen variants |
| `src/components/feedback.tsx` | Toasts and confirmation dialogs |
| `src/components/Media.tsx` | Universal media picker, file preview, media viewer, lightbox |
| `src/components/PeoplePicker.tsx` | Searchable single or multi-select people list |
| `src/components/ShareFlow.tsx` | Universal media sharing flow |
| `src/components/StoryViewer.tsx` | Nexus Moments viewer |
| `src/components/overlays.tsx` | App-wide share, profile sheet and story overlays |
| `src/components/Navigation.tsx` | Sidebar, bottom nav, More sheet, top bar |
| `src/pages/*.tsx` | AuthScreen, Home, Messages, ChatView, ConversationInfo, Friends, Moments, Flames, Communities, CommunityDetail, FilterStudio, Notifications, Profile, Settings |
| `public/sw.js` | App-shell service worker |
| `public/icons/*` | 192px, 512px, maskable, Apple touch, 32px favicon, SVG |
| `FRONTEND_COMPLETION_REPORT.md` | This report |

### Modified
| File | Change |
|---|---|
| `src/App.tsx` | Rewritten as the app shell: startup and auth gate, routing, theme, banners, focus handling. The previous login, registration and reset flows are kept and improved in `pages/AuthScreen.tsx`. |
| `src/main.tsx` | Removed the eager `import './services/firebase'`; applies the saved theme before first paint; starts the PWA setup |
| `src/styles.css` | Full design system rewrite |
| `src/types.ts` | **Additions only:** `Page` gains Friends, FilterStudio, Notifications, Settings; `CommunityRole` gains `'moderator'`. No existing member changed. |
| `src/vite-env.d.ts` | **Addition only:** optional `VITE_DEMO_MODE` |
| `index.html` | PWA and iOS meta tags, icons, font loading moved from CSS `@import` to `<link>` |
| `public/manifest.webmanifest` | Icons, id, scope, shortcuts, categories |
| `vite.config.ts` | Small plugin that stamps a build ID into `sw.js` |
| `README.md`, `docs/FRONTEND_STATUS.md` | Updated to reflect the current state |

### Not modified (IBM Bob's backend)
`src/services/backend.ts`, `firebase.ts`, `authService.ts`, `profileService.ts`, `friendsService.ts`, `conversationsService.ts`, `messagesService.ts`, `storageService.ts`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `firebase.json`, `.env.example`, `tests/*`, `jest.config.cjs`, `package.json`. Their file timestamps predate this work. No Shadow Nexus Social code, project or credentials were involved.

---

## 5. Testing and build results

### TypeScript
`tsc -b` (the same step `npm run build` runs) → **0 errors**.

### Production build
```
vite v6.4.6 — ✓ built in ~2.5s
dist/index.html                          1.66 kB │ gzip   0.68 kB
dist/assets/index-*.css                 82.7  kB │ gzip  16.9  kB
dist/assets/index-*.js                 440    kB │ gzip 128    kB   ← app (demo + live UI)
dist/assets/backend-*.js                 4.4  kB                    ← loaded only in live mode
dist/assets/authService/storageService/messagesService-*.js (~7 kB)  ← loaded only in live mode
dist/assets/firebase-*.js              535    kB │ gzip 126    kB   ← loaded only in live mode
```
Vite still warns that the Firebase chunk exceeds 500 kB. That chunk is only downloaded in live mode. Before this work, Firebase sat inside the single 733 kB main bundle.

### Automated browser test: 104/104 checks passed, 0 console or page errors
Run with Playwright and headless Chromium against the **production build** (`vite preview`), in demo mode.

| Area | Checks |
|---|---|
| Navigation | All 10 routes render at desktop size; sidebar has 10 destinations; on phones, the bottom nav shows and the sidebar hides; the More sheet navigates; **no horizontal overflow on any of 18 phone routes (390×844)** |
| Messaging | Send text; typing indicator; simulated reply; read receipt; reaction; edit; reply with quote; delete with confirmation; image attachment with preview tray and progress; audio attachment; non-media file rejected with a clear message; in-conversation search; global message search; conversation info; create a group (system line and 3 members); full-screen chat on phones and the back button |
| Media sharing | Share sheet; preview and file details; custom audience picker; progress screen; Moment shared, then **View** opens the archive; **cancel upload**; audio shared to a community |
| Filter Studio | 10 real thumbnails; **each of the 10 filters changes pixels**; **all 10 outputs differ from each other**; intensity 0 matches the original; intensity 50 falls between 0 and 100; before/after split; export (1200×900 JPEG); **Save to device downloads a .jpg**; share-to-Moments opens the composer; no overflow on phones |
| Moments | Story viewer, next, private reply, reaction toggle, archive shows expired Moments |
| Flames | Cards, 14-day history, Burned out filter |
| Communities | Create (you become owner); text post; add channel; add Twitch link; join a public community; member role controls; join requests visible to the owner; request to join a private community |
| Friends | Accept request, search and add, remove-friend confirmation |
| Notifications | Mark all read, clear all with confirmation |
| Settings | Theme and accent switching; profile save shows in the sidebar; privacy switch; all sections open |
| Accessibility | First Tab focuses the skip link; arrow keys move between tabs |
| Auth | Sign out returns to the sign-in screen |
| PWA | Service worker registers; manifest icons present; **reloading while offline opens the app shell from the cache** |

Bugs this test found, all fixed before the final run:
1. **Overlays survived navigation.** The share sheet stayed open over other pages, and the page-change focus jump stopped Escape from closing it. Fixed: Escape now closes the top modal wherever focus is, overlays close on navigation, and the page doesn't take focus while a modal is open.
2. **Format aliases were rejected.** Fixed with normalization (see §2).
3. **A finishing upload could clear a newly attached file.** Fixed.
4. **The desktop filter grid overflowed its panel.** Fixed.

### Not executed
- **Live Firebase mode.** There is no `.env.local` in this environment. The live code compiles against Bob's adapter types but **has not been run against a real Firebase project**.
- **Security rules tests** (`npm run test:rules`). These need the Firebase emulator (and Java); they're backend scope and weren't run.
- **Real devices.** Not tested on a physical Android phone, iPhone or tablet. Phone layout was checked with 390×844 emulation; PWA install was checked by manifest and service worker registration only.
- **Screen readers.** No manual NVDA or TalkBack pass.

---

## 6. Known limitations

- In demo mode, data lives in memory and resets when you sign out or reload. Theme, privacy and notification preferences and the demo profile are kept in `localStorage`.
- In live mode, Moments, flames, communities, notifications, groups, message edit and delete, cover images and the privacy and notification settings run locally with demo data and are labelled that way. Actions that a live data refresh would undo are disabled with an explanation: edit and delete messages, groups, remove friend, cancel friend request, and leave a live conversation.
- **Cancelling** a live upload stops the app from waiting, but the transfer keeps going in the background because the adapter has no cancel option (see §7).
- Filter Studio exports are capped at 3072px on the long side to keep memory safe on phones. HEIC photos from iPhones aren't accepted (they aren't on the backend allowlist either). No video filters, as specified.
- The demo's other people, counts and replies are illustrative.
- Fonts load from Google Fonts. When offline, the app falls back to system fonts.
- Push notifications are not implemented (they need Firebase Cloud Messaging); notifications are in-app only.

---

## 7. Missing backend contracts (for IBM Bob)

Each item below is written as a typed method in `ProposedBackendExtensions` (`src/models.ts`). The UI already implements every one against local demo state; connecting them means adding the method to `BackendAdapter` and changing the matching store action in `src/state/store.tsx`.

### 7.1 Functions that exist in your services but not on `BackendAdapter`
These are used in live mode through `loadLiveExtras()` in `src/services/adapter.ts`. Please move them onto the adapter:
- `findUsersByUsername(prefix)` → `searchUsers(query)`
- `uploadAvatar(file, options)`
- `markMessagesDelivered(conversationId, messages)`
- `uploadMomentMedia(file, options)`. It isn't used yet because Moments have no Firestore contract.

### 7.2 Missing operations
- **Users:** `searchUsers`, `setPresence(status)` (supporting away and busy as well as online and offline), `onPresenceChanged`, `updateCoverImage`.
- **Friends:** `listOutgoingFriendRequests`, `cancelFriendRequest`, `removeFriend`.
- **Messaging:**
  - `editMessage`, `deleteMessage`. These also need new message update rules: the current rules only allow reaction or status changes.
  - `createGroupConversation`, `updateGroupConversation`, `addGroupMembers`, `removeGroupMember`, `leaveConversation`. The current conversation rules require exactly 2 participants.
  - `searchMessages`, `onReadReceiptsChanged`.
- **Uploads:** `uploadMedia` needs a destination or conversation parameter and an `AbortSignal`. Right now `backend.uploadMedia` passes the user's uid as the conversation id, so files land at `media/{uid}/{uid}/…`.
- **Nexus Moments:** `publishMoment`, `onMomentsFeedChanged`, `listMyMomentArchive`, `markMomentViewed`, `reactToMoment`, `replyToMoment`, `deleteMoment`, plus server-side 24-hour expiry.
- **Legend Flames:** `onFlamesChanged`, `getFlameHistory`. Contributions should be validated by a trusted trigger; the client only shows a "pending" state.
- **Communities:**
  - `listCommunities`, `createCommunity`, `updateCommunity`, `deleteCommunity`.
  - `joinCommunity`, `requestToJoinCommunity`, `leaveCommunity`.
  - `inviteToCommunity`, `respondToCommunityInvite`.
  - `setCommunityRole`, `removeCommunityMember`.
  - `addCommunityChannel`, `onCommunityPostsChanged`, `createCommunityPost`, `deleteCommunityPost`.
- **Notifications:** `onNotificationsChanged`, `markNotificationRead`, `markAllNotificationsRead`, `clearNotifications`, plus FCM for push.
- **Settings:** `getSettings`, `updateSettings`, covering privacy enforcement, Moment defaults and notification preferences.

### 7.3 Fields the UI uses that the contract types lack
- **`Message`:** `editedAt`, `deletedAt`, attachment details (`name`, `size`, `mime`), `momentReply` (in live mode, Moment replies are currently sent as plain text), `readBy` for groups.
- **`Conversation`:** `kind` (direct or group), `name`, `description`, `adminIds`, `muted`.
- **`Moment`:** `reactions`, `viewerIds`, `mediaName`.
- **`Flame`:** `history`, `bestStreak`, `startedAt`, and a pending-validation flag.
- **`Community`:** `privacy`, `category`, channel details (kind and description), `streamLinks`, `rules`, `joinRequests`, `pendingInvites`. The `'moderator'` role was added to `CommunityRole`, but the rules don't enforce any roles yet.

### 7.4 Rule observations worth a look (not changed by the frontend)
1. **`firestore.rules`, Moments read rule:** an audience of `'selected'` falls through to `true`, which means **any signed-in user can read custom-audience Moments**. It should check `request.auth.uid in resource.data.selectedUids`.
2. **Storage MIME allowlist:** consider accepting the common aliases too (`audio/x-wav`, `audio/x-m4a`, `audio/mp3`, `image/jpg`), or rely on the client normalization. HEIC is currently rejected.
3. **Flames update rule:** it still lets a client add 1 to a streak. The frontend never does, but a Cloud Function should own all streak writes.

---

## 8. Remaining integration work (suggested order)

1. Create `.env.local` with the Legends Hangout Firebase keys and run `npm run dev`. Live mode switches on automatically. Check sign-in, friends, direct messages, reactions, typing and uploads against the emulator or a test project.
2. Move the §7.1 functions onto `BackendAdapter` and replace `loadLiveExtras()`.
3. Add the messaging extensions (edit, delete, groups, read-receipt listener, upload destination and cancel), then set `caps` in `store.tsx` to `true` for live mode.
4. Add the Moments contract, then switch `publishMoment` and the other Moment actions in the store from local to the adapter.
5. Add flames (read-only on the client), communities, notifications and settings in the same way.
6. Remove the "Demo data" badges on each feature as it goes live. They're all `DemoBadge` instances, so they're easy to find.
7. Test on real Android and iOS devices, including installing the PWA.

---

## 9. Running the frontend

```bash
npm install          # or pnpm install
npm run dev          # http://localhost:5173 — demo mode when no .env.local exists
npm run build        # tsc -b && vite build
npm run preview      # serve the production build (the service worker runs here)
```
- Set `VITE_DEMO_MODE=true` to force demo mode even when Firebase keys are present.
- On this machine, Node.js is installed at `C:\Program Files\nodejs` but isn't on the Git Bash `PATH`. Add it to `PATH`, or run commands from PowerShell or Command Prompt.
