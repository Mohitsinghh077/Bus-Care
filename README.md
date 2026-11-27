# BusCare — Public Transport Emergency Reporting & Response Management System

**BusCare** is an offline-first Progressive Web App (PWA) and role-based **Transport Department SOS Receiver Portal** built with Next.js 16 App Router, TypeScript, Tailwind CSS v4, Prisma (PostgreSQL), Dexie.js (IndexedDB), and OpenStreetMap Nominatim.

---

## Development Demo Accounts (Simulated Department Portal)

When `ENABLE_DEMO_LOGIN` / `NEXT_PUBLIC_ENABLE_DEMO_LOGIN` is enabled (default in development and evaluation), all five roles can sign in via the database-backed **Role Demo Sign-In** buttons on `/login`:

| Role | Email Address | Password | Landing Portal |
| :--- | :--- | :--- | :--- |
| **Passenger** | `mohit@buscare.app` | `BusCare@123` | `/dashboard` |
| **Transport Officer** | `officer@transport.buscare.app` | `Transport@123` | `/transport/dashboard` |
| **Depot Manager (Central)** | `depot.central@transport.buscare.app` | `Depot@123` | `/depot/dashboard` |
| **Depot Manager (Highway)** | `depot.highway@transport.buscare.app` | `Depot@123` | `/depot/dashboard` |
| **Response Team (Alpha-1)** | `team.alpha@transport.buscare.app` | `Rescue@123` | `/response/dashboard` |
| **Super Admin** | `admin@buscare.app` | `Admin@123` | `/admin` |

> **Security Note:** Set `ENABLE_DEMO_LOGIN="false"` and `NEXT_PUBLIC_ENABLE_DEMO_LOGIN="false"` in strict production deployments to disable development demo accounts.

---

## Required Environment Variables

Copy `.env.example` to `.env` (or configure these keys in Vercel Project Settings):

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/buscare?schema=public"
AUTH_SECRET="replace-with-a-long-random-production-secret"
NEXT_PUBLIC_APP_URL="https://your-production-domain.com"
APP_URL="https://your-production-domain.com"
NEXT_PUBLIC_ENABLE_DEMO_LOGIN="true"
ENABLE_DEMO_LOGIN="true"
BUSCARE_STORAGE_MODE="auto"

# Optional Email Delivery (Password Reset) — Resend OR Nodemailer SMTP
RESEND_API_KEY=""
SMTP_HOST=""
SMTP_PORT="587"
SMTP_USER=""
SMTP_PASS=""
SMTP_SECURE="false"
EMAIL_FROM="BusCare Safety <noreply@buscare.app>"
```

---

## Database Setup, Migrations & Seeding (PostgreSQL)

1. Point `DATABASE_URL` to a running PostgreSQL instance (local PostgreSQL, Neon, Supabase, or Vercel Postgres).
2. Generate Prisma Client and apply migrations:
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```
3. Seed all 5 demo roles, the simulated transport department, depots, and response teams:
   ```bash
   npx tsx prisma/seed.ts
   ```
4. If no PostgreSQL database is reachable in local dev (`BUSCARE_STORAGE_MODE="auto"`), BusCare automatically persists to `.data/buscare-store.json` (or `os.tmpdir()` on serverless environments).

---

## Local Development & Production Build

```bash
npm install
npm run dev
```

For production builds:

```bash
npm run build
npm run start
```
