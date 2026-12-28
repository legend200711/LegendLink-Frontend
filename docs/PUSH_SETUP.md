# Notifications when the app is closed

`workers/push` is a small Cloudflare Worker that wakes phones for calls and messages. It is separate from the media
Worker and its storage. It needs no secrets, no Firebase keys and no change to `firestore.rules`.

## Set it up once (about 5 minutes, works on a tablet)

Merge the code into `main` first.

1. Open https://dash.cloudflare.com and sign in to the account that runs `legendlink-media`.
2. Go to **Workers & Pages** and choose **Create application**.
3. Choose to import a GitHub repository, connect GitHub if asked, and pick **LegendLink-Frontend**.
4. Fill in:
   - **Project name:** `legendshangout-push` (exactly this: the app looks for it at this address)
   - **Build command:** leave empty
   - **Deploy command:** `npx wrangler deploy`
   - **Path / root directory** (may be under Advanced settings): `workers/push`
5. Deploy.
6. Open https://legendshangout-push.nthntjrn.workers.dev. It should say **Legends Hangout notifications are running.**

Then open Legends Hangout on each device. Settings → Notifications should say "Calls and messages, even when Legends
Hangout is closed." On iPhone and iPad the app must first be added to the Home Screen.

If the Worker lives at another address, set the repository variable `VITE_PUSH_API_URL` to it and deploy the app again.

## Make calls pop up like phone calls

An incoming call pops up and buzzes every few seconds for up to 45 seconds, with **Answer** and **Decline** buttons.
On Android, allow it to appear over other apps' screens: press and hold a Legends Hangout notification, open its
settings, and turn on **Pop on screen** (or **Alerting**) with sound and vibration, also on the lock screen.

- With the app closed, Decline opens it for a moment so the caller can be told.
- iPhone shows web app calls as one normal notification, without buttons or repeated ringing. Tap it to answer.
- No web app can show the phone's own full-screen call page, or play its ringtone, on a locked phone. Only an installed
  Android or iPhone app can.

## How it works

- The app registers each device with the Worker. Signing out, or switching notifications off, removes it.
- After sending a message or starting a call, the app gives the Worker its id. The Worker reads that message or call from
  Firestore **as the sender**, so the published rules decide what they can reach. It only announces something that person
  sent in the last two minutes, once.
- Each device's mutes, mentions-only groups and blocked people are applied before anything is sent.
- It stores device addresses, those choices and the ids of recent alerts, in one Durable Object per person. Message text is
  passed on encrypted and never stored.
- It creates its own signing key on first use. If that is ever lost, devices register again the next time the app opens.
