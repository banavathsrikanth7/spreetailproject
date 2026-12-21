# REST & WebSocket API Documentation (`/api/v1/`)

Interactive OpenAPI / Swagger UI is served at `/api/docs/` when running the Django backend.

## Authentication (`/api/v1/auth/`)
- `POST /register/` — Create user account
- `POST /login/` — Issue JWT access (15m) + refresh (7d) pair
- `POST /refresh/` — Rotate refresh token (blacklists previous token)
- `POST /logout/` — Blacklist refresh token
- `GET / PATCH / DELETE /profile/` — Read, update, or soft-deactivate profile
- `POST /change-password/` — Update password

## Groups (`/api/v1/groups/`)
- `GET / POST /` — List user's groups / create group atomically
- `GET / PATCH / DELETE /{id}/` — Retrieve / admin edit / delete
- `POST /{id}/invite/` — Create email invitation & enqueue Celery email task
- `POST /join/` — Join using `invite_code`
- `POST /{id}/leave/` — Non-owner leaves group
- `POST /{id}/remove-member/` — Admin removes member

## Expenses (`/api/v1/expenses/`)
- `GET / POST /` — Paginated/searchable/filterable expense list / atomic create with 4 split methods
- `GET / PATCH / DELETE /{id}/` — Retrieve, update, or delete (invalidates Redis cache)

## Balances (`/api/v1/balances/`)
- `GET /groups/{group_id}/` — Redis-cached net balances and greedy simplified transfers

## Settlements (`/api/v1/settlements/`)
- `GET / POST /` — History & idempotent creation (requires `Idempotency-Key` header)
- `POST /{id}/confirm/` — Transactional row-locked (`SELECT FOR UPDATE`) confirmation
- `POST /{id}/cancel/` — Transactional row-locked cancellation

## Chat, Notifications & Analytics
- `WS /ws/groups/{group_id}/chat/?token=<access_jwt>` — Authenticated group chat WebSocket
- `GET /api/v1/chat/groups/{group_id}/messages/` — Message history
- `GET /api/v1/notifications/` · `POST /{id}/read/` · `POST /mark-all-read/`
- `GET /api/v1/analytics/dashboard/?currency=INR` — PostgreSQL aggregated totals (Redis-cached)

## Example Request
```bash
curl -X POST http://localhost:8000/api/v1/settlements/ \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Idempotency-Key: idem-98f32a10" \
  -H "Content-Type: application/json" \
  -d '{"group":"<GROUP_UUID>","from_user":"<U1>","to_user":"<U2>","amount":"500.00","currency":"INR"}'
```
