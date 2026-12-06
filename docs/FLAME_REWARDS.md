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
| Companion | `buy_companion_<id>` | Bought once and kept. Starts at level 1, happiness 80. |
| Food | `food_<random>` | 1 to 20 at a time, stored in `pantry/{foodId}`. |

The price comes from `flameConfig/economy`. The balance can never go below zero, and `spent`
goes up by exactly the price. Items listed in `unlockEarned` also need that much total
**earned**; the exclusive animated frames use this.

## Feeding and progression

- Feeding uses one food from the pantry. Points were already spent when the food was bought.
- Each feeding adds the food's XP to the companion and is recorded in `feedings/`.
- Levels come from XP using `levelXp` in the economy config. Past the end of the table, every
  `xpPerExtraLevel` XP adds a level.
- Appearances (Classic, Ember, Frost, Shadow, Legendary) unlock at the levels in
  `appearanceLevel`. The rules check this when a look is displayed on a profile.
- Animations, accessories and visual effects unlock automatically at the levels in `PROGRESSION`
  (`rewards/catalog.ts`).
- **Never punishing.** Happiness drifts down slowly after a meal but never below 40. Hunger is
  only a label. Companions never die, run away or lose their owner.

## Privacy

- `flameWallets/{uid}` and everything under it can be read only by its owner. That includes the
  balance, ledger, owned items, pantry and feedings.
- `flameShowcase/{uid}` is public to signed-in members. It holds only the equipped frame and the
  displayed companion, with its look, XP and feed count. The rules check that every value
  matches what the member actually owns.

## Configuring the economy

Create the Firestore document **`flameConfig/economy`** in the Firebase console. Clients can
only read it. Any field you leave out uses the default.

```
earn:          { video: 10, photo: 5, camera_filter: 20 }
limits:        { dailyAwards: 25, dailyPoints: 250 }
prices:        { frame_blue_flame: 150, companion_frost_fox: 400, food_ember_berries: 10, … }
unlockEarned:  { frame_eternal_blaze: 1000, frame_nexus_storm: 2500 }
food:          { ember_berries: { xp: 15, happiness: 8 }, … }
levelXp:       [0, 50, 120, 220, 350, 520, 740, 1000, 1320, 1700, 2150, 2700, 3350, 4100, 5000]
xpPerExtraLevel: 1000
appearanceLevel: { classic: 1, ember: 3, frost: 5, shadow: 8, legendary: 12 }
```

Only the earning values (10, 5 and 20) were specified. **Every price, limit, food effect and
level threshold is a provisional placeholder** until you set it here. The full default list is
`DEFAULT_ECONOMY` in `src/features/flames/rewards/economy.ts`, and the same defaults are written
in `firestore.rules`. If you change a default in code, change both places.

- To take an item off sale, set its price to `0`.
- Appearance levels must stay within the `levelXp` table.

## Adding items later

1. Add the item to `src/features/flames/rewards/catalog.ts`: `FRAMES`, `COMPANIONS`, `FOODS`,
   `APPEARANCES` or `PROGRESSION`. Ids use lowercase letters, digits and underscores.
2. Give it a price in `flameConfig/economy.prices` (`frame_<id>`, `companion_<id>` or
   `food_<id>`). For a food, also set `food.<id>`; for an appearance, `appearanceLevel.<id>`.
3. New frame styles and species need artwork: add a style to `FrameArt.tsx` or a design to
   `CompanionArt.tsx`.

Nothing in the rules or the data has to change.

## Files

- `src/features/flames/rewards/`:
  - `economy.ts`: config and defaults.
  - `catalog.ts`: what exists.
  - `logic.ts`: pure rules, used by demo mode and the tests.
  - `liveRewards.ts`: Firestore.
  - `RewardsProvider.tsx`: state and actions.
  - `RewardsUI.tsx`: screens.
  - `CompanionArt.tsx`, `FrameArt.tsx`: original SVG art.
  - `media.ts`: fingerprints and camera captures.
  - `rewards.css`: styles.
- Hooks into existing code:
  - The store announces saved media messages (`emitMediaSent`).
  - Filters Studio registers filtered captures.
  - Profiles and the profile pop-up show the frame and companion.
- Tests:
  - `tests/rewards.logic.test.ts`
  - `tests/rewards.rules.test.ts`, which needs the emulator: `npm run test:rules`.
