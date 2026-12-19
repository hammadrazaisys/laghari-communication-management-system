# Laghari Communication Management System — Backend (Phase 1)

## Windows PowerShell Setup & Commands

```powershell
cd backend
npm.cmd install
Copy-Item .env.example .env
# Edit .env with your PostgreSQL DATABASE_URL, JWT_SECRET, and BOOTSTRAP_SUPER_ADMIN_TOKEN
npx.cmd prisma validate
npx.cmd prisma generate
npx.cmd prisma migrate dev --name init_phase1
npm.cmd run build
npm.cmd test
npm.cmd run dev
```

## Phase 1 REST API Endpoints

- `GET /api/v1/health` — Database connectivity & service health
- `POST /api/v1/auth/bootstrap` — One-time Super Admin bootstrap (`x-bootstrap-token` header)
- `POST /api/v1/auth/login` — Login with `username` & `password`, returns JWT + user profile
- `POST /api/v1/auth/logout` — Revoke active session
- `GET /api/v1/auth/me` — Current authenticated user context
- `GET /api/v1/branches` — List branches (SUPER_ADMIN sees all; ADMIN/SALES see assigned branch)
- `POST /api/v1/branches` — Create branch (SUPER_ADMIN)
- `PATCH /api/v1/branches/:id` — Update branch / status (SUPER_ADMIN)
- `GET /api/v1/users` — List users within branch scope (SUPER_ADMIN / ADMIN)
- `POST /api/v1/users` — Create ADMIN or SALES user (concrete branch required)
- `PATCH /api/v1/users/:id` — Update user details, status, or permissions
