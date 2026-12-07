# Legends Hangout — Audio, Video & Live Group Calling

## Architecture audit and implementation plan (for owner approval)

**Status:** Proposal only. No code, rules, Workers or paid services have been changed or deployed.
**Date:** 2026-12-07

---

## 1. What exists today (audit)

| Area | Finding | Relevance to calling |
|---|---|---|
| App | React 18 + TypeScript + Vite PWA, hash router, single store (`src/state/store.tsx`), demo/live adapters | Calls slot in as a new `src/features/calls/` module, like `features/flames` |
| Hosting | Static build on GitHub Pages / Cloudflare Pages | No app server. Anything secret (SFU keys, TURN keys) must live in a Worker |
| Backend | Firebase project `legend2000007`: Auth, Firestore, Storage. **No Cloud Functions.** All enforcement is in `firestore.rules` | Call authorization must be enforced by Firestore rules + a Worker, not by Functions |
| Workers | `workers/media` (Cloudflare, Free plan) already verifies Firebase ID tokens against Google's JWKS | Same pattern reused for a new, separate `workers/calls` Worker. The media Worker is not touched |
| Friends | `users/{uid}/friends/{friendUid}`, written in a batch when a `friendRequests` doc is accepted; live list via `liveHangout.ts` `onFriendsChanged` → `state.friendIds` | Source of eligible invitees |
| Blocking | `users/{uid}/blocked/{blockedUid}` | Blocked users must not be able to call or invite |
| Messaging | `conversations/{id}` (direct and group), `ChatView.tsx` header `.chat-actions` | Audio/video buttons go into `.chat-actions` |
| Notifications | Live: `users/{uid}/notifications/{id}` (create by any signed-in sender as themselves; read by owner). No push (no FCM) | Call invites/missed/declined/ended reuse this collection with new kinds |
| Presence | `users/{uid}.presence` + `lastSeenAt` heartbeat | Used for the "unavailable" status in the Add Friends picker |
| Design tokens | `--midnight #050914`, `--navy #081426`, `--electric #087BFF`, `--neon-blue #00A6FF`, `--neon-green #39FF88` in `src/styles.css` | Call screens use these tokens only; no global style changes |
| README | "Voice and video calls are intentionally left out of the first release" | Will be updated when calling ships |

### ⚠️ Security finding that blocks "friend-only" calling

The current rule for `users/{uid}/friends/{friendUid}` allows a write when `request.auth.uid == uid || request.auth.uid == friendUid`.
That means **any signed-in user can add themselves to anyone's friend list** (and to their own) without an accepted friend request.
A rules check like "inviter and invitee are friends" can therefore be bypassed today. The same hole affects friends-only posts and Moments.

**Proposed fix (needs your approval because it touches the existing Friends system):** a friend document may only be *created* when it carries the `requestId` of a `friendRequests` doc that is `accepted` in the same batch (checked with `getAfter`) and whose `fromUid`/`toUid` match the pair. Existing friend documents keep working; unfriending (delete) is unchanged. `friendsService.respondToFriendRequest` adds `requestId` to the two docs it writes — a one-line change.

---

## 2. Recommended architecture

```
 Browser (React PWA)                         Cloudflare                       Firebase
 ┌──────────────────────┐   HTTPS + ID token  ┌──────────────────────┐        ┌──────────────────────┐
 │ CallProvider         │ ──────────────────▶ │ workers/calls        │──REST─▶│ Firestore (rules)    │
 │  · callService (FS)  │                     │  · verify ID token   │ (user's│  calls/{id}          │
 │  · sfuClient         │                     │  · check membership  │  token)│  calls/{id}/parts/*  │
 │  · media / devices   │                     │  · mint TURN creds   │        │  users/*/incoming…   │
 └──────────┬───────────┘                     │  · proxy SFU API     │        │  users/*/callHistory │
            │ WebRTC (DTLS-SRTP, encrypted)   └──────────┬───────────┘        └──────────▲───────────┘
            ▼                                            │ app secret                    │ listeners
 ┌──────────────────────────────────────────────────────▼─┐                              │
 │ Cloudflare Realtime SFU  +  Cloudflare TURN (anycast)  │      invitations, membership, │
 └────────────────────────────────────────────────────────┘      status, track directory ─┘
```

### Why an SFU for every call, including one-to-one

The defining feature is "start with one friend, add more into the *same* call". If 1:1 calls were peer-to-peer, adding a third person would mean migrating a live call from P2P to an SFU mid-conversation, with an audible drop. Routing every call through the SFU from the start means:

- Adding friends is just "another participant publishes and subscribes" — no renegotiation for existing people.
- Each phone uploads its audio/video **once**, regardless of group size (a mesh needs N−1 uploads and collapses on mobile beyond ~4 people).
- One code path to build and test.

Cost of this choice: 1:1 calls also consume SFU egress (see §6). It is small.

### A note on "SDP and ICE through Firebase"

With an SFU, each browser negotiates SDP/ICE **with the SFU**, not with the other people, so there is no peer-to-peer offer/answer to relay through Firestore. In this design:

- **Firestore** carries invitations, participant membership, call status, mute/camera state, heartbeats, termination, and the *track directory* (which SFU tracks each participant publishes).
- **SDP** goes browser → `workers/calls` → SFU API over HTTPS, after the Worker has checked the caller's ID token and their Firestore membership. ICE is handled by the SFU (ICE-lite) plus TURN.
- **Audio/video never touch Firestore or the Worker.**

If you specifically want SDP relayed through Firestore, that only exists in a P2P/mesh design, which the brief rules out for groups.

### Media infrastructure options (choose one)

| Option | What it is | Monthly cost | Pros | Cons |
|---|---|---|---|---|
| **A. Cloudflare Realtime SFU + TURN (recommended)** | Managed, anycast SFU and TURN; pay-as-you-go | **$0 for the first 1,000 GB egress/month (SFU + TURN share one pool), then $0.05/GB.** Ingress and STUN are free | You already run a Cloudflare Worker; no server to operate; global edge; short-lived TURN credentials via API | Lower-level API: room bookkeeping, active speaker and layouts are built by us (in Firestore + client). A paid service beyond the free tier → **needs your approval**; may require a payment method on the Cloudflare account |
| B. Self-hosted LiveKit (open source) on a VPS | You run LiveKit server + its built-in TURN on one VM | ~$5–25/month fixed VM, plus bandwidth overage depending on host | Full control, rooms/active speaker/simulcast built-in, predictable cost | You operate a server (updates, TLS, monitoring, uptime); one region unless you pay for more |
| C. LiveKit Cloud | Managed LiveKit | Free "Build" plan with hard caps (allowances change — check livekit.com/pricing), paid tiers above | Most features out of the box | Third-party paid service with hard caps on free tier; another vendor holding call metadata |

Mesh-only P2P is not offered as an option for groups, per the brief.

---

## 3. Firestore data model (new collections only)

```
callConfig/default                     read: signed-in; write: nobody (console only)
  maxParticipants: 8                   ← the configurable limit (no hardcoded cap in code)
  ringTimeoutSec: 45
  heartbeatSec: 30

calls/{callId}                         read: members only
  hostUid, createdBy, type: 'audio'|'video',
  status: 'ringing'|'active'|'ended', endedBy?, endReason?,
  memberIds: string[]                  ← everyone invited or joined (for rules `in` checks)
  joinedCount: number                  ← enforced ≤ maxParticipants by rules
  maxParticipants: number              ← copied from callConfig at create, rules verify
  sourceConversationId?                ← the DM it started from (optional; no group chat needed)
  createdAt, startedAt?, endedAt?, expireAt (TTL)

calls/{callId}/participants/{uid}      read: members; write: see rules below
  uid, invitedBy, state: 'invited'|'joined'|'left'|'declined'|'missed'|'removed',
  invitedAt, joinedAt?, leftAt?, mic: bool, cam: bool, speaking?: bool,
  sfuSessionId?, tracks: { audio?: string, video?: string }, heartbeatAt

users/{uid}/incomingCalls/{callId}     read/delete: owner; create: an inviter who passes the friend checks
  callId, fromUid, type, createdAt     ← drives the ringing screen

users/{uid}/callHistory/{callId}       read/write: owner only (written by the owner's client when they leave)
  hostUid, participantIds, type, startedAt, endedAt, durationSec, outcome: 'completed'|'missed'|'declined'
```

No audio, video, recordings or transcripts are stored anywhere.

### Rules (server-side enforcement, no Cloud Functions needed)

- **Create call:** signed in; `hostUid == auth.uid`; `memberIds == [auth.uid]`; `maxParticipants == get(callConfig/default).maxParticipants`.
- **Invite friend X** (batch: participant doc + `memberIds` add + `incomingCalls` doc + notification):
  - inviter is a `joined` participant of the call and the call is not `ended`;
  - `users/{inviter}/friends/{X}` **and** `users/{X}/friends/{inviter}` exist (mutual), and the friend-rule fix from §1 is in place;
  - X has not blocked the inviter (`users/{X}/blocked/{inviter}` absent);
  - X's participant doc does not already exist in an active state → **no duplicate invitations**;
  - `memberIds` size stays within a sane bound (e.g. 3× maxParticipants) to stop invite spam.
- **Join:** only the invited user, only their own participant doc, only from `invited`; the same batch increments `calls.joinedCount` by exactly 1 and the rule checks `joinedCount <= maxParticipants` (two simultaneous joins for the last slot: one write is rejected by the rules, the client shows "This call is full").
- **Leave:** own doc only; decrements `joinedCount` by exactly 1.
- **End for everyone:** host only; sets `status: 'ended'`.
- **Guessing a call ID gives nothing:** reads require being in `memberIds`, and the Worker refuses SFU access unless the participant doc is `joined`.

### Host leaving

If the host leaves without "End for everyone", the call continues. The longest-joined remaining participant becomes host (rule: a joined participant may set `hostUid` to themselves only when the current host's state is `left`). Only the host sees "End call for everyone".

### Abandoned call cleanup (no Cloud Functions)

1. Each participant writes `heartbeatAt` every 30 s (configurable).
2. Clients treat a participant with a heartbeat older than 2 intervals as gone; any joined member may mark that participant `left` (rule: only when its heartbeat is stale).
3. The last client to leave sets `status: 'ended'`; a call with no fresh heartbeats is shown as ended.
4. A **Firestore TTL policy** on `calls.expireAt` (and the participants collection group) deletes leftover signaling documents after 24 h. TTL is configured once in the Firebase console.
5. SFU sessions close themselves when the peer connection drops.

---

## 4. `workers/calls` (new Cloudflare Worker)

Separate from `workers/media`. Secrets stored with `wrangler secret put`, never in the repo or the client bundle.

| Route | Purpose | Checks |
|---|---|---|
| `POST /turn` | Returns short-lived TURN credentials (TTL ≈ 1 hour) from Cloudflare's TURN key API | Valid Firebase ID token |
| `POST /sfu/session` | Creates an SFU session for the caller in call `callId` | ID token; Firestore REST read of `calls/{callId}/participants/{uid}` **using the caller's own ID token** (so Firestore rules decide); state must be `joined` |
| `POST /sfu/:session/tracks/new` | Publish local tracks / subscribe to remote tracks | Session belongs to caller (matches their participant doc); remote tracks requested belong to `joined` participants of the same call |
| `PUT /sfu/:session/renegotiate`, `PUT /sfu/:session/tracks/close` | Renegotiation, unpublish (camera off, switching) | Same |

Because the Worker reads Firestore with the user's token, it needs **no Firebase service account**. CORS is limited to the app's origins, as in the media Worker.

---

## 5. Client design

### New module `src/features/calls/`

| File | Responsibility |
|---|---|
| `callService.ts` | Firestore: create call, invite, accept, decline, join, leave, end, heartbeat, listeners, history |
| `sfuClient.ts` | One `RTCPeerConnection` per user to the SFU; publish/unpublish; subscribe to others' tracks; ICE restart on network change |
| `media.ts` | `getUserMedia` (requested only when you start or accept a call), front/rear camera via `facingMode` + `replaceTrack`, camera on/off without leaving, audio→video upgrade, output device (`setSinkId`) where supported |
| `speaking.ts` | Active-speaker detection with Web Audio level metering (local + remote) |
| `CallProvider.tsx` | Call state machine: Calling → Ringing → Connecting → Connected → Reconnecting → Ended / Missed / Declined; duration timer; survives navigation |
| `IncomingCall.tsx` | Full-screen ringing overlay with Accept (audio/video) / Decline |
| `CallScreen.tsx` | Audio layout (avatars, speaking ring, mute badges, timer) and responsive video grid (1, 2, 2×2, 3×3, speaker + strip on phones); avatar when camera is off |
| `AddFriendsSheet.tsx` | Multi-select of accepted friends (from `state.friendIds`), with "In call", "Invited", "Ringing", "Declined", "Offline", "Blocked" and "Call is full" states |
| `ParticipantList.tsx`, `CallControls.tsx` | Participant list; mute, camera, flip camera, speaker, Add Friends, Leave, End for everyone (host) |
| `CallHistory.tsx` | Calls list: caller, participants, type, date/time, duration, missed/completed |
| `MiniCallBar.tsx` | Small "return to call" bar while browsing the rest of the app |
| `calls.css` | Scoped styles using the existing tokens (midnight, navy, electric/neon blue, subtle neon-green speaking ring) |

### Reconnection
- `iceconnectionstatechange` / `connectionstatechange` → **Reconnecting** state, ICE restart via the Worker, fallback to a fresh SFU session and re-subscribe.
- `online`/`offline` browser events and heartbeat gaps drive the visible network indicator per participant.

### Notifications
New `NotificationKind`s: `call_incoming`, `call_invite`, `call_missed`, `call_declined`, `call_ended`, written to the existing `users/{uid}/notifications` and shown on the existing Notifications page.

**Limitation:** while the app is closed, nothing can ring, because the app has no push (FCM) today. Ringing works whenever the app or PWA is open (foreground or background tab). Closed-app ringing is an optional later phase (§8).

### Demo mode
Calls need live mode. In demo mode the buttons open a local preview (your own camera/mic plus simulated friends) so the screens can be reviewed without Firebase — or can simply be hidden. Your call.

---

## 6. Expected recurring costs

Rough media egress (Opus audio ≈ 40 kbps per stream; video ≈ 500 kbps for 1:1, ≈ 250 kbps per tile in a grid):

| Call | Egress per 30 minutes | Calls per month inside the 1,000 GB free pool |
|---|---|---|
| 1:1 audio | ≈ 18 MB | ≈ 55,000 |
| 1:1 video | ≈ 225 MB | ≈ 4,400 |
| 6-person audio | ≈ 270 MB | ≈ 3,700 |
| 6-person video | ≈ 1.7 GB | ≈ 590 |

Beyond the free pool: **$0.05 per GB** (e.g. 2,000 GB in a month ≈ $50). Estimates; real numbers depend on resolution and how long people keep cameras on.

| Item | Cost |
|---|---|
| Cloudflare Realtime SFU + TURN (option A) | $0 up to 1,000 GB/month, then $0.05/GB |
| `workers/calls` on Workers Free plan | $0 (100k requests/day; a call uses a handful) |
| Firestore (heartbeats + signaling) | ≈ 2 writes/participant/minute. On Blaze: fractions of a cent per call. On the free Spark plan the 20k writes/day quota allows ≈ 150 participant-hours of calls per day before other features feel it |
| Firestore TTL deletes | Billed as normal deletes (negligible) |
| Optional push (FCM) | $0 |

Nothing is enabled or billed until you approve.

---

## 7. Files to modify / add

**Modified (small, targeted):**
- `firestore.rules` — new `callConfig`, `calls`, `participants`, `incomingCalls`, `callHistory` rules; the friends-rule fix (§1, needs approval)
- `firestore.indexes.json` — index for call history ordering if needed
- `src/services/friendsService.ts` — add `requestId` to the two friend docs (only with the friends-rule fix)
- `src/pages/ChatView.tsx` — audio and video buttons in `.chat-actions` for direct chats (group chats get them too, optional)
- `src/App.tsx` — mount `CallProvider`, incoming-call overlay, mini call bar
- `src/lib/router.ts` — `/call/:id` and `/calls` routes
- `src/models.ts` — call types and new notification kinds
- `src/state/store.tsx` — map call notifications
- `src/pages/NotificationsPage.tsx` — render call notifications (accept from the notification)
- `src/pages/MessagesPage.tsx` — "Calls" history entry point
- `src/vite-env.d.ts`, `.env.example`, `.github/workflows/deploy-pages.yml` — `VITE_CALLS_API_URL` (public URL, not a secret)
- `README.md` — remove "calls left out", document calling

**New:** `src/features/calls/*` (above), `workers/calls/src/index.js`, `workers/calls/wrangler.toml`, `tests/calls.rules.test.ts`, `tests/calls.logic.test.ts`.

**Not touched:** feed, posts, Moments, Communities, Flame Points/rewards, profiles, media Worker, Firebase project settings, global styles.

---

## 8. Phased delivery

1. **Rules + data model + tests** — calls rules, friend-rule fix, emulator tests for every security case (non-friend, blocked, duplicate invite, guessed call ID, limit race, host-only end).
2. **Worker** — `workers/calls` with TURN + SFU proxy; deployed to a *staging* name only after your approval and secrets.
3. **1:1 audio and video** — buttons, ringing, states, mute, camera on/off, flip, audio→video, duration, history, notifications.
4. **Live group calling** — Add Friends sheet, invitations into the active call, grid/audio layouts, active speaker, participant list, host leave/end.
5. **Reconnection & cleanup** — ICE restart, stale participants, TTL.
6. *(Optional, later)* **Closed-app ringing** via Web Push: FCM + the Worker sending pushes, which requires storing a Firebase service-account key as a Worker secret.

---

## 9. Testing plan

| What | How | Where |
|---|---|---|
| Rules (12, 13, security cases) | Jest + Firebase emulator (`tests/calls.rules.test.ts`) | Automated, in this repo |
| State machine, limits, layout maths | Unit tests | Automated |
| Scenarios 1–11, 14 | Playwright with several browser contexts and Chromium fake camera/mic, against the staging Worker + SFU | Automated where the network allows; requires the staging Worker |
| 15 Android browser + installed PWA, 16 desktop, cross-network (mobile data ↔ home Wi-Fi), real "multiple people speaking" | Manual checklist on real devices | **You** — a cloud container cannot do this |
| 17 existing messaging | Typecheck, build, existing rules tests, Playwright smoke test of chat | Automated |

---

## 10. Decisions needed from you

1. **Media infrastructure:** A (Cloudflare Realtime, recommended), B (self-hosted LiveKit VPS) or C (LiveKit Cloud)?
2. **Friends-rule security fix** (§1): approve?
3. **Initial participant limit:** 8 (configurable in `callConfig/default`, raise after real-device testing)?
4. **Call history location:** a "Calls" tab on the Messages page?
5. **Demo mode:** local preview with simulated friends, or hide call buttons?
6. **Closed-app ringing (push):** later phase, or include now (needs a service-account secret on the Worker)?
7. **Calls from group chats:** also show the buttons there (inviting that group's members who are your friends)?
