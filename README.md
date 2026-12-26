# Tripple Blessed Hostel

Tripple Blessed Hostel is a Next.js hostel management and student accommodation platform.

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
- `/student` — student maintenance requests and request history
- `/dashboard` — hostel administrator overview

## Configuration

Copy `.env.example` to `.env.local` and configure external services before enabling database-backed or payment operations.

Room photos use Supabase Storage. `npm run db:migrate` creates or configures the public `room-images` bucket with a 4 MB limit and JPEG, PNG, and WebP support. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`; keep the service-role key server-only and never use a `NEXT_PUBLIC_` prefix. `SUPABASE_STORAGE_BUCKET` can override the default, but a custom bucket must be created with the same public access, size limit, and MIME types. Rebuild/restart Next.js after setting `SUPABASE_URL` so the image host is allowed by `next/image`.

Payments use Paystack InlineJS in an in-app checkout popup. Set `PAYSTACK_SECRET_KEY` in `.env.local` and keep it server-only. Payment success is verified by the server before confirmation, and the Paystack webhook should be configured to `https://<your-domain>/api/payments/webhook`.

Password recovery sends a single-use six-digit code through an SMTP server you operate. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` (`true` for implicit TLS, `false` for STARTTLS), `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL`; `SMTP_FROM_NAME` is optional. Set `PASSWORD_RESET_SECRET` to a private random value of at least 32 characters. Keep all of these values server-only and never use a `NEXT_PUBLIC_` prefix. Codes expire after 10 minutes, allow five attempts, and can be requested once per minute. A successful reset signs the account out of existing sessions.

## Database setup

After adding PostgreSQL connection strings to `.env.local`, generate Prisma Client, apply the initial migration, and seed the single-hostel development inventory:

```powershell
npm run db:generate
npm run db:migrate
npm run db:seed
```

For Supabase/PgBouncer URLs with `pgbouncer=true`, Prisma defaults to five connections in local development and one outside development to limit production connection fan-out. Set `connection_limit` in the database URL to override the default. A `P1001` error means the database or pooler cannot be reached and requires checking its availability and network access.

For an existing deployment, run `npm run db:migrate` to apply new migrations before enabling password recovery or student maintenance requests.

The seed command creates Golden Heights in Accra with Block A and Block B, covering 49 rooms and 147 bed spaces (three per room at GHS 2,800 per bed), and a 2026/27 accommodation period. Room cards are grouped by block and floor; reserved and paid bed spaces are excluded from availability. Reseeding resets only the demo inventory and aborts if bookings or maintenance requests reference its rooms.

Student accounts and reservations require the database. Reservations are held for 48 hours and released by the configured Vercel Cron job. Set `CRON_SECRET` for scheduled expiry.

The homepage shows the count of students with a paid, active accommodation allocation. It displays initials only for students who explicitly opt in during registration or change their preference on `/student`; consent is off by default and can be withdrawn at any time.

## Administrator access

The `/dashboard` route is protected by an approved organization membership with the exact role `ADMIN`. Public registration never grants administrator access. Configure the server-side `ADMIN_USERNAME` and `ADMIN_PASSWORD` values in `.env`; a successful sign-in with those credentials provisions the administrator in the first approved organization. Keep these values private and do not expose them through `NEXT_PUBLIC_*` variables.

The dashboard can filter booking, student, and payment statistics by accommodation period; create rooms with their bed spaces and manage room inventory and per-bed pricing; add/edit students, reset passwords, change account status, and inspect booking history; create, confirm, cancel, or reassign reservations; and review student maintenance requests and update their status. Students with a current paid room allocation can submit requests from `/student`. Period changes and booking changes are checked against active reservations and recorded payments. Admin actions are recorded in the audit log. Successful Paystack payments are verified and recorded in the payment dashboard.

## Validation

```powershell
npm run lint
npm run build
```
"# hostel" 
