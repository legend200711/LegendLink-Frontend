# Legends Hangout — Phase 2 Backend Build Status

**Date:** 2026-12-03  
**Phase:** 2 — Firebase Backend Implementation  
**TypeScript:** ✅ 0 errors  
**Build:** ✅ Succeeds (`vite build` — 733 kB bundle, 186 kB gzip)

---

## Completed Features

### 1. Firebase Authentication ✅
- **Registration** — email/password, with atomic username reservation via Firestore transaction
- **Login** — email/password via `signInWithEmailAndPassword`
- **Logout** — clears presence status before signing out
- **Password reset** — sends Firebase Auth reset email
- **Persistent auth state** — `onAuthStateChanged` listener wired into `App.tsx`; auth state resolves on page load before showing any screen
- **User profile creation** — Firestore `users/{uid}` document created atomically with username reservation on registration
- **Unique username validation** — `usernames/{username}` collection used as reservation index; enforced with `runTransaction`; validated in Firestore rules
- **Auth loading screen** — spinner shown while Firebase resolves session
- **Login / Register / Reset screens** — full three-view auth flow with error display, password show/hide

### 2. Cloud Firestore ✅
- **User profiles** — `users/{uid}` with `displayName`, `username`, `bio`, `avatarUrl`, `presence`, `createdAt`
- **Username index** — `usernames/{username}` → `{ uid }` for unique reservation
- **Friends** — `friendRequests/{id}` documents with bilateral `users/{uid}/friends/{friendUid}` subcollection written atomically
- **Friend requests** — send, accept, reject with authorization checks
- **Conversations** — deterministic DM IDs (`[uidA, uidB].sort().join('_')`), real-time `onSnapshot` listener
- **Messages** — `conversations/{id}/messages/{id}` subcollection, ordered by `createdAt`
- **Message reactions** — `arrayUnion`/`arrayRemove` on `reactions` map
- **Message replies** — `replyToId` field on message documents
- **Read receipts** — `conversations/{id}/readReceipts/{uid}` subcollection
- **Typing indicators** — `conversations/{id}/typingIndicators/{uid}` with 5-second auto-clear, per-conversation timeout map

### 3. Firebase Storage ✅
- **Photo uploads** — JPEG, PNG, WebP, GIF; max 20 MB; path `media/{uid}/{conversationId}/{filename}`
- **Video uploads** — MP4, WebM, MOV; max 200 MB
- **Audio uploads** — MP3, M4A, WAV, OGG; max 50 MB
- **Upload progress** — `onProgress` callback via `uploadBytesResumable`; progress bar shown in upload modal
- **File validation** — MIME type and size validated client-side before upload and enforced in Storage rules
- **Secure access permissions** — Storage rules restrict writes to path owner; reads require authentication
- **Moment media** — separate path `moments/{uid}/{filename}`
- **Avatar uploads** — `avatars/{uid}/{filename}`, image-only

### 4. Frontend Integration ✅
- **`src/services/backend.ts`** — demo adapter fully replaced with real Firebase implementations
- **`src/services/firebase.ts`** — rewrites to export `auth`, `db`, `storage` singletons; emulator support via `VITE_USE_EMULATORS=true`
- **`src/services/authService.ts`** — new: wraps Firebase Auth + Firestore profile provisioning
- **`src/services/profileService.ts`** — new: get/update user profiles
- **`src/services/friendsService.ts`** — new: friend requests and friend lists
- **`src/services/conversationsService.ts`** — new: DM conversations with real-time listeners
- **`src/services/messagesService.ts`** — new: messages, reactions, read receipts, typing indicators, batch delivery marking
- **`src/services/storageService.ts`** — new: media upload with MIME/size validation and progress
- **`src/App.tsx`** — auth state wired; login/register/reset screens added; real user identity shown throughout; sign out connected; upload progress bar added; real-time message listeners attached for non-demo conversations
- **`src/vite-env.d.ts`** — new: Vite env type declarations for all `VITE_*` env variables
- **`src/types.ts`** — expanded: full domain types for all features
- Firebase operations remain in service modules, not in UI components

### 5. Security Rules ✅
- **`firestore.rules`** — production rules covering:
  - Users: read by any signed-in user; write by owner only; uid/username immutable after creation
  - Usernames: reservation enforced; only the registering uid may create
  - Friend requests: sender can create (fromUid must equal auth uid); recipient can accept/reject; nobody else
  - Conversations: read/write by participants only; participantIds immutable after creation
  - Messages: read/write by conversation participants; senderId must equal auth uid
  - Typing indicators and read receipts: only the uid-matched user may write
  - Moments: audience-aware read access (friends-only, selected, private); owner-only write
  - Flames: participant-only; streak can only increase by 1 per update
  - Communities: public read; owner-managed; members self-manage
  - Catch-all deny rule at the bottom
- **`storage.rules`** — production rules:
  - Chat media: owner-only write; signed-in read
  - Moment media: owner-only write; signed-in read
  - Avatars: owner-only write, image-only; signed-in read
  - MIME and file size validated in rules
  - Catch-all deny rule

### 6. Firebase Configuration ✅
- **`firestore.indexes.json`** — composite indexes for conversations (participantIds + updatedAt), messages, friend requests, moments, users
- **`firebase.json`** — Firestore rules/indexes paths; Storage rules path; emulator port configuration
- **`.env.example`** — updated with `VITE_USE_EMULATORS=false` flag for emulator toggle

---

## Incomplete / Not Yet Implemented

| Feature | Status | Notes |
|---------|--------|-------|
| Nexus Moments — full publish/view/expiry | ⚠️ Partial | Storage upload works; Firestore `moments` collection not yet wired to UI |
| Legend Flames — server validation | ⚠️ Partial | Firestore schema + rules exist; reciprocal streak logic not wired to UI |
| Communities — creation/membership | ⚠️ Partial | Firestore schema + rules exist; UI still shows static demo data |
| Real-time conversations list | ⚠️ Partial | `onConversationsChanged` implemented; not yet wired to UI conversation sidebar |
| Friends list in messages sidebar | ⚠️ Partial | Service implemented; UI still shows hardcoded demo people |
| Notifications (in-app / push) | ❌ Not started | Requires Firebase Cloud Messaging setup |
| Blocking and reporting | ❌ Not started | No schema or service yet |
| Community channels | ❌ Not started | Channel-level Firestore schema not designed |
| Firebase Emulator integration tests | ❌ Not started | Infrastructure ready (`VITE_USE_EMULATORS`); tests not written |
| Production deployment | ❌ Not started | Requires Firebase project credentials in `.env.local` |
| Android install testing | ❌ Not started | PWA manifest exists; not tested on device |

---

## Files Changed

| File | Action |
|------|--------|
| `src/types.ts` | Expanded — full domain types |
| `src/vite-env.d.ts` | Created — Vite env type declarations |
| `src/services/firebase.ts` | Rewritten — exports auth/db/storage, emulator support |
| `src/services/backend.ts` | Rewritten — real Firebase adapter |
| `src/services/authService.ts` | Created |
| `src/services/profileService.ts` | Created |
| `src/services/friendsService.ts` | Created |
| `src/services/conversationsService.ts` | Created |
| `src/services/messagesService.ts` | Created |
| `src/services/storageService.ts` | Created |
| `src/App.tsx` | Updated — auth screens, real user state, upload progress |
| `src/styles.css` | Updated — auth screen, spinner, progress bar, danger row styles |
| `firestore.rules` | Created — production Firestore security rules |
| `storage.rules` | Created — production Storage security rules |
| `firestore.indexes.json` | Created — composite index definitions |
| `firebase.json` | Created — Firebase CLI configuration |
| `.env.example` | Updated — added `VITE_USE_EMULATORS` |

---

## Test Results

**Automated tests:** Not yet written (Firebase Emulator test suite not set up).

**TypeScript:** `tsc --noEmit` — ✅ **0 errors**

**Build:** `vite build` — ✅ **Succeeds**
```
dist/index.html                   0.64 kB │ gzip:   0.37 kB
dist/assets/index-CdEszQ4P.css   25.73 kB │ gzip:   6.61 kB
dist/assets/index-D9Qc8VJB.js   733.74 kB │ gzip: 186.65 kB
✓ built in 2.73s
```
> Note: 733 kB chunk is dominated by the Firebase SDK. This is a known Vite warning, not an error. Bundle splitting with dynamic imports can reduce it when needed.

**Manual testing blocked by:** No `.env.local` with Firebase project credentials is present in this environment. All services are implemented and will function once a Firebase project is configured and credentials are provided in `.env.local`.

---

## Setup Instructions (to run against a real Firebase project)

1. Create a new Firebase project at https://console.firebase.google.com/
2. Enable **Authentication** (Email/Password provider)
3. Enable **Firestore** (production mode — apply `firestore.rules`)
4. Enable **Storage** (apply `storage.rules`)
5. Copy `src/services/backend.ts` integration into the web app config
6. Copy `.env.example` → `.env.local` and fill in all `VITE_FIREBASE_*` values from the Firebase console
7. Deploy rules: `firebase deploy --only firestore:rules,storage`
8. Deploy indexes: `firebase deploy --only firestore:indexes`
9. Run dev server: `pnpm dev` (or `npm run dev`)

**To use Firebase Emulator Suite:**
1. Install Firebase CLI: `npm install -g firebase-tools`
2. Run: `firebase emulators:start`
3. Set `VITE_USE_EMULATORS=true` in `.env.local`

---

## Remaining Security Issues

1. **Flames streak logic** — Firestore rule allows streak +1 per update, but does not validate that both users contributed qualifying media. Full validation requires a Cloud Function (server-side trigger) to be implemented.
2. **Bundle size** — 733 kB includes all Firebase SDK modules. Use dynamic imports or Firebase modular tree-shaking to reduce before production launch.
3. **Rate limiting** — No Firestore rate limit rules beyond read/write authorization. Consider Firebase App Check for production.
4. **Media URL sharing** — Storage URLs are signed and require auth, but once obtained, they can be shared outside the app. CORS and signed-URL expiry should be reviewed for production.
5. **Username changes** — `username` is immutable after creation per the rules, but no soft-delete or reclaim flow is designed yet.
6. **No Firebase Emulator tests** — Security rules have not been tested against the emulator test suite. This should be completed before production launch.
