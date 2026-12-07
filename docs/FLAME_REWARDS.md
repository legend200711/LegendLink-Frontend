# Flame Points, Profile Frames and Legendary Companions

Earning Flame Points for media, and spending them on Profile Frames, Legendary Companions and
companion food. It shares the Flame Wallet and ledger with [Flame Streaks](FLAME_STREAKS.md).

Where it lives in the app: **Friends → Flame Wallet**, which has three sections: Wallet,
Profile Frames and Legendary Companions. Frames and companions also appear on profiles and in the
profile pop-up. No new navigation buttons were added.

## Earning

| Action | Points (default) |
|---|---|
| Send a video in a chat | 10 |
| Send a photo from the device | 5 |
| Send a photo taken with the Legends Hangout camera (Filters Studio) with a filter applied | 20 |

How an award works (`rewards/liveRewards.ts` → `awardMedia`, checked by `firestore.rules`):

- The app asks for an award only after the message is saved, which means after the upload
  succeeded. Failed uploads, cancelled uploads and unsent drafts never trigger it.
- The rules check the message itself: it exists, the requester sent it less than 30 minutes ago,
  it has a media URL, and its `mediaKind` matches the category (video, or image for both photo
  categories). Audio earns nothing.
- **Once per message.** The transaction id is `media_<conversationId>_<messageId>` and can only
  be created once.
- **Once per media file.** A fingerprint (SHA-256 of the file size plus its first and last 2 MB)
  is stored in `mediaSeen/{fingerprint}`, which can only be created once. Sending the same file
  again earns nothing.
- **Daily limits.** `earnDays/{day}` counts awards and points per user per day, in the user's
  Flame Streak time zone. The rules refuse an award that would pass either limit, and the
  counters can only go up, together with an award.
- **Filtered camera photo.** When Filters Studio takes a photo with a filter on, it records
  `captures/{fingerprint}`. The 20-point category is accepted only if a capture of the same file
  was recorded before the message, at most 30 minutes earlier. A gallery photo has no capture, so
  it can only earn the photo reward.

### Limits without a server

There are no Cloud Functions in this project (they need the Blaze plan), so the Firestore rules
do all the checking. That covers ownership, amounts, duplicates, limits, balances and prices
completely. Two things the rules cannot do:

1. Inspect file bytes. A modified client could invent fingerprints or claim a camera capture.
   The daily limits cap what that can earn.
2. Stop `mediaKind` being edited on an existing message. The current message rules allow it,
   and this feature doesn't change messaging rules. An award is tied to the message id, so this
   can only change which category that one message earns.

For stronger guarantees, move `awardMedia` into a Cloud Function that hashes the stored file and
writes the award with the Admin SDK. The data model stays the same.

## Spending

| What | Transaction id | Notes |
|---|---|---|
| Profile frame | `buy_frame_<id>` | Bought once and kept. Equip or change it any time. |
| Companion | `buy_companion_<id>` | Adopted once and kept. Starts at stage 1 with starting meters. |
| Food | `food_<random>` | 1 to 20 at a time, stored in `pantry/{foodId}`. |

The price comes from `flameConfig/economy`. The balance can never go below zero, and `spent`
goes up by exactly the price. Items listed in `unlockEarned` also need that much total
**earned**; the exclusive animated frames use this.

## Legendary Companions

### Shop and evolution preview

The **Companion Shop** (Friends → Flame Wallet → Legendary Companions → Companion Shop) lists
every companion with its baby form, price, all four stages and its final legendary form. Its
**Preview evolution** page shows each stage's original artwork, name, ability and evolution
requirements before purchase. Future stages are labelled *Preview* and the last one *Final ·
preview*, so they are never confused with forms you have reached.

### Adoption

Adopting deducts the price, creates `owned/companion_<id>` (stage 1, zero XP, starting meters
from `meters.start`) and records the transaction, all in one batch. It also bumps
`slots/companion`, so the rules can enforce `maxCompanions` (default 1). The same companion can
never be charged twice, because the transaction id is fixed. Raise `maxCompanions` to allow more
companions later: the data model already keeps each one separately.

### Names

Adopting has two steps: the evolution preview, then a **naming screen**. The member must enter a
name and sees it on a glowing nameplate with each of the four forms before paying. Points are
taken only after the name is accepted and the adoption is saved. The example names (Shadow,
Reaper, Blaze, Storm and the catalog names) are only suggestions.

- **Rules for names.** A name has 1–20 letters or numbers in any language. Single spaces,
  apostrophes, hyphens and dots are allowed between them. The app tidies spaces before saving.
  The same pattern is checked in the app (`NAME_RE` in `rewards/logic.ts`) and by the server
  (`flameNameOk` in `firestore.rules`). Stored names are checked again before display, and React
  escapes all text, so names can never inject markup.
- **Evolution never touches the name.** The rules allow only `stage` and `lastCare` to change on
  an evolution.
- **Renaming** is in the Sanctuary (**Rename**). You type the new name, then confirm it. It is
  free. Only `customName`, `previousNames`, `lastRenamedAt` and `lastCare` may change. The old name
  is added to `previousNames` (the newest 10 are kept) and a `care/` entry `{kind: 'rename', from,
  to}` is written. That entry shows in the companion history under **Names**. The adoption date,
  care history, experience and evolution stay the same. A rename cost is not implemented. If you
  want one later, it would need a wallet transaction like the food purchase.
- Only the owner can rename: everything under `flameWallets/{uid}` is owner-only.
- **Companions adopted before names existed** have no `customName`. They show their catalog name
  (for example Kael) and can be given a name with Rename. That name goes into their name history.

How the suggested fields map to the companion record `flameWallets/{uid}/owned/companion_<id>`:

| Suggested | Stored as |
|---|---|
| companionId, companionType | `itemId` (and the document id); the species comes from the catalog |
| ownerId | the `{uid}` in the path (only the owner can read or write it) |
| customName, previousNames, lastRenamedAt | `customName`, `previousNames`, `lastRenamedAt` |
| currentEvolutionStage | `stage` |
| adoptionDate | `at` |
| profileVisibility | `flameShowcase/{uid}`: the companion is visible while it is the displayed companion |

### Care: food, water, play and petting

| Action | Costs | Changes | History |
|---|---|---|---|
| Feed | One food from the pantry | Food XP, fullness, happiness | `feedings/` |
| Water | Free, with a cooldown | Water XP, hydration, happiness | `care/` (`water`) |
| Play | Free, with a cooldown | Care XP, happiness | `care/` (`play`) |
| Pet | Free, with a cooldown | Care XP, happiness | `care/` (`pet`) |

Food and water are separate actions with separate meters, XP and history. The rules check every
value against the config: the XP added, meter bounds, cooldowns and the distinct days cared for
(`careDays`).

### Evolution

Stages: 1 (baby) → 2 (shadow) → 3 (electric) → 4 (legendary). Each stage needs the total XP,
feeding XP, watering XP, play-and-petting XP and days cared for that are set in
`evolution`. When everything is met, the **Evolve** button plays the evolution animation and
saves the new stage. XP, counters and history are never reset. Earlier forms stay available
to show on your profile.

Accessories and animations unlock by stage (`accessoryStage` and `ANIMATIONS` in `catalog.ts`).

### Never punishing

Meters drift slowly between visits but stop at `meters.floor`. They recover with normal care.
Companions never die, run away, get sick or lose progress. Missed days don't undo anything, and
there are no notifications about care.

### Companions bought before this version

Older companion records have no stage or meter fields. They are read as stage 1, with all of
their XP counted as feeding XP and the starting meters. Their first care action writes the new
fields. Nothing is lost.

## Privacy

- `flameWallets/{uid}` and everything under it can be read only by its owner. That includes the
  balance, ledger, owned items, pantry, slots and care history.
- `flameShowcase/{uid}` is public to signed-in members. It holds only the equipped frame and the
  displayed companion: its form (stage), accessory, name, current stage, adoption date, XP, days
  cared for, meals and waterings. The rules check that each value is a copy of the member's own
  companion record and that the form has been reached. Care, evolution and renames update it in
  the same transaction while the companion is displayed.
- **Profile visibility.** The member turns **Show on my profile** on or off in the Sanctuary.
  When it is off, the showcase holds no companion details at all. Flame Points never appear on a
  profile.

## Configuring the economy

Create the Firestore document **`flameConfig/economy`** in the Firebase console. Clients can
only read it. Any field you leave out uses the default.

```
earn:          { video: 10, photo: 5, camera_filter: 20 }
limits:        { dailyAwards: 25, dailyPoints: 250 }
prices:        { frame_blue_flame: 150, companion_frost_fox: 400, food_ember_berries: 10, … }
unlockEarned:  { frame_eternal_blaze: 1000, frame_nexus_storm: 2500 }
maxCompanions: 1
food:          { ember_berries: { xp: 15, happiness: 8, fullness: 20 }, … }
care:          { water: { xp: 10, happiness: 3, hydration: 35, cooldownMin: 60 },
                 play:  { xp: 6,  happiness: 12, hydration: 0, cooldownMin: 30 },
                 pet:   { xp: 2,  happiness: 6,  hydration: 0, cooldownMin: 10 } }
evolution:     { all: { s2: { totalXp: 150,  feedXp: 50,  waterXp: 40,  careXp: 0,   careDays: 2 },
                        s3: { totalXp: 600,  feedXp: 200, waterXp: 150, careXp: 40,  careDays: 5 },
                        s4: { totalXp: 1500, feedXp: 500, waterXp: 400, careXp: 100, careDays: 10 } } }
accessoryStage: { rune_collar: 1, storm_scarf: 2, star_pendant: 3, legend_crown: 4 }
meters:        { start: { fullness: 50, hydration: 50, happiness: 80 },
                 decayPerHour: { fullness: 2, hydration: 3, happiness: 0.5 },
                 floor: { fullness: 20, hydration: 20, happiness: 40 } }
```

To give one companion its own evolution requirements, add an entry under its id, such as
`evolution.midnight_dragon.s4`. Any value it leaves out falls back to `evolution.all`.

Only the earning values (10, 5 and 20) were specified. **Every price, limit, food and care
effect, cooldown and evolution requirement is a provisional placeholder** until you set it here.
The full default list is `DEFAULT_ECONOMY` in `src/features/flames/rewards/economy.ts`, and the
same defaults are written in `firestore.rules`. If you change a default in code, change both
places.

- To take an item off sale, set its price to `0`.

## Adding items later

1. Add the item to `src/features/flames/rewards/catalog.ts`: `FRAMES`, `COMPANIONS` (with
   four `stages`), `FOODS`, `ACCESSORIES` or `ANIMATIONS`. Ids use lowercase letters, digits
   and underscores.
2. Give it a price in `flameConfig/economy.prices` (`frame_<id>`, `companion_<id>` or
   `food_<id>`). For a food, also set `food.<id>`. For an accessory, set `accessoryStage.<id>`.
3. New frame styles and species need artwork: add a style to `FrameArt.tsx`, or a head design,
   baby body and power layers to `CompanionArt.tsx`.

Nothing in the rules or the data has to change.

## Files

- `src/features/flames/rewards/`:
  - `economy.ts`: config and defaults.
  - `catalog.ts`: what exists.
  - `logic.ts`: pure rules, used by demo mode and the tests.
  - `liveRewards.ts`: Firestore.
  - `RewardsProvider.tsx`: state and actions.
  - `RewardsUI.tsx`: wallet and frames screens.
  - `CompanionUI.tsx`: Companion Shop, evolution preview, Sanctuary and evolution animation.
  - `CompanionArt.tsx`, `FrameArt.tsx`: original SVG art (four forms per companion).
  - `media.ts`: fingerprints and camera captures.
  - `rewards.css`: styles.
- Hooks into existing code:
  - The store announces saved media messages (`emitMediaSent`).
  - Filters Studio registers filtered captures.
  - Profiles and the profile pop-up show the frame and companion.
- Tests:
  - `tests/rewards.logic.test.ts`
  - `tests/rewards.rules.test.ts`, which needs the emulator: `npm run test:rules`.
