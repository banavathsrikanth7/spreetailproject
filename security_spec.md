# Security Specification — Spreetail 2.0 (Firestore Rules)

## 1. Data Invariants
1. **PII Isolation**: `/users/{userId}` stores email and preferences; only `request.auth.uid == userId` may read or write.
2. **Master Gate Membership**: Every subcollection under `/groups/{groupId}` (`members`, `expenses`, `settlements`, `messages`, `activities`) verifies membership on the parent `/groups/{groupId}` document (`request.auth.uid in group.memberIds`).
3. **Integer Minor Units Only**: `amountMinor` on expenses and settlements MUST be a positive integer (`is int && > 0`), preventing float drift and negative amounts.
4. **Immutable Audit Trail**: `/groups/{groupId}/activities/{activityId}` is append-only; `update` and `delete` are denied to everyone.
5. **Terminal State Locking**: Settlements transition strictly from `pending` to `confirmed` or `cancelled`. Once terminal, no further updates or deletes are permitted.
6. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
7. **Author & Ownership Integrity**: `ownerId`, `createdByUid`, `actorUid`, and `senderUid` must equal `request.auth.uid` on create and remain immutable on update.
8. **Strict Key Allowlists**: Every `create` uses `hasAll(...) && hasOnly(...)`, and every `update` uses named action branches with `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.
9. **Path Variable Hardening**: Single-doc operations validate IDs with `isValidId()` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).
10. **Secure List Queries**: `groups` list requires `request.auth.uid in resource.data.memberIds`; `notifications` list requires `resource.data.recipientUid == request.auth.uid`; `joinInvites` forbids `list`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read of `/users/u1` -> DENIED
2. Non-owner reading `/users/u1` PII -> DENIED
3. Shadow field injection (`isAdmin: true`) on `/users/u1` create -> DENIED
4. Negative or float `amountMinor: -500` on expense create -> DENIED
5. Non-member creating expense inside `/groups/g1/expenses/e1` -> DENIED
6. Author spoofing (`createdByUid: "victim"`) on expense create -> DENIED
7. Updating a `confirmed` settlement back to `pending` -> DENIED
8. Editing or deleting an `activities` audit log entry -> DENIED
9. Oversized document ID (`> 128` chars with invalid symbols) -> DENIED
10. Blanket list query on `/joinInvites` -> DENIED
11. Reading another user's `/notifications/n1` -> DENIED
12. Unverified email account (`email_verified: false`) writing a message -> DENIED
