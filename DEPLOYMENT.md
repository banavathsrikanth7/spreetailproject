# Deployment Guide

## 1. Frontend (Vercel)
1. Import repository in Vercel (root directory `/`).
2. Build command: `npm run build` · Output directory: `dist`.
3. Set `VITE_FIREBASE_*` environment variables (matching `.env.example`) for the Firebase client, or `VITE_API_BASE_URL` if pointing to the self-hosted Django API.
4. Keep `firebase-applet-config.json` out of version control (it is gitignored; use `firebase-applet-config.example.json` as reference).

## 2. Database (Neon PostgreSQL)
1. Provision a PostgreSQL 16 project on Neon.
2. Copy the SSL connection string into `DATABASE_URL` with `DB_SSLMODE=require`.

## 3. Redis (Upstash / Render Redis)
1. Provision a managed Redis 7 instance.
2. Set `REDIS_URL`, `CELERY_BROKER_URL`, and `CELERY_RESULT_BACKEND`.

## 4. Backend, Celery Worker & Celery Beat (Render)
1. Create a Web Service from `backend/Dockerfile` (`daphne -b 0.0.0.0 -p $PORT config.asgi:application`).
2. Run migrations: `python manage.py migrate`.
3. Create Background Worker: `celery -A config worker --loglevel=info`.
4. Create Background Worker (Beat): `celery -A config beat --loglevel=info`.
5. Configure environment variables matching `backend/.env.example`: `DJANGO_SECRET_KEY`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `DATABASE_URL`, `REDIS_URL`, and email SMTP settings.
6. Verify `/health/` returns `{"status": "ok"}` and `/api/docs/` loads Swagger UI.
