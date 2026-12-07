# Friend's Wall

Every member has a **Wall** tab on their profile. Friends can leave messages, photos and videos (with captions), memories, birthday wishes and congratulations there. Wall posts also appear in the home feed next to regular posts.

The Wall works in live mode only. In the demo it shows an empty state that says it needs the live connection. It uses the existing Firebase project, sign-in, friends list, block list, notifications and media upload path. Nothing new is deployed except the updated `firestore.rules`.

## Where things live

| Path | What |
|---|---|
| `walls/{owner}` | `{ allowPosts, requireApproval, updatedAt }`. If there is no document, friends can post and no approval is needed. |
| `walls/{owner}/private/blocked` | `{ uids }`: people blocked from this wall (owner only) |
| `walls/{owner}/posts/{id}` | published posts: the owner and the owner's friends can read them |
| `walls/{owner}/posts/{id}/comments/{id}` | comments; a reply carries `parentId` (one level deep) |
| `walls/{owner}/pending/{id}` | waiting for approval: only the owner and the author can see it |
| `walls/{owner}/hidden/{id}` | hidden by the owner: only the owner and the author can see it |
| `reports/{reporter}_{target}` | write-only reports, reviewed in the Firebase console |

Approving, hiding and unhiding **move** a post between `pending`, `posts` and `hidden` in one batch. The rules check that the copy is identical and that the original is gone. This means every query needs only Firestore's automatic single-field indexes, so no index deploy is needed.

## Code

- `src/features/wall/wallModel.ts`: reactions, occasions, report reasons, and the media check (photos ≤ 20 MB; videos ≤ 100 MB as mp4, webm or mov; no audio).
- `src/services/liveWall.ts`: Firestore reads and writes, plus notifications.
- `src/features/wall/WallUI.tsx` and `wall.css`: the Wall tab, post card, comments, and the reactions, share and report dialogs.
- `src/pages/ProfilePage.tsx`: the Wall tab, routed at `/profile/wall`, `/profile/wall/pending` and `/people/<uid>/wall`.
- `src/pages/HomePage.tsx`: the feed merges wall posts from my wall and my friends' walls, and loads more as you scroll.

## What the rules enforce

- Only the owner, or an accepted friend who isn't blocked, can post. Blocked means blocked anywhere in the app or from this wall. Posting is refused if the owner turned it off. If approval is on, a friend can only write to `pending`.
- A post must be exactly the expected shape: the author is the signed-in user, `createdAt` is the server time, `reactions` starts empty, and media URLs are `http(s)` and marked `image` or `video`.
- Only the author can edit, and only the words and the occasion. The author or the wall's owner can delete.
- Each person has one reaction, stored under their own user id. You can set, change or remove only your own, from a fixed list.
- Comments must be 1–1000 characters. Replies are one level deep. A retry with the same id is refused, so comments can't duplicate. While a post is hidden, friends can't read its comments.
- Notifications use fixed ids (`wall_<post>`, `wallreact_<post>_<uid>`, `wallcmt_<comment>`, `wallreply_<comment>`). Repeating an action never creates a second notification.
- Reports use the id `reporter_target`, so each person reports something once. Nobody can read reports from the app.

Tests: `tests/wall.rules.test.ts` (27 cases).

## Publishing

Only the rules need publishing. Paste `firestore.rules` the same way as before (Cloud Shell script or console).
