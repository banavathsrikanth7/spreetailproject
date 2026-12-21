# Spreetail 2.0 — Architecture

```mermaid
flowchart LR
  User[Browser Client\nReact + TypeScript + Vite] -->|Live Preview| FS[(Cloud Firestore\nHardened Security Rules)]
  User -->|Google Auth| FA[Firebase Auth]
  User -.->|Self-Hosted Stack| DRF[Django 5 + DRF + Channels\nASGI / Daphne]
  DRF --> PG[(PostgreSQL 16 / Neon)]
  DRF --> RD[(Redis 7\nCache + Channels Layer)]
  DRF --> CW[Celery Worker & Beat]
  CW --> RD
  CW --> PG
```

## Dual Implementation Rationale
- The live interactive preview runs on **React + Vite + Cloud Firestore + Google Auth** (because the hosting project hit its Cloud SQL Developer Edition quota: `DEVELOPER_EDITION_QUOTA_PER_PROJECT_EXHAUSTED`).
- The full **Django 5 / PostgreSQL / Redis / Celery / Channels** backend lives under `/backend/` with matching financial correctness guarantees (zero floating-point money, idempotency keys, immutable audit logs, and greedy debt simplification).

## Key Engineering Principles
1. **Financial Precision**: Integer minor units in TypeScript (`src/lib/money.ts`) and `Decimal` with `ROUND_DOWN` + largest-remainder allocation in Python (`backend/apps/expenses/services/expense_calculator.py`).
2. **Idempotency & Concurrency**: Deterministic IDs / `Idempotency-Key` headers, PostgreSQL `select_for_update()` row-level locks, and terminal state locking (`pending → confirmed | cancelled`).
3. **Cache Invalidation**: TTL read-through caches in both layers (`src/lib/cache.ts` and `backend/common/cache.py`), explicitly invalidated on every financial write.
4. **Immutable Audit Trail**: Every group, expense, member, and settlement mutation appends an immutable `ActivityLog` record.
