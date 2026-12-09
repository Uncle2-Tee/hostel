# HostelSync

HostelSync is a Next.js hostel management and student accommodation platform.

## Local development

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`.

## Available routes

- `/` — public accommodation discovery
- `/rooms` — searchable rooms and bed spaces
- `/login` — sign-in entry point
- `/dashboard` — hostel administrator overview

## Configuration

Copy `.env.example` to `.env.local` and configure external services before enabling database-backed or payment operations.

## Database setup

After adding PostgreSQL connection strings to `.env.local`, generate Prisma Client, apply the initial migration, and seed the single-hostel development inventory:

```powershell
npm run db:generate
npm run db:migrate
npm run db:seed
```

The seed command creates Golden Heights, four sample rooms with nine bed spaces (including one four-person room and one three-person room), and a 2026/27 accommodation period. Room cards show available bed spaces out of each room's capacity; reserved and paid bed spaces are excluded. The seed only creates missing bed spaces and does not overwrite existing bookings or bed-space statuses.

Student accounts and reservations require the database. Reservations are held for 48 hours and released by the configured Vercel Cron job. Set `CRON_SECRET` for scheduled expiry.

## Administrator access

The `/dashboard` route is protected by an approved organization membership with the exact role `ADMIN`. Public registration never grants administrator access. After registering the trusted admin account and running the database seed, an operator can grant the role with PostgreSQL:

```sql
INSERT INTO "OrganizationMember" ("id", "organizationId", "userId", "role")
SELECT 'admin-' || u."id", o."id", u."id", 'ADMIN'
FROM "User" u
CROSS JOIN "Organization" o
WHERE u."email" = 'admin@example.com'
  AND o."code" = 'GOLDEN-HEIGHTS'
ON CONFLICT ("organizationId", "userId")
DO UPDATE SET "role" = 'ADMIN';
```

Replace the email with the trusted account. The dashboard can filter booking, student, and payment statistics by accommodation period; manage rooms and bed spaces; add/edit students, reset passwords, change account status, and inspect booking history; and create, confirm, cancel, or reassign reservations. Period changes and booking changes are checked against active reservations and recorded payments. Admin actions are recorded in the audit log. Payment records are report-only until payment processing is integrated.

## Validation

```powershell
npm run lint
npm run build
```
"# hostel" 
