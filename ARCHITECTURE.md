# Tripple Blessed Hostel Architecture

Tripple Blessed Hostel uses the Next.js App Router with Route Handlers and server-side services. PostgreSQL is the source of truth, with Prisma as the data access layer. Supabase supplies PostgreSQL hosting and optional storage/realtime services; Paystack is used for verified accommodation payments.

## Core boundaries

- Public pages browse hostels and rooms without authentication.
- Student operations require an authenticated student session.
- Administrative operations require both an authenticated member session and organization-scoped authorization.
- Every mutation must validate organization ownership and booking/bed-space ownership on the server.
- Availability is derived from the database and payment/allocation state, never from cached public UI.

## Initial modules

- Public accommodation discovery
- Room and bed availability presentation
- Student sign-in entry point
- Administrator dashboard shell
- Prisma multi-tenant data model
- PWA manifest

## External credentials required

Database, authentication, storage, Paystack, Resend, SMS, and QR/PDF integrations require environment configuration. No credentials are stored in the repository.
