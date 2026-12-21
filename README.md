# Spreetail 2.0

Group expense management, multi-method splitting, intelligent debt simplification, settlement workflows, real-time collaboration, and spending analytics.

## Repository Structure

- **Live Preview Web App (`/src/`)** — React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts + Zod, backed by Google Authentication and Cloud Firestore with hardened rules (`firestore.rules`).
- **Django Backend (`/backend/`)** — Production-structured Django 5 + DRF + PostgreSQL + SimpleJWT (refresh rotation & blacklisting) + Redis caching + Celery / Celery Beat + Django Channels WebSockets + drf-spectacular OpenAPI/Swagger.
- **Infrastructure & CI** — `Dockerfile`, `backend/Dockerfile`, `docker-compose.yml`, and `.github/workflows/ci.yml`.
- **Tests** — `tests/financialEngines.test.ts` (TypeScript minor-unit & simplifier assertions), `backend/tests/test_debt_simplifier.py`, `backend/tests/test_expense_calculator.py`, and `backend/tests/test_api_integration.py`.

## Running the Frontend Locally
```bash
npm install
npm run dev
npm run lint
npx tsx tests/financialEngines.test.ts
```

## Running the Django Backend Stack via Docker Compose
```bash
docker compose up --build
```
- API Docs (Swagger UI): `http://localhost:8000/api/docs/`
- OpenAPI Schema: `http://localhost:8000/api/schema/`
- Health Check: `http://localhost:8000/health/`

## Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [DATABASE_DESIGN.md](./DATABASE_DESIGN.md)
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)
- [DEBT_ALGORITHM.md](./DEBT_ALGORITHM.md)
- [DEPLOYMENT.md](./DEPLOYMENT.md)
- [SECURITY.md](./SECURITY.md)
