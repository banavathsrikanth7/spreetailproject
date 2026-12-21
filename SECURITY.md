# Security Architecture

## Live Preview (Firebase / Firestore)
- **Authentication**: Google Sign-In via popup; all writes require `request.auth.token.email_verified == true`.
- **PII Isolation**: `/users/{userId}` forbids `list` queries and restricts `get` strictly to the owner.
- **Object-Level Authorization**: Every group subcollection verifies membership on the parent `/groups/{groupId}` document.
- **Schema Hardening**: Every `create` uses `hasAll` + `hasOnly`, and every `update` wraps named action branches with `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`.
- **Financial Safety**: Positive integer `amountMinor` enforced by rules, server timestamps (`request.time`), immutable `/activities`, and terminal state locking on settlements.
- **Static Rules Check**: Linted with `@firebase/eslint-plugin-security-rules` (zero errors/warnings).
- **Config & Key Hygiene**: `firebase-applet-config.json` is listed in `.gitignore`, with placeholder templates in `firebase-applet-config.example.json` and `.env.example` (`VITE_FIREBASE_*`). Note that Firebase web `apiKey` values are public client identifiers shipped in browser bundles (not private server secrets); actual data protection is enforced by `firestore.rules` and should be reinforced in Google Cloud Console with HTTP referrer restrictions, API restrictions (`Identity Toolkit API`, `Cloud Firestore API`, `Token Service API`), and key rotation if the config file was ever committed publicly.

## Django Backend (`/backend/`)
- **JWT Security**: Short-lived access tokens (15m), refresh rotation, and token blacklisting on logout.
- **Throttling**: Scoped DRF rate limits (`auth`: 10/min, `anon`: 30/min, `user`: 120/min).
- **Concurrency & Idempotency**: `Idempotency-Key` uniqueness + `select_for_update()` row-level locks on settlement confirm/cancel.
- **WebSocket Auth**: JWT verified before accepting connections; non-members rejected with code `4403`; message length capped at 2,000 characters.
- **Transport Hardening**: Production SSL redirect, HSTS, secure cookies, `sslmode=require` for Neon PostgreSQL, and strict CORS allowlists.
- **CSV Export Safety**: Formula-injection neutralization on cells starting with `=`, `+`, `-`, `@`, tab, or CR.
