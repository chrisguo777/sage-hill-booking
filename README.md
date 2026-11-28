# Sage Hill Village Barber Shop — Online Booking (Prototype)

An **independent, unofficial prototype** of an online booking site for Sage Hill Village Barber Shop
(1799 Briarcliff Rd NE, Atlanta, GA 30306). It is not affiliated with or operated by the shop.
Until the owner approves it, the site runs in **Demo Mode** and never accepts real appointments.

## What works today (Demo Mode)

- Public site: hero, services (placeholder), provisional hours, click-to-call, Google Maps directions,
  privacy notice, "Independent Demo — Not Official Booking" banner, `noindex`.
- Booking flow: service → date (next 14 days) → hourly time → details → review → confirmation,
  plus a private link to view/cancel (online cancellation allowed until the day before).
- Admin (`/admin` → **Enter Demo Admin**): today/any-day schedule, upcoming list, **Add Phone Booking**,
  edit/cancel/status, block 1 seat or a whole hour, close a day, "1 barber / 2 barbers" per day,
  weekly hours, booking rules, services and optional prices, **Reset demo data**.
- Abuse safeguards: a **Pause online booking** switch (customers are asked to call; phone bookings
  and existing bookings are unaffected) and a **New customer** badge on online bookings from a phone
  number with no earlier visits, so the owner can spot unfamiliar numbers.
- Customers: **My bookings** lists bookings made on this device; online cancellation until the day
  before (same-day taps explain the rule and offer a call).

### How Demo Mode stores data

All demo data lives in the browser's `localStorage` on the device you use. Nothing is sent to a server,
the shop is never notified, and sample data is regenerated around "today" (Atlanta time) each new day
or when you press Reset. A booking made on one phone is not visible on another phone.

## Booking rules (all editable in Admin → Settings)

| Rule | Default |
| --- | --- |
| Slot length | 1 hour, on the hour |
| Seats per slot | 2 (one per barber); can be set to 1 for a single day |
| Hours | Tue–Fri 8 AM–3 PM (last slot 2 PM), Sat 8 AM–1 PM (last slot 12 PM), Sun/Mon closed |
| Minimum notice | 1 hour |
| Booking window | 14 days including today |
| Online cancellation | until the end of the day before the appointment |
| Per-phone limit | 2 upcoming online bookings |

All times are computed in `America/New_York`, independent of the device timezone.

## Run locally

Requires Node.js 20+.

```bash
npm install
npm run dev              # http://localhost:3000
npm test                 # unit tests: slot engine, rules, timezone/DST (Vitest)
npm run test:db:local    # database tests on a throwaway local Postgres (no Docker needed)
npm run build            # production build
```

`npm run test:db:local` starts a temporary Postgres, applies `supabase/migrations`, and checks
concurrency (10 simultaneous bookings for a 2-seat slot → exactly 2 succeed), business rules,
cancellation, the exclusion-constraint backstop, and row-level security. It deletes the database
when done. `npm run test:db` runs the same checks against any **local** `DATABASE_URL`.

## Deploy to Vercel (Demo Mode)

```bash
npx vercel login
npx vercel deploy --prod
```

No environment variables are needed for Demo Mode. In Demo Mode all `/api/*` endpoints answer
503 and nothing is stored on a server.

## Production mode — status

| Piece | Status |
| --- | --- |
| Database schema, booking/cancel/availability functions, RLS (`supabase/migrations`) | Written, **35 local DB tests pass** |
| Server API: `POST /api/public-state`, `/api/bookings`, `/api/bookings/cancel` (+ unused `/lookup`, `/availability`) | Written, builds; **not run against a real Supabase project yet** |
| Customer pages in live mode (`src/lib/live-store.ts`, through `src/lib/store.ts`) | Done; load-error states checked locally; **booking end-to-end not tested yet** |
| Owner login (Supabase Auth, email + password) and dashboard reading/writing Supabase | Done; login form checked locally; **not tested against Supabase yet** |
| Owner email notification (Resend, optional) | Written, off unless configured; **never sent** |

### How live mode works

- Every component reads data through `src/lib/store.ts`, which is bound at build time to either
  `demo-store.ts` (localStorage) or `live-store.ts` (Supabase), based on `NEXT_PUBLIC_DEMO_MODE`.
- **Customers** never talk to Supabase. `/api/public-state` returns settings, hours, overrides,
  enabled services, blocks, and upcoming appointments stripped to date/time only. Appointments whose
  secret token the device already holds (its own bookings) come back in full. The same slot engine as
  the demo (`slots.ts`) computes open times from that; the database re-checks everything on booking.
  The snapshot refreshes every 60 s and whenever the tab becomes visible.
- **Owner** signs in with Supabase Auth in the browser (public anon key). Row-level security allows
  only users listed in `admin_users`. Changes show immediately and are then saved; a failed save
  shows a toast and the data reloads. The dashboard refreshes every 30 s. The last 180 days of
  appointments are loaded (used for the "New customer" badge).

### How double booking is prevented

1. Every write goes through a database function that takes a transaction-scoped advisory lock for
   that shop-local day, then re-checks hours, closed days, barbers, blocked seats and existing
   bookings before inserting.
2. Each appointment holds a seat number, and an exclusion constraint forbids two active appointments
   on the same seat at overlapping times — so even a buggy caller cannot overbook.
3. The browser never talks to the booking tables. The public anon key can only read open/taken
   slots; booking, lookup and cancel go through the Next.js server with the service-role key, which
   also rate-limits by salted IP hash (raw IPs are never stored).

### Setting up production (when the owner approves)

1. Create a Supabase project (the owner's or yours) and run `supabase/migrations/*.sql` in the SQL editor.
2. In Supabase Auth, create the owner's user, then add them as admin:
   `insert into admin_users (user_id) values ('<the user id>');`
3. Set environment variables in Vercel (see `.env.example`): `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only), `BOOKING_IP_SALT`
   (any long random string), and optionally the Resend email variables.
4. In Supabase → Authentication → Sign In / Providers, turn off "Allow new users to sign up" (only
   the accounts you create should exist; non-admin accounts can't see anything anyway).
5. Test locally first: put the same variables plus `NEXT_PUBLIC_DEMO_MODE=false` in `.env.local`,
   then `npm run build && npm start`.
6. Set `NEXT_PUBLIC_DEMO_MODE=false` in Vercel and redeploy (`NEXT_PUBLIC_*` values are baked in at
   build time, so changing them always needs a new deploy).

Note: on Supabase's free plan a project is paused after a period of inactivity; a paid plan avoids that.

## Project structure

```
src/
  app/                   # /, /book, /booking#<code>, /my-bookings, /admin, /privacy
    api/                 # production endpoints (503 in Demo Mode)
  components/
    booking/             # booking flow, calendar grid, cancel section, my bookings
    admin/               # dashboard, booking dialog, settings
  lib/
    slots.ts             # availability engine + validation (pure, unit-tested)
    time.ts              # Atlanta-time helpers (DST-safe)
    demo-store.ts        # Demo Mode store (localStorage)
    demo-seed.ts         # sample data (fictional names, 555-01xx numbers)
    server/              # server-only: Supabase client, API helpers, email
supabase/
  migrations/            # production schema, functions, RLS
  tests/                 # Supabase stand-ins for local testing only
scripts/                 # database integration tests
```

## Needs confirmation from the owner

1. Is online booking wanted at all, and who would manage it (owner, son, both)?
2. Opening hours for each day, and whether the last appointment is 2 PM (weekdays) / 12 PM (Saturday).
3. Two barbers every open day? Which days is only one working?
4. Appointment length — always one hour on the hour, or shorter for beard trims/shaves?
5. Services actually offered, and whether to show prices.
6. Minimum notice (1 hour), how far ahead (2 weeks), and cancelling online only until the day before — OK?
7. Do you get no-shows? Should some seats stay phone/walk-in only?
8. How do you want to hear about new bookings — check the admin page, email, or text (text costs money)?
9. Which email should the owner login use?

