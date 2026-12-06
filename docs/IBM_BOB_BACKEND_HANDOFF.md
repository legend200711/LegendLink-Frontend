# IBM Bob Backend Handoff — Legends Hangout

## Non-negotiable separation

Legends Hangout is an independent product. Do not modify Shadow Nexus Social and do not reuse its Firebase project, authentication, Firestore, Storage, rules, credentials, code, or deployment configuration.

Create a new Firebase project exclusively for Legends Hangout.

## Frontend contract

The frontend integration boundary is `src/services/backend.ts`. The expected interface is declared in `src/types.ts`:

- `signIn(email, password)`
- `signOut()`
- `sendMessage(message)`
- `uploadMedia(file)`

Expand this interface as backend features are implemented. Keep Firebase SDK imports and data access in service modules rather than UI components.

## Backend responsibilities

1. Firebase Authentication and user profile provisioning.
2. Firestore conversation membership and real-time message streams.
3. Firebase Storage uploads with MIME/type and size validation.
4. Secure access rules for private conversations and media.
5. Nexus Moments with audience authorization and server-enforced 24-hour expiry.
6. Legend Flames with trusted reciprocal contribution validation, idempotency and timezone-safe daily cycles.
7. Becoming Legends communities, invitations, roles and channel permissions.
8. In-app and push notifications where supported.
9. Blocking, reporting, deletion and abuse controls.
10. Emulator-based tests and production security review.

## Data integrity rules

- Never trust client-supplied sender IDs, roles, timestamps, streak totals or membership claims.
- Derive authenticated identity from Firebase Auth on the trusted backend.
- Enforce conversation membership for every message read/write.
- Enforce audience authorization for Moments and media.
- Streaks only advance when both participants contribute eligible photo/video/audio media in the agreed daily cycle.
- Deduplicate qualifying media events; repeated uploads by one participant must not inflate a streak.
- Use server timestamps and documented timezone semantics.
- Never ship permissive test rules.

## Integration sequence

1. Review `src/types.ts` and `src/services/backend.ts`.
2. Propose the complete typed service contract before implementation.
3. Implement Firebase in `src/services/firebase/` or equivalent.
4. Add `.env.example` with public Firebase web configuration keys only.
5. Add Firestore and Storage rules, indexes, Functions and emulator tests.
6. Replace the demo adapter only after tests pass.
7. Report every feature as implemented, partially implemented or not implemented.
8. Do not deploy until security checks pass.

## Frontend conventions

- React + TypeScript + Vite.
- UI components must not directly access Firestore.
- Keep domain types in `src/types.ts` or a clearly organized types directory.
- Keep all private configuration out of source control.
- Do not add calling features to the first release.
