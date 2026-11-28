// Integration test for supabase/migrations against a throwaway Postgres.
//
//   docker run -d --name sage-hill-pg -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:16
//   DATABASE_URL=postgres://postgres:test@localhost:54329/postgres npm run test:db
//
// It DROPS and recreates the public schema — never point it at a real database.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL to a throwaway Postgres (see header).");
  process.exit(1);
}
if (!/localhost|127\.0\.0\.1/.test(url)) {
  console.error("Refusing to run: DATABASE_URL is not local.");
  process.exit(1);
}

const root = fileURLToPath(new URL("..", import.meta.url));
const sql = (p) => readFileSync(join(root, p), "utf8");

let passed = 0;
let failed = 0;
function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name} ${extra}`);
  }
}

const admin = new pg.Client({ connectionString: url });
await admin.connect();

// Fresh schema every run.
await admin.query(`
  drop schema if exists public cascade; create schema public;
  drop schema if exists auth cascade;
  grant usage on schema public to public;
`);
await admin.query(sql("supabase/tests/supabase-stub.sql"));
for (const f of readdirSync(join(root, "supabase/migrations")).sort()) {
  await admin.query(sql(join("supabase/migrations", f)));
  console.log(`applied ${f}`);
}
// Supabase grants table privileges to these roles by default; RLS then filters.
await admin.query(`
  grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
`);

const TZ = "America/New_York";
// Two open weekdays (Tue–Fri) at least 2 days out, so lead time and "cancel by the day before" never interfere.
const { rows: days } = await admin.query(
  `select d::date as d from generate_series((now() at time zone $1)::date + 2, (now() at time zone $1)::date + 12, '1 day') d
   where extract(dow from d) between 2 and 5 limit 2`,
  [TZ],
);
const [day1, day2] = days.map((r) => r.d.toISOString().slice(0, 10));
const at = async (day, hhmm) =>
  (await admin.query(`select ($1::date + $2::time) at time zone $3 as t`, [day, hhmm, TZ])).rows[0].t;

const errCode = (e) => e?.message ?? String(e);

async function bookAs(role, start, i, extra = {}) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query(`set role ${role}`);
    const phone = extra.phone ?? `(404) 555-${String(1000 + i).slice(-4)}`;
    const { rows } = await c.query(`select * from public.book_appointment($1, $2, '', null, $3, $4)`, [
      `Tester ${i}`,
      phone,
      start,
      extra.ip ?? `ip-${i}`,
    ]);
    return { ok: true, token: rows[0].token };
  } catch (e) {
    return { ok: false, code: errCode(e) };
  } finally {
    await c.end();
  }
}

console.log(`\nTest days: ${day1}, ${day2}`);

// 1. Ten simultaneous customers race for one 2-barber slot.
console.log("\nConcurrency: 10 parallel bookings for a 2-seat slot");
const slotA = await at(day1, "10:00");
const raceA = await Promise.all(Array.from({ length: 10 }, (_, i) => bookAs("service_role", slotA, i)));
const okA = raceA.filter((r) => r.ok).length;
check("exactly 2 succeed", okA === 2, `(got ${okA})`);
check("the rest fail with SLOT_FULL", raceA.filter((r) => !r.ok).every((r) => r.code === "SLOT_FULL"),
  JSON.stringify(raceA.filter((r) => !r.ok).map((r) => r.code)));
const { rows: seats } = await admin.query(
  `select seat from appointments where start_at = $1 and status <> 'cancelled' order by seat`, [slotA]);
check("they got seats 1 and 2", seats.map((r) => r.seat).join(",") === "1,2");

// 2. One-barber day.
console.log("\nOne barber day: 8 parallel bookings");
await admin.query(`insert into day_overrides (day, barbers) values ($1, 1)`, [day2]);
const slotB = await at(day2, "09:00");
const raceB = await Promise.all(Array.from({ length: 8 }, (_, i) => bookAs("service_role", slotB, 100 + i)));
check("exactly 1 succeeds", raceB.filter((r) => r.ok).length === 1, `(got ${raceB.filter((r) => r.ok).length})`);

// 3. Blocks, closed days, off-grid times, hours.
console.log("\nRules");
const slotC = await at(day1, "11:00");
await admin.query(`insert into blocked_times (start_at, seats) values ($1, 1)`, [slotC]);
check("block 1 seat → first booking ok", (await bookAs("service_role", slotC, 200)).ok);
check("block 1 seat → second booking full", (await bookAs("service_role", slotC, 201)).code === "SLOT_FULL");
const slotD = await at(day1, "12:00");
await admin.query(`insert into blocked_times (start_at, seats) values ($1, null)`, [slotD]);
check("whole-hour block → BLOCKED", (await bookAs("service_role", slotD, 202)).code === "BLOCKED");
const { rows: mon } = await admin.query(
  `select d::date as d from generate_series((now() at time zone $1)::date + 1, (now() at time zone $1)::date + 8, '1 day') d
   where extract(dow from d) = 1 limit 1`, [TZ]);
check("Monday → CLOSED", (await bookAs("service_role", await at(mon[0].d.toISOString().slice(0, 10), "10:00"), 203)).code === "CLOSED");
check("10:30 → NOT_A_SLOT", (await bookAs("service_role", await at(day1, "10:30"), 204)).code === "NOT_A_SLOT");
check("3 PM (closing) → NOT_A_SLOT", (await bookAs("service_role", await at(day1, "15:00"), 205)).code === "NOT_A_SLOT");
check("2 PM (last slot) → ok", (await bookAs("service_role", await at(day1, "14:00"), 206)).ok);
const far = await admin.query(`select ((now() at time zone $1)::date + 20 + time '10:00') at time zone $1 as t`, [TZ]);
check("20 days ahead → TOO_FAR or CLOSED", ["TOO_FAR", "CLOSED"].includes((await bookAs("service_role", far.rows[0].t, 207)).code));

// 4. Per-phone limit and duplicates.
console.log("\nPer-phone limit");
const p = { phone: "(404) 555-0999" };
check("1st booking ok", (await bookAs("service_role", await at(day1, "13:00"), 300, p)).ok);
check("same slot again → DUPLICATE", (await bookAs("service_role", await at(day1, "13:00"), 301, p)).code === "DUPLICATE");
check("2nd booking ok", (await bookAs("service_role", await at(day1, "08:00"), 302, p)).ok);
check("3rd → PHONE_LIMIT", (await bookAs("service_role", await at(day1, "09:00"), 303, p)).code === "PHONE_LIMIT");

// 5. Cancel frees the seat.
console.log("\nCancellation");
const winner = raceA.find((r) => r.ok);
{
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("set role service_role");
  const r = await c.query(`select public.cancel_booking($1) as ok`, [winner.token]).then((x) => x.rows[0].ok, (e) => errCode(e));
  check("cancel_booking returns true", r === true, `(got ${r})`);
  await c.end();
}
check("freed seat can be rebooked", (await bookAs("service_role", slotA, 400)).ok);
check("slot full again afterwards", (await bookAs("service_role", slotA, 401)).code === "SLOT_FULL");
const today11pm = (await admin.query(
  `select ((now() at time zone $1)::date + time '23:00') at time zone $1 as t`, [TZ])).rows[0].t;
const { rows: same } = await admin.query(
  `insert into appointments (customer_name, start_at, end_at, seat, source) values ('Same Day', $1, $1::timestamptz + interval '1 hour', 1, 'online') returning token`,
  [today11pm]);
{
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("set role service_role");
  const r = await c.query(`select public.cancel_booking($1)`, [same[0].token]).then(() => "ok", (e) => errCode(e));
  check("same-day cancel → SAME_DAY", r === "SAME_DAY", `(got ${r})`);
  await c.end();
}

// 6. Exclusion constraint is a real backstop even without the functions.
console.log("\nDatabase backstop");
const dup = await admin
  .query(`insert into appointments (customer_name, start_at, end_at, seat, source)
          select 'Sneaky', start_at, end_at, seat, 'online' from appointments
          where start_at = $1 and status <> 'cancelled' limit 1`, [slotA])
  .then(() => "inserted", (e) => e.code);
check("direct overlapping insert on same seat is rejected (23P01)", dup === "23P01", `(got ${dup})`);

// 7. Row-level security / privileges.
console.log("\nSecurity");
const anon = new pg.Client({ connectionString: url });
await anon.connect();
await anon.query("set role anon");
const anonRead = await anon.query(`select count(*)::int as n from appointments`).then((r) => r.rows[0].n, (e) => e.code);
check("anon sees 0 appointments", anonRead === 0, `(got ${anonRead})`);
const anonInsert = await anon
  .query(`insert into appointments (customer_name, start_at, end_at, seat, source) values ('x', now(), now() + interval '1 hour', 3, 'online')`)
  .then(() => "inserted", (e) => e.code);
check("anon cannot insert appointments", anonInsert !== "inserted", `(got ${anonInsert})`);
const anonBook = await anon
  .query(`select * from public.book_appointment('x', '(404) 555-0000', '', null, now() + interval '3 days', 'x')`)
  .then(() => "booked", (e) => e.code);
check("anon cannot call book_appointment directly (42501)", anonBook === "42501", `(got ${anonBook})`);
const anonCancel = await anon.query(`select public.cancel_booking('x')`).then(() => "ran", (e) => e.code);
check("anon cannot call cancel_booking directly", anonCancel === "42501", `(got ${anonCancel})`);
const avail = await anon.query(`select * from public.get_availability(null, 14)`);
check("anon can read availability", avail.rows.length > 0);
check("availability has no personal columns",
  Object.keys(avail.rows[0]).sort().join(",") === "available,day,slot_start");
const slotARow = avail.rows.find((r) => +r.slot_start === +slotA);
check("full slot shows unavailable", slotARow && slotARow.available === false);
const anonAdmin = await anon
  .query(`select * from public.admin_add_booking('x', '', '', null, now() + interval '3 days')`)
  .then(() => "ran", (e) => e.code);
check("anon cannot call admin_add_booking", anonAdmin === "42501", `(got ${anonAdmin})`);
await anon.end();

// Signed-in but NOT an admin.
const stranger = new pg.Client({ connectionString: url });
await stranger.connect();
await stranger.query(`insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001')`).catch(() => {});
await stranger.query(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001'`);
const strangerRead = await stranger.query(`select count(*)::int as n from appointments`).then((r) => r.rows[0].n);
check("non-admin user sees 0 appointments", strangerRead === 0);
const strangerAdd = await stranger
  .query(`select * from public.admin_add_booking('x', '', '', null, $1)`, [await at(day2, "11:00")])
  .then(() => "ran", (e) => e.message);
check("non-admin user cannot add bookings", strangerAdd === "FORBIDDEN", `(got ${strangerAdd})`);
await stranger.end();

// The owner.
await admin.query(`insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000aa')`);
await admin.query(`insert into admin_users (user_id) values ('00000000-0000-0000-0000-0000000000aa')`);
const owner = new pg.Client({ connectionString: url });
await owner.connect();
await owner.query(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000aa'`);
const ownerRead = await owner.query(`select count(*)::int as n from appointments`).then((r) => r.rows[0].n);
check("admin sees all appointments", ownerRead > 5, `(got ${ownerRead})`);
const ownerAdd = await owner
  .query(`select id from public.admin_add_booking('Walk In', '', 'called in', null, $1)`, [slotA])
  .then(() => "ran", (e) => e.message);
check("admin phone booking still respects capacity (SLOT_FULL)", ownerAdd === "SLOT_FULL", `(got ${ownerAdd})`);
const ownerAdd2 = await owner
  .query(`select id from public.admin_add_booking('Walk In', '', '', null, $1)`, [await at(day2, "10:00")])
  .then((r) => r.rows[0].id, (e) => e.message);
check("admin phone booking on a free slot works", /^[0-9a-f-]{36}$/.test(ownerAdd2), `(got ${ownerAdd2})`);
const moved = await owner
  .query(`select start_at from public.admin_update_booking($1, 'Walk In', '', '', null, $2, 'confirmed')`,
    [ownerAdd2, slotB])
  .then(() => "moved", (e) => e.message);
check("admin cannot move a booking into a full 1-barber slot", moved === "SLOT_FULL", `(got ${moved})`);
await owner.end();

await admin.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
