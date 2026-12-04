# LEGENDLINK — COMMUNITY EXPERIENCE REDESIGN REPORT

**Branch:** `ccr-4ad76256-4phxmy` · **Date:** 2026-12-04

## Summary

Every community is now its own space inside LegendLink. Each one has:

- its own identity: icon, banner, welcome message
- a home screen and internal navigation
- categories and channels, members and events
- shared media, management screens, and role-based permissions

LegendLink itself is unchanged: it is still one messenger with five main destinations (Chats, Moments, Friends, Communities, Profile). Communities is one of them. Opening a community moves you into that community's space, and there is always an obvious way back.

Permissions are enforced by `firestore.rules`, not only hidden in the app. The tests include direct API calls made with real user tokens to prove it. Bob's `BackendAdapter` contract (`src/types.ts`) and `src/services/adapter.ts` are untouched. The community API this needs is written up as `ProposedBackendExtensions` in `src/models.ts`, and §7 lists what is still missing on the backend.

---

## 1. Navigation model

```
LegendLink (Chats · Moments · Friends · Communities · Profile)
└── Communities: directory (My communities · Discover · Invitations · Search · Create)
    └── Community space
        ├── Home
        ├── Channels ── category ── #channel (full conversation)
        ├── Events
        ├── Members
        ├── Shared media
        └── Community settings ── Profile · Members · Invitations · Roles · Categories · Channels · Permissions · General
```

| Route (hash) | Screen |
|---|---|
| `#/communities` | Directory: My communities |
| `#/communities/discover` · `/invitations` · `/new` | Discover · Invitations · Create dialog |
| `#/communities/{id}` | Community Home for members, a preview for everyone else |
| `#/communities/{id}/channels` | Categories and channels |
| `#/communities/{id}/channel/{channelId}` | One channel's conversation |
| `#/communities/{id}/members` · `/events` · `/media` | Members · Events · Shared media |
| `#/communities/{id}/settings[/{page}]` | Management. Pages: `profile`, `members`, `invitations`, `roles`, `categories`, `channels`, `permissions`, `general` |

Older links of the form `#/communities/{id}/{channel}` redirect to the new channel route. A non-member who opens a deep link lands on the community's preview.

---

## 2. Completed changes

### 2.1 Community directory
- **My communities:** sorted by latest activity. Each row shows a mention count or an unread dot, your role badge and the last message.
- **Discover:** cards with banner, icon, privacy, category, description, member count and owner, plus category filter chips. Communities you belong to or are invited to are not listed here.
- **Invitations:** accept or decline invitations, and withdraw your own join requests.
- **Search** across the directory, and **Create** (also at `#/communities/new`).
- **Create dialog:**
  - name, description, welcome message, category, privacy
  - icon, colour and banner style (CSS-drawn; no image files added)
  - a starting layout (Starter, Gaming, Creators, Minimal) with a preview of its categories
- **Previews for non-members:** banner, description, rules, upcoming events (public communities only) and stream links. Private communities show no member list and no member count. Channel names are never shown to non-members.

### 2.2 Entering and leaving a community
- Opening a community replaces the dashboard with the community's own layout. The main top bar and demo banner are hidden. On phones, the bottom tab bar is hidden too.
- Each community has its own sections: Home, Channels, Events, Members, Shared media, Community settings.
- **Ways back to LegendLink:**
  - Desktop: the ← button at the top of the community rail. The main app sidebar also stays visible in compact form.
  - Phone: the back button on Community Home.
- Leaving the space restores the normal LegendLink layout.

### 2.3 Community Home
- **Branding:** banner, large icon, privacy and category pills, your role.
- **Main column:** welcome message, the latest 3 posts from announcement channels, and recent activity (5 items).
- **Side column:**
  - featured channels (chosen in settings, max 4)
  - upcoming events (3)
  - members: total, online, staff, faces and owner
  - about: description, rules, stream links
- Shortcuts to Invite and Manage, shown only to roles that can use them.

### 2.4 Channel categories
- Owners and admins (or any role given **Manage categories and channels**) can create, rename, delete and reorder categories and channels.
- Channels can move between categories.
- **Categories collapse.** The state is remembered per device, and a collapsed category still shows the channel you are in. Hidden unread messages show as a dot on the category.
- **Channels reorder** with up and down controls in *Settings → Channels*. Categories reorder in *Settings → Channel categories*.
- **Private categories and channels:**
  - A category or channel can be limited to Moderators, Administrators or the Owner.
  - A channel is never more visible than its category.
  - Members below the limit never receive its name or messages: the server refuses them (see §3).
- **Channel types:** text, announcements, media, streams. Announcements default to admin-only posting.

### 2.5 Channel conversation
Every channel opens a full conversation view with its own history:

- **Header:** channel name and topic, search, notification bell, edit (for managers), member panel toggle.
- **Messages:** grouped by author and day, with a "New" divider at your last read position, role badges, and highlighted @mentions.
- **Actions:** replies with quotes, reactions, and media attachments (photo, video, audio) with progress and cancel. Streams channels also accept TikTok, Twitch and YouTube links.
- **Search:** with previous and next match.
- **Notification level per channel:** all, mentions only, or none, or follow the community default.
- **Member information:** who can see this channel, grouped by role.
- **Read-only channels:** if you can read but not post, the composer explains who can post.

### 2.6 Community management
Dedicated screens under **Community settings**:

| Screen | What it does | Who sees it |
|---|---|---|
| Community profile | Name, description, welcome message, category, icon, colour, banner, rules, featured channels, stream links | Edit community profile |
| Members | Approve or decline join requests; change roles; remove members | Manage members |
| Invitations | Invite friends; revoke pending invitations | Invite people or Manage members |
| Roles | What Owner, Administrator, Moderator and Member can each do, and who holds each role | Everyone |
| Channel categories | Create, rename, reorder, set visibility | Manage categories and channels |
| Channels | Create, edit, move, reorder, set who can see and post | Manage categories and channels |
| Permissions | Community-wide permission table, plus who can see and post in each channel | Administrators and the owner, or channel managers for the channel part |
| General | Privacy, notification default, leave or delete | Everyone (privacy needs an administrator) |

Screens you can't use are hidden. If you open one by link anyway, it explains why. Either way, the server refuses the action.

### 2.7 Mobile
- **Flow:** LegendLink → Communities → select community → Community Home → Channels → channel conversation. Every level has a back button: channel → channels → Home → LegendLink. Settings sub-pages go back to the settings index.
- **No permanent sidebars.** A full-screen section has a header, a scrollable strip of section links, and compact collapsible categories. The channel view is full screen. Members open as a sheet.
- **Switching communities:** tap the community name on Home.

### 2.8 Desktop
- **Layout, left to right:**
  - the main app sidebar (compact)
  - the community selector rail, with unread and mention badges, create and discover
  - category and channel navigation
  - the selected content
  - an optional member/details panel
- **Collapsing:** the channel navigation collapses and reopens. The member panel can be toggled; it docks at 1240 px and wider, and opens as a drawer from 720 to 1239 px. Both choices are remembered per device.
- Tested at 900, 1366 and 1520 px wide.

### 2.9 Architecture rules kept
- The five main destinations are unchanged, and the main navigation is not copied into communities.
- No public feed: a community is organised conversation in channels. The old posts feed was removed.
- `BackendAdapter` (`src/types.ts`) and `src/services/adapter.ts` are unchanged. Live communities run on Firestore through `src/services/liveCommunities.ts`, which existed before this work.
- Direct messages, authentication, media upload and the PWA (`sw.js`, manifest) are unchanged. I spot-checked them with screenshots and the production build.

---

## 3. Permissions and what the server enforces

**Roles** (rank): Owner 4 · Administrator 3 · Moderator 2 · Member 1 · non-member 0.

**Community permissions.** Each permission is granted to a minimum role, and roles above it have it too. These are the defaults:

| Permission | Default |
|---|---|
| Edit community profile | Administrators + |
| Manage categories and channels | Administrators + |
| Manage members | Administrators + |
| Invite people | Members |
| Create events | Moderators + |
| Moderate messages | Moderators + |
| Share media | Members |

**Channel level.** Each category has a "who can see" setting. Each channel has "who can see" and "who can post". A channel's effective visibility is the stricter of its own setting and its category's.

**Enforced by `firestore.rules`:**

- **Categories and channels:** readable only when their visibility is within your rank. Lists must be rank-bounded queries (`where('viewRank','<=',myRank)`), so the server can prove it.
- **Messages:**
  - Read only in channels you can see.
  - Post only where your rank meets the channel's posting rank, as yourself, with media only if you have Share media.
  - Edits are reactions only, your own only, and from the app's reaction set.
  - Delete your own messages, or lower-ranked members' messages with Moderate messages.
- **Members:**
  - You can always read your own row.
  - A public community's member list is visible to signed-in users. A private community's list is visible only to its members.
  - Join public communities directly. Private ones need an invitation or approval.
  - Roles change only below your own rank, and never to owner.
  - Removals only below your rank. The owner can't leave.
- **Community profile:**
  - Readable by signed-in users, so it can be discovered.
  - Edits need Edit community profile. Privacy and the permission table need an administrator or the owner.
  - Only the owner can delete.
- **Events:**
  - Private communities' events are visible to members only.
  - Creating needs Create events.
  - An RSVP can change only your own entry.
  - Edit or delete: the creator or an administrator.

The tests in §6 call the database API directly with each account's own token, so they prove these rules hold even if the app is bypassed.

---

## 4. Problems found and fixed by live testing

| Problem | Fix |
|---|---|
| After **Join**, the channel list failed ("Couldn't load channels") until reload. The listener reached the server before the new membership did, so the rules refused it. | Listeners now wait for your own join/create write to land. A refused listener retries a few times (`src/state/communityActions.ts`). |
| Any signed-in user could read a **private community's member list** through the API. The app hid it, but the server didn't. | Rules now limit private member lists to members. The live service lists members only where allowed. Non-members see no member count (`membersHidden`). |
| Any member could **change other people's reactions** through the API. | Rules now accept only your own uid, and only for the app's six reactions. The client checks the same set (`REACTION_EMOJI`). |

---

## 5. Files

**New**

| File | Purpose |
|---|---|
| `src/pages/communities/shared.tsx` | Shared pieces: icons, banners, role badges, rich text, popover, media query hook, space context, route helpers |
| `src/pages/communities/Directory.tsx` | Directory: My communities, Discover, Invitations, search, join buttons |
| `src/pages/communities/Preview.tsx` | Non-member preview |
| `src/pages/communities/Space.tsx` | The space shell: desktop rail, channel navigation, member panel, section header and strip, community switcher |
| `src/pages/communities/Home.tsx` | Community Home |
| `src/pages/communities/Channels.tsx` | Category and channel tree (navigation and list variants) |
| `src/pages/communities/ChannelView.tsx` | Channel conversation |
| `src/pages/communities/Members.tsx` | Members section and role-grouped lists |
| `src/pages/communities/Events.tsx` | Events and RSVPs |
| `src/pages/communities/Media.tsx` | Shared media gallery |
| `src/pages/communities/Settings.tsx` | All management screens |
| `src/pages/communities/editors.tsx` | Create-community, invite, category, channel and event dialogs |
| `src/lib/communityAccess.ts` | Roles, ranks, permissions, templates, reaction set (mirrors the rules) |
| `src/lib/spacePrefs.ts` | Per-device preferences: notification levels, read markers, collapsed categories, panels |
| `src/state/communityActions.ts` | Community actions for demo and live mode |
| `src/state/communitySelectors.ts` | Visible structure, unread counts, activity, events |
| `src/state/demoCommunities.ts` | Demo spaces: categories, channels, messages, events |
| `tests/e2e/communities.demo.e2e.cjs` | Demo-mode flow test (desktop and phone) |
| `tests/e2e/communities.live.e2e.cjs` | Live-mode test on the Firebase emulators, including direct API checks |
| `COMMUNITY_EXPERIENCE_REDESIGN_REPORT.md` | This report |

**Modified**

- **Rules and indexes:**
  - `firestore.rules`: community spaces, member-list privacy, own-reaction rule.
  - `firestore.indexes.json`: members `uid` collection-group index.
  - `tests/communities.rules.test.ts`: 29 tests.
- **Data layer:**
  - `src/services/liveCommunities.ts`: Firestore spaces, members, messages, events.
  - `src/models.ts`: space types and `ProposedBackendExtensions`.
  - `src/state/store.tsx`, `src/state/selectors.ts`, `src/state/demoSeed.ts`: community state moved to the new modules.
- **App shell and pages:**
  - `src/App.tsx`: passes route segments to Communities.
  - `src/pages/CommunitiesPage.tsx`: route dispatcher.
  - `src/components/Navigation.tsx`: Communities badge for invitations and mentions.
  - `src/components/ShareFlow.tsx`: shares media into community channels you can post in.
  - `src/pages/ProfilePage.tsx`: community list and recent activity use the new role labels and channel links.
- **Styles:** `src/styles.css` (community styles replaced).
- **Build output:** `dist/`, rebuilt with the live Firebase config from `.env.production`.

**Deleted**

- `src/pages/CommunityDetail.tsx` (old channel panel and posts feed).
- `src/pages/HomePage.tsx` (unused dashboard).

---

## 6. Tests

### 6.1 Requested tests

| Requested test | Demo (desktop + phone) | Live (emulators, real accounts) |
|---|---|---|
| Create community | ✅ lands on the new Home with its own rail entry | ✅ Starter layout written to Firestore |
| Enter community | ✅ dedicated layout; top bar hidden | ✅ join, then enter |
| Return to LegendLink | ✅ rail ← and phone back; layout restored; Chats works | ✅ |
| Create categories | ✅ | ✅ appears for other members in real time |
| Create channels | ✅ name converted to a slug, placed in category, opens it | ✅ |
| Switch channels | ✅ URL and header follow; each channel keeps its own history | ✅ messages and replies in real time |
| Collapse categories | ✅ desktop and phone; persists after reload | — (UI only) |
| Manage members | ✅ approve request, change role, owner role protected | ✅ promote to moderator unlocks Staff without reload; private join approval |
| Change permissions | ✅ community permission saved; channel made private | ✅ channel made admin-only disappears for the moderator; member API writes refused |
| Mobile navigation | ✅ full-screen sections, back at every level, no sidebars, members sheet, tab bar hidden | — |
| Desktop navigation | ✅ channel list collapses, member panel toggles, hidden channel link redirects | ✅ |
| Community switching | ✅ rail (desktop) and switcher sheet (phone) | ✅ rail |

### 6.2 Suites

| Suite | Result |
|---|---|
| Type check (`tsc`) and production build (`pnpm build`) | ✅ pass. The 500 kB chunk-size warning was already there before this work. |
| Firestore rules: `tests/communities.rules.test.ts` | ✅ **29 / 29** |
| Firestore rules: `tests/firestore.rules.test.ts` | 48 / 49. The one failure, "participant B can react to participant A message", is in the **direct-message** rules. It failed before this work and those rules weren't touched. |
| Demo-mode flows: `tests/e2e/communities.demo.e2e.cjs` | ✅ **55 / 55** (desktop 1366×820 and iPhone 13), no page errors |
| Live-mode flows: `tests/e2e/communities.live.e2e.cjs` | ✅ **51 / 51**: three accounts on the Auth and Firestore emulators, including 20 direct API checks with each account's own token, and no page errors |
| Visual review | Screenshots of every community screen at 390, 900, 1366 and 1520 px, plus Chats, Moments, Friends, Profile and Notifications to check for regressions |

**How to run them:**

- **Rules:** `firebase emulators:exec --only firestore "NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.cjs tests/communities.rules.test.ts"`
  - The repo's Jest setup needs `@types/node` (`tsconfig.test.json` lists it), but it isn't installed. This was already the case before this work. Add it with `pnpm add -D @types/node`, or run Jest with ts-jest diagnostics turned off.
- **End-to-end:** the run steps are at the top of each `tests/e2e/*.cjs` file. They need the `playwright` package, which is not a project dependency.

<details>
<summary>Demo-mode checks (55)</summary>

- desktop: main app still has five primary destinations
- directory: My communities lists joined communities · Discover tab shows previews · Invitations tab lists the pending invite · search filters communities
- create community: lands on the new Community Home
- enter community: dedicated space layout (topbar hidden, own navigation) · community has its own rail entry
- create category: appears in the channel navigation
- create channel: names are slugged and placed under the category · opens the new channel conversation
- channel: message sends and shows in the conversation
- switch channels: header and URL follow the selection · other channel history is not shown · channel keeps its own history after switching back
- channel: reply quotes the original message · reaction is added · search highlights matches · notification preference is saved
- collapse category: aria-expanded=false and channels hidden · expand category again · state persists after reload
- reorder channels: move up changes the navigation order
- manage members: approving a join request adds the member · role change shows in the member list · admins cannot change the owner role
- change permissions: community permission saved · channel becomes private (lock shown)
- community switching (desktop rail)
- private channel hidden from a role below it (admin-room) · direct link to a hidden channel is redirected
- desktop: channel list collapses and reopens · member panel toggles
- events: owner can create an event · community home: upcoming event listed
- return to LegendLink: back to the directory, main layout restored · main app navigation still works (Chats)
- phone: bottom navigation has five destinations · Communities tab opens the directory · entering a community opens a full-screen section (tab bar hidden) · no permanent sidebars inside a community
- phone: channel opens as a dedicated conversation view · members open as a sheet · back from channel goes to the channel list · categories collapse on the channel list · back from channels goes to Community Home
- phone: community switching from the Home title · moderators get no channel-creation controls · moderator sees the staff category but not admin-room
- phone: back from Community Home returns to LegendLink (tab bar back) · owner creates a channel and lands in it · management screens open with a back button · back from a management screen returns to settings
- desktop and phone: no page errors

</details>

<details>
<summary>Live-mode checks (51)</summary>

- create community writes categories and channels (Starter layout) · owner sees the private Staff category · owner message is stored and shown
- second account discovers the public community · non-member gets a preview, no channel names · joining opens the community space
- member sees public channels · member does not see the Staff category or #moderators · member reads channel history · owner receives the member message in real time
- reactions from two members reach the author in real time
- announcement channel is read-only for members · direct link to a hidden channel redirects to the channel list
- API, as a member:
  - can read a public channel's messages, and can post the same message shape in #general-chat (both controls)
  - cannot read #moderators messages or the #moderators channel document
  - cannot post in announcements or #moderators
  - cannot promote themselves, change community permissions or create channels
- API, reactions:
  - cannot remove someone else's reaction, or react on someone else's behalf
  - can add their own reaction (control)
- API: owner can read #moderators (control)
- promotion to moderator reveals the Staff category without a reload · moderator reads staff-only history · API: moderator can now read #moderators
- owner creates a category and a channel in it · other members see the new channel in real time
- making #introductions admin-only hides it from the moderator
- moderator creates an event · event shows on the owner's Community Home
- API, private community:
  - a non-member reads no channels and cannot list its members
  - a public community's member list stays readable (control)
- private preview hides members and shows no member count
- join request is pending · API: a requester can read their own pending row but still cannot list the members
- approved member enters the private community · API: approved member can list the members · approved member sees the member list
- community switching via the rail · return to LegendLink restores the main layout · messaging destination still loads
- no page errors for each of the three accounts

</details>

---

## 7. Remaining backend integration requirements

The frontend runs on Firestore today (`src/services/liveCommunities.ts`). For Bob's backend to take over, these are needed. The method signatures are in `ProposedBackendExtensions` in `src/models.ts`.

1. **Community API on `BackendAdapter`:**
   - spaces, categories, channels (with reorder), channel messages, reactions, events and RSVPs
   - membership: join, request, invite, roles, removal
   - Nothing in the existing adapter covers community spaces, so the frontend talks to Firestore directly.
2. **Unread and mention counters per member.** In live mode, the app only knows a community's latest messages while that community is open, so badges on the rail and directory for other communities stay empty. A server-kept unread count and last-activity time per member and community is needed.
3. **Read markers and notification preferences stored on the server.** Both are per device today (`localStorage`). Push notifications for channel messages and @mentions are not delivered.
4. **Member counts and paginated member lists.** Counts come from reading the full member list, which won't scale to large communities. Non-members of private communities see no count. A server-kept `memberCount` on the community and a paginated members endpoint are needed.
5. **Server-side message search.** The client only searches the 200 most recent messages it has loaded in a channel.
6. **Deleting a community.** The client deletes subcollections in batches; if that's interrupted, orphaned documents can remain. Recommended: a Cloud Function or backend job that deletes recursively.
7. **Atomic reorder.** Reordering writes `position` values in small batches (8 writes each, within rule limits). A reorder endpoint would make it one atomic step.
8. **Ownership transfer and message editing are not supported.** The rules forbid changing `ownerUid` and allow only reaction updates on messages.
9. **Media in private channels.** Community uploads use the existing storage path `media/{uid}/community_{cid}/…`, which any signed-in user can read if they have the file URL. The URL is only stored in messages the rules protect, but the file itself isn't membership-checked. Recommended: a community media path with membership checks in Storage rules, or signed URLs from the media API.
10. **Reaction set.** The rules accept six reactions (👍 🔥 💙 😂 😮 🎉). Adding more means updating `firestore.rules` and `REACTION_EMOJI` together.
11. **Discoverable profiles.** Private communities' profiles (name, description, welcome message, rules) are discoverable by signed-in users by design. Channels, messages, events and member lists are not.
12. **Old posts.** The old `communities/{id}/posts` feed is no longer read or written. Existing posts, if any, stay in the database but are not shown.

---

## 8. Steps for the live site

1. Merge this branch into `main` (or keep GitHub Pages pointed at this branch).
2. In the Firebase console for `legend2000007`:
   - enable **Email/Password** sign-in
   - add `legend200711.github.io` to **Authorized domains**
   - create the Firestore database
   - enable Storage
3. Deploy the rules and indexes: `firebase deploy --only firestore`. The new rules are required for this version. The members `uid` collection-group index lets "My communities" include communities beyond the newest 100.
