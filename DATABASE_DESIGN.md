# Database Design

## PostgreSQL Normalized Schema (`backend/`)

```mermaid
erDiagram
  USER ||--o{ GROUP_MEMBERSHIP : joins
  GROUP ||--o{ GROUP_MEMBERSHIP : contains
  GROUP ||--o{ GROUP_INVITATION : issues
  GROUP ||--o{ EXPENSE : tracks
  EXPENSE ||--|{ EXPENSE_SPLIT : splits_into
  USER ||--o{ EXPENSE : pays
  USER ||--o{ EXPENSE_SPLIT : owes
  GROUP ||--o{ SETTLEMENT : settles
  USER ||--o{ SETTLEMENT : sends_or_receives
  GROUP ||--o{ CHAT_MESSAGE : hosts
  GROUP ||--o{ ACTIVITY_LOG : audits
  USER ||--o{ NOTIFICATION : receives
```

### Core Constraints & Indexes
- `accounts_users`: UUID PK, unique indexed `email`, soft deactivation via `is_active`.
- `groups_membership`: `UNIQUE (group_id, user_id)` prevents duplicate memberships; composite index `(user_id, group_id)`.
- `expenses_expense`: `Decimal(14, 2)`, `CHECK (amount > 0)`, index `(group_id, expense_date)`.
- `expenses_split`: `UNIQUE (expense_id, user_id)`, `CHECK (amount >= 0)`.
- `settlements_settlement`: unique indexed `idempotency_key`, `CHECK (amount > 0)`, `CHECK (from_user_id <> to_user_id)`.
- `groups_activity_log`: append-only financial audit history indexed on `created_at`.

## Cloud Firestore Schema (Live Preview)
Defined strictly in `firebase-blueprint.json` and enforced by `firestore.rules`:
- `/users/{userId}` (private PII, owner-only)
- `/groups/{groupId}` (bounded `memberIds <= 25`, `adminIds <= 10`)
- `/groups/{groupId}/{members|expenses|settlements|messages|activities}` (Master Gate parent membership check)
- `/notifications/{notificationId}` (scoped strictly to `recipientUid`)
- `/joinInvites/{inviteCode}` (direct `get` only; `list` denied)
