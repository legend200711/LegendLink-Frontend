# Flame Streaks & Flame Points

Friendship-based daily messaging streaks and the points they earn. Everything is enforced by
**Firestore Security Rules** (`firestore.rules`, section "Flame Streaks & Flame Points"). There
are no Cloud Functions, so nothing new needs to be deployed besides the rules.

## How a streak day works

1. Each user has a pinned time zone in `flameProfiles/{uid}` (`zone`, `offset` in minutes,
   `updatedAt`). The app creates it from the device and it can be changed in
   Settings → Messaging. Changing it to a different UTC offset is allowed at most once every 20 hours.
2. A user's day number is `floor((utcMillis + offset·60000) / 86400000)`, so each person's
   messages count on **their own** calendar day.
3. When a user sends a direct message to a friend, the app writes a contribution to
   `flameStreaks/{pairId}/days/{day}` (pairId = the two uids sorted, joined by `__`). The rules
   check that:
   - the referenced message exists in `dms/{uidA_uidB}/messages`, was sent by this user,
     has text or media, and was created less than 30 minutes ago;
   - its creation time falls on `day` in this user's pinned time zone;
   - the two users are friends.
4. The day is **completed** only in the same write that adds the *second* participant's
   contribution. Completion must:
   - move `lastDay` forward (never twice for the same day);
   - set `count` to `count + 1` if `lastDay` was the day before, otherwise `1` (the flame went out);
   - keep `best` as the maximum.
5. In that same atomic write, both users receive a create-only transaction
   `flameWallets/{uid}/transactions/streak_{pairId}_{day}`. Each wallet's `balance` and `earned`
   go up by exactly the configured amount. A transaction id can only be created once, so a day
   can never pay out twice.

One person messaging repeatedly does nothing: completion requires the other participant's
contribution for the same day.

## Levels

| Level           | Days   |
|-----------------|--------|
| New Spark       | 1–3    |
| Rising Flame    | 4–7    |
| Blazing Flame   | 8–30   |
| Legendary Flame | 31–99  |
| Eternal Flame   | 100+   |

These are defined in `FLAME_LEVELS` in `src/features/flames/core.ts`.

## Configuring points

The award per completed streak day is read from the Firestore document
`flameConfig/points` → `{ perStreakDay: <int> }`. If that document doesn't exist, the default is
**10** (it must match `DEFAULT_POINTS_PER_DAY` in `core.ts` and `flamePointsPerDay()` in the
rules). Clients can't write it: set it in the Firebase console (Firestore → `flameConfig` → `points`).
A change applies to future streak days only; the history stays as it was.

## Flame Rewards (not decided yet)

Nothing can be spent today. The rules have **no** spend or redeem path: wallets can only go up,
by an award. The Wallet shows a FLAME REWARDS placeholder and no store.

When rewards are approved:

1. Add reward definitions to `flameRewards/{id}` (`title`, `description`, `cost`, `enabled`, matching `RewardDefinition` in `core.ts`). This collection
   is read-only to clients.
2. Add a `redeem` rule: a create-only transaction with a negative amount equal to the
   reward's `cost`, `balance >= cost`, and `spent` increased by the same amount.
3. List the active rewards in `APPROVED_REWARDS` / the Wallet's Rewards section. The
   `WalletTx.kind = 'redeem'` type and the ledger display already support it.

Balances carry over, so no data migration is needed.

## Expiry warnings

When today is not secured yet and fewer than 4 hours of the deadline remain, the app shows an
in-app notification (Settings → Notifications → Flame Streak warnings). Push notifications while
the app is closed would require Firebase Cloud Messaging and a server, which this project doesn't
use.

## Files

- `src/features/flames/core.ts`: pure logic (days, levels, status, wallet math).
- `src/features/flames/liveFlames.ts`: Firestore reads, subscriptions and the transaction.
- `src/features/flames/FlamesProvider.tsx`: state and warnings for both live and demo modes.
- `src/features/flames/FlameStreaks.tsx`, `FlameWallet.tsx`, `FlameIcon.tsx`, `flames.css`: the UI.
- `tests/flames.core.test.ts` and `tests/flames.rules.test.ts`: tests. Run the rules tests with
  the emulator: `npm run test:rules`.
