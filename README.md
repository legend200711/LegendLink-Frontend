# Legends Hangout Frontend

**LEGENDS HANGOUT**
*Where Legends Connect.*

The independently built Legends Hangout web app: a mobile-first, installable Progressive Web App (React 18, TypeScript, Vite). It is separate from Shadow Nexus Social and does not use that project's Firebase resources.

> **Brand:** Legends Hangout (formerly LegendLink). Saved settings and demo sessions from the old `legendlink.*` storage keys are migrated automatically on first launch (`src/lib/storageKeys.ts`), and the service worker clears the old `legendlink-shell-*` caches. Two names are kept on purpose: the `legendlink-media` Cloudflare Worker and R2 bucket (already-sent media URLs point at the Worker, and R2 buckets cannot be renamed), and the `LegendLink-Frontend` GitHub repository name, which sets the GitHub Pages URL.

## Run locally

1. Install Node.js 20 or newer.
2. In this folder, run `npm install` (or `pnpm install`).
3. Run `npm run dev` and open the local URL that Vite prints.

| Command | What it does |
|---|---|
| `npm run dev` | Development server (also on your LAN, for phone testing) |
| `npm run build` | Type-check (`tsc -b`) and production build to `dist/` |
| `npm run preview` | Serve the production build. The offline service worker only runs here. |
| `npm run typecheck` | Type-check only |

## Deploy

Always publish the **built** `dist/` folder, never the repo root. The root `index.html` is Vite's source entry: it loads `/src/main.tsx`, which browsers can't run, so serving it shows a black screen.

- **GitHub Pages.** `.github/workflows/deploy-pages.yml` builds and deploys on every push to `main`. One-time setup: repo **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site is then at `https://<user>.github.io/LegendLink-Frontend/`.
- **Cloudflare Pages.** Build command `npm run build`, output directory `dist` (see `wrangler.toml`).

The build uses a relative base (`./`) and hash routing, so it works at a domain root or under a sub-path with no server rewrites.

## Media storage (Cloudflare R2)

In live mode, photo, video and audio uploads go to Cloudflare R2 through the Worker in `workers/media` whenever `VITE_MEDIA_API_URL` is set. The GitHub Pages build sets it to `https://legendlink-media.nthntjrn.workers.dev`. Without it, uploads use IBM Bob's Firebase Storage service, which is unchanged.

The Worker checks the uploader's Firebase ID token and enforces the `storage.rules` limits: images up to 20 MB, audio up to 50 MB, and video up to 100 MB (the Free-plan Worker request limit). It stores files in the `legendlink-media` bucket and serves them with range support. To redeploy it, run `npx wrangler@4.164.0 deploy` from `workers/media`.

## Notifications

While the app runs in the background it raises device notifications itself. When it is closed, calls and messages arrive through the push Worker in `workers/push`, at `VITE_PUSH_API_URL`. Setup and design: `docs/PUSH_SETUP.md`. Without the Worker, everything else works the same.

## Android app

`android/` is an installable Android app around the live site that rings like a phone. Setup and design: `docs/ANDROID_APP.md`.

## Demo mode and live mode

The app picks its mode automatically when it starts:

- **Demo mode.** Used when there is no `.env.local` with Firebase keys. Legends Hangout runs entirely in the browser using a local demo adapter (`src/services/demoBackend.ts`) and sample data. Sign in with any email and a password of 6 or more characters, or tap **Enter the demo**. A banner and "Demo data" badges make clear that nothing is connected.
- **Live mode.** Used when `.env.local` contains the Legends Hangout Firebase keys (see `.env.example`). The app loads IBM Bob's Firebase adapter (`src/services/backend.ts`) on demand. Live mode never shows sample people or content:
  - **Nexus Moments** and **Legend Flames** run on Firestore through `src/services/liveSocial.ts`, within Bob's existing rules and indexes. Moments can be shared with friends or kept private. The "custom audience" option is hidden because the rules can't restrict it. Only the owner can update a Moment, so reactions are sent to the owner as direct-message replies. Flame streaks are computed by the clients; `streakCount` counts completed days and `currentStreak` is the streak shown.
  - **Communities** run on Firestore. They are hidden by `SOCIAL_ENABLED` in `src/lib/features.ts`.
  - **Notifications** list real events from this session, such as new messages, but aren't stored on a server.

To force demo mode even when keys are present, set `VITE_DEMO_MODE=true`.

Never use Shadow Nexus Social credentials, project IDs, databases or storage.

## What's included

The app is a messenger first. It opens on **Chats**, and the main navigation is Chats, Contacts, Calls, Groups and Profile.

- **Chats:** unread counts, online friends, typing, unread and group filters, search across chats and messages. Archive, pin, mute, mark unread, clear and delete per chat.
- **Conversation:** text, photos, videos, voice messages, audio, stickers, GIFs from your device, reactions, replies, forwarding, pinned messages, edit, delete for everyone, copy, delivery and read ticks, search in chat.
- **Groups:** photo, description, admins, members, announcements, pinned messages, mute and mentions-only notifications.
- **Calls:** a clearly marked placeholder. There is no calling system yet.
- **Hidden:** Social Feed, Moments, Communities, Flame Rewards, Filter Studio, Saved, walls and profile posts are switched off. The code and data are kept; set `SOCIAL_ENABLED` to `true` in `src/lib/features.ts` to bring them back.
- PWA (manifest, icons, offline app shell).

Editing, deleting for everyone, and syncing archive/pin/mute between devices need the current `firestore.rules` to be deployed (see `docs/DEPLOY_RULES.md`). Until then, edits and deletes are refused with a message, and chat list settings stay on the device.

See **`FRONTEND_COMPLETION_REPORT.md`** for the full feature list, test results, known limitations and the missing backend contracts.

## Project layout

```
src/
  App.tsx              app shell: startup, sign-in gate, routing, theme
  types.ts             backend contract types (shared with IBM Bob)
  models.ts            frontend view models + proposed contract extensions
  services/            adapter.ts (mode selection), demoBackend.ts, and IBM Bob's Firebase services
  state/               store (state and actions), demo seed data, selectors
  components/          design system, modals, media picker, share flow, story viewer, navigation
  features/chat/       messages, composer, voice, stickers panel, menus and their styles (chat.css)
  pages/               one file per screen
  lib/                 filter engine, media validation, router, PWA helpers, utilities
public/                manifest, service worker, icons
```

## Backend integration

IBM Bob owns the backend. The integration boundary is `BackendAdapter` in `src/types.ts`, and its Firebase implementation is `src/services/backend.ts`. Operations the UI needs that the adapter doesn't have yet are listed in `ProposedBackendExtensions` (`src/models.ts`) and in section 7 of the completion report. See also `docs/IBM_BOB_BACKEND_HANDOFF.md`.

## Limitations

- Video filters are not supported (photos only).
- Voice and video calls are not implemented; the Calls tab says so.
- GIFs come from your device or your recent GIFs. There is no online GIF search.
- Push notifications need Firebase Cloud Messaging, which isn't set up yet.
- Production deployment should wait until the Firebase security rules and integration tests pass.
