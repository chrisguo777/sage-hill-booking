-- Sage Hill Village Barber Shop — production schema (Supabase / Postgres 15+)
--
-- Design notes
-- * Every slot has N "seats" (one per barber working that day). An appointment
--   occupies one seat for [start_at, end_at).
-- * Double booking is prevented twice:
--     1. All writes go through SECURITY DEFINER functions that take a
--        transaction-scoped advisory lock per shop-local day, then re-check
--        capacity (hours, closed days, barbers, blocked seats, existing bookings).
--     2. An exclusion constraint makes it impossible for two active
--        appointments to overlap on the same seat, even if a bug slipped past (1).
-- * The public (anon role) can never read or write appointments. It may only call
--   get_availability (no personal data). Booking, viewing and cancelling go through
--   the Next.js server, which calls book_appointment / get_booking / cancel_booking /
--   record_booking_attempt with the server-only service-role key. This matters because
--   the anon key is public: if anon could book directly it could skip rate limiting.

create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.settings (
  id boolean primary key default true check (id),           -- single-row table
  timezone text not null default 'America/New_York',
  slot_minutes int not null default 60 check (slot_minutes between 15 and 240),
  lead_minutes int not null default 60 check (lead_minutes between 0 and 10080),
  max_advance_days int not null default 14 check (max_advance_days between 1 and 90),
  default_barbers int not null default 2 check (default_barbers between 1 and 6),
  services_enabled boolean not null default true,
  online_booking_paused boolean not null default false,
  max_active_bookings_per_phone int not null default 2 check (max_active_bookings_per_phone between 1 and 20),
  max_attempts_per_ip_hour int not null default 5 check (max_attempts_per_ip_hour between 1 and 100),
  notification_email text,                                   -- optional, owner-provided
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

create table public.business_hours (
  weekday smallint primary key check (weekday between 0 and 6),  -- 0 = Sunday
  open_time time,
  close_time time,
  check ((open_time is null) = (close_time is null)),
  check (open_time is null or open_time < close_time)
);
insert into public.business_hours (weekday, open_time, close_time) values
  (0, null, null),
  (1, null, null),
  (2, '08:00', '15:00'),
  (3, '08:00', '15:00'),
  (4, '08:00', '15:00'),
  (5, '08:00', '15:00'),
  (6, '08:00', '13:00');

create table public.day_overrides (
  day date primary key,
  closed boolean not null default false,
  barbers int check (barbers between 0 and 6)
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 300),
  price text check (length(price) <= 20),
  enabled boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
insert into public.services (name, description, sort_order) values
  ('Classic Haircut', 'A traditional cut, finished the old-school way.', 1),
  ('Beard Trim', 'Shape-up and tidy for beards of any length.', 2),
  ('Traditional Shave', 'A classic hot-towel style shave.', 3);

create table public.blocked_times (
  id uuid primary key default gen_random_uuid(),
  start_at timestamptz not null,
  seats int check (seats >= 1),                              -- null = whole slot
  reason text check (length(reason) <= 120),
  created_at timestamptz not null default now()
);
create index blocked_times_start_idx on public.blocked_times (start_at);

create type public.appointment_status as enum ('confirmed', 'cancelled', 'completed', 'no_show');
create type public.appointment_source as enum ('online', 'phone');

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  token text not null unique
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  customer_name text not null check (length(btrim(customer_name)) between 1 and 80),
  customer_phone text not null default '' check (customer_phone = '' or customer_phone ~ '^\(\d{3}\) \d{3}-\d{4}$'),
  notes text not null default '' check (length(notes) <= 500),
  service_id uuid references public.services (id) on delete set null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  seat smallint not null check (seat between 1 and 6),
  status public.appointment_status not null default 'confirmed',
  source public.appointment_source not null,
  cancelled_by text check (cancelled_by in ('customer', 'shop')),
  ip_hash text,
  created_at timestamptz not null default now(),
  check (end_at > start_at),
  constraint appointments_no_double_booking
    exclude using gist (seat with =, tstzrange(start_at, end_at, '[)') with &&)
    where (status <> 'cancelled')
);
create index appointments_start_idx on public.appointments (start_at);
create index appointments_phone_idx on public.appointments (customer_phone);

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Abuse protection: one row per public booking attempt (hashed IP, never the raw IP).
create table public.booking_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index booking_attempts_ip_idx on public.booking_attempts (ip_hash, created_at);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

alter table public.settings enable row level security;
alter table public.business_hours enable row level security;
alter table public.day_overrides enable row level security;
alter table public.services enable row level security;
alter table public.blocked_times enable row level security;
alter table public.appointments enable row level security;
alter table public.admin_users enable row level security;
alter table public.booking_attempts enable row level security;

-- Public site may read hours and enabled services. Nothing else.
create policy "public read hours" on public.business_hours for select using (true);
create policy "public read enabled services" on public.services for select using (enabled or public.is_admin());

-- Admin full access (writes that affect capacity should use the RPCs below).
create policy "admin settings" on public.settings for all using (public.is_admin()) with check (public.is_admin());
create policy "admin hours" on public.business_hours for all using (public.is_admin()) with check (public.is_admin());
create policy "admin overrides" on public.day_overrides for all using (public.is_admin()) with check (public.is_admin());
create policy "admin services" on public.services for all using (public.is_admin()) with check (public.is_admin());
create policy "admin blocks" on public.blocked_times for all using (public.is_admin()) with check (public.is_admin());
create policy "admin read appointments" on public.appointments for select using (public.is_admin());
create policy "admin read admins" on public.admin_users for select using (public.is_admin());
-- appointments: no insert/update/delete policies — writes only via SECURITY DEFINER functions.
-- booking_attempts: no policies at all.

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

create or replace function public._fail(code text, message text) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = code, detail = message;
end $$;

-- Barbers working on a shop-local day (0 when closed).
create or replace function public._barbers_on(p_day date) returns int
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(o.closed, false) then 0
    when h.open_time is null then 0
    else coalesce(o.barbers, s.default_barbers)
  end
  from public.settings s
  join public.business_hours h on h.weekday = extract(dow from p_day)::int
  left join public.day_overrides o on o.day = p_day;
$$;

-- Validates that p_start is a real slot start on an open day and returns capacity info.
create or replace function public._slot_state(p_start timestamptz, p_exclude uuid default null)
returns table (day date, end_at timestamptz, capacity int, booked int, free_seat int)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.settings;
  h public.business_hours;
  v_local timestamp;
  v_day date;
  v_barbers int;
  v_blocked int;
  v_end timestamptz;
  v_offset int;
begin
  select * into s from public.settings;
  v_local := p_start at time zone s.timezone;
  v_day := v_local::date;
  select * into h from public.business_hours where weekday = extract(dow from v_day)::int;
  v_barbers := public._barbers_on(v_day);
  if v_barbers = 0 or h.open_time is null then
    perform public._fail('CLOSED', 'The shop is closed on this day.');
  end if;

  v_offset := extract(epoch from (v_local::time - h.open_time))::int / 60;
  if v_local::time < h.open_time
     or v_local::time + make_interval(mins => s.slot_minutes) > h.close_time
     or v_offset % s.slot_minutes <> 0 then
    perform public._fail('NOT_A_SLOT', 'That time is outside business hours.');
  end if;

  v_end := p_start + make_interval(mins => s.slot_minutes);

  select coalesce(sum(coalesce(b.seats, v_barbers)), 0) into v_blocked
  from public.blocked_times b
  where b.start_at < v_end and b.start_at + make_interval(mins => s.slot_minutes) > p_start;

  return query
  select v_day,
         v_end,
         greatest(0, v_barbers - least(v_blocked, v_barbers)),
         (select count(*)::int from public.appointments a
           where a.status <> 'cancelled' and a.id is distinct from p_exclude
             and a.start_at < v_end and a.end_at > p_start),
         (select min(seat_no)::int from generate_series(1, v_barbers) seat_no
           where not exists (
             select 1 from public.appointments a
             where a.seat = seat_no and a.status <> 'cancelled' and a.id is distinct from p_exclude
               and a.start_at < v_end and a.end_at > p_start));
end $$;

create or replace function public._lock_day(p_day date) returns void
language sql as $$
  select pg_advisory_xact_lock(hashtext('sage-hill-booking:' || p_day::text));
$$;

-- ---------------------------------------------------------------------------
-- Public API (callable with the anon key)
-- ---------------------------------------------------------------------------

-- Slot availability only: never names, phones or counts of who booked.
create or replace function public.get_availability(p_from date default null, p_days int default null)
returns table (day date, slot_start timestamptz, available boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  s public.settings;
  v_today date;
  v_day date;
  h public.business_hours;
  v_slot timestamptz;
  st record;
begin
  select * into s from public.settings;
  v_today := (now() at time zone s.timezone)::date;
  for i in 0 .. least(coalesce(p_days, s.max_advance_days), s.max_advance_days) - 1 loop
    v_day := greatest(coalesce(p_from, v_today), v_today) + i;
    exit when v_day > v_today + s.max_advance_days - 1;
    select * into h from public.business_hours where weekday = extract(dow from v_day)::int;
    continue when h.open_time is null or public._barbers_on(v_day) = 0;
    for v_slot in
      select (v_day + h.open_time + make_interval(mins => k * s.slot_minutes)) at time zone s.timezone
      from generate_series(
        0, (extract(epoch from (h.close_time - h.open_time))::int / 60) / s.slot_minutes - 1) k
    loop
      select * into st from public._slot_state(v_slot);
      day := v_day;
      slot_start := v_slot;
      available := not s.online_booking_paused
                   and v_slot >= now() + make_interval(mins => s.lead_minutes)
                   and st.booked < st.capacity
                   and st.free_seat is not null;
      return next;
    end loop;
  end loop;
end $$;

-- Core booking routine shared by the public and admin entry points.
create or replace function public._book(
  p_name text, p_phone text, p_notes text, p_service_id uuid, p_start timestamptz,
  p_source public.appointment_source, p_ip_hash text, p_is_admin boolean
) returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  s public.settings;
  st record;
  v_today date;
  v_row public.appointments;
begin
  select * into s from public.settings;
  v_today := (now() at time zone s.timezone)::date;

  if length(btrim(coalesce(p_name, ''))) < 1 then perform public._fail('BAD_NAME', 'Please enter your name.'); end if;
  if not p_is_admin and coalesce(p_phone, '') = '' then perform public._fail('BAD_PHONE', 'Please enter a phone number.'); end if;

  if not p_is_admin then
    if s.online_booking_paused then
      perform public._fail('PAUSED', 'Online booking is paused right now. Please call the shop.');
    end if;
    if p_start < now() + make_interval(mins => s.lead_minutes) then
      perform public._fail('TOO_SOON', 'That time is too soon or has already passed.');
    end if;
    if (p_start at time zone s.timezone)::date > v_today + s.max_advance_days - 1 then
      perform public._fail('TOO_FAR', 'That date is too far ahead.');
    end if;
    -- (Per-IP rate limiting happens before this call, in record_booking_attempt,
    --  so failed attempts are counted too — they'd be rolled back here.)
  elsif p_start < now() - make_interval(mins => s.slot_minutes) then
    perform public._fail('PAST', 'That time has already passed.');
  end if;

  -- Serialize every write for this shop-local day, then check capacity.
  perform public._lock_day((p_start at time zone s.timezone)::date);
  select * into st from public._slot_state(p_start);

  if not p_is_admin then
    if exists (select 1 from public.appointments a
               where a.customer_phone = p_phone and a.status = 'confirmed' and a.start_at = p_start) then
      perform public._fail('DUPLICATE', 'You already have a booking at this time.');
    end if;
    if (select count(*) from public.appointments a
        where a.customer_phone = p_phone and a.status = 'confirmed' and a.start_at >= now())
       >= s.max_active_bookings_per_phone then
      perform public._fail('PHONE_LIMIT', 'You already have upcoming bookings. Please call the shop for more.');
    end if;
  end if;

  if st.capacity = 0 then perform public._fail('BLOCKED', 'That time is blocked.'); end if;
  if st.booked >= st.capacity or st.free_seat is null then
    perform public._fail('SLOT_FULL', 'Sorry — that time was just taken. Please pick another time.');
  end if;

  insert into public.appointments
    (customer_name, customer_phone, notes, service_id, start_at, end_at, seat, source, ip_hash)
  values
    (btrim(p_name), coalesce(p_phone, ''), coalesce(p_notes, ''), p_service_id, p_start, st.end_at,
     st.free_seat, p_source, p_ip_hash)
  returning * into v_row;
  return v_row;
end $$;

-- Called by the server before each public booking, in its own transaction, so the
-- attempt is counted even when the booking itself fails. Returns attempts in the last hour.
create or replace function public.record_booking_attempt(p_ip_hash text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.booking_attempts where created_at < now() - interval '1 day';
  insert into public.booking_attempts (ip_hash) values (p_ip_hash);
  select count(*) into n from public.booking_attempts
   where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  return n;
end $$;

-- Public booking. Returns only what the customer needs (incl. their secret token).
create or replace function public.book_appointment(
  p_name text, p_phone text, p_notes text, p_service_id uuid, p_start timestamptz, p_ip_hash text
) returns table (token text, start_at timestamptz, end_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare v public.appointments;
begin
  v := public._book(p_name, p_phone, p_notes, p_service_id, p_start, 'online', p_ip_hash, false);
  return query select v.token, v.start_at, v.end_at;
end $$;

-- Customer view of their own booking (token holder only).
create or replace function public.get_booking(p_token text)
returns table (customer_name text, customer_phone text, service_name text, start_at timestamptz,
               status public.appointment_status, can_cancel_online boolean)
language sql stable security definer set search_path = public as $$
  select a.customer_name, a.customer_phone, sv.name, a.start_at, a.status,
         a.status = 'confirmed'
           and (now() at time zone st.timezone)::date < (a.start_at at time zone st.timezone)::date
  from public.appointments a
  cross join public.settings st
  left join public.services sv on sv.id = a.service_id
  where a.token = p_token and length(p_token) >= 32;
$$;

-- Online cancellation until the end of the day before the appointment (shop-local).
create or replace function public.cancel_booking(p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  a public.appointments;
  tz text;
begin
  select timezone into tz from public.settings;
  select * into a from public.appointments where token = p_token and length(p_token) >= 32 for update;
  if not found then perform public._fail('NOT_FOUND', 'Booking not found.'); end if;
  if a.status <> 'confirmed' then perform public._fail('NOT_ACTIVE', 'This booking is not active.'); end if;
  if (now() at time zone tz)::date >= (a.start_at at time zone tz)::date then
    perform public._fail('SAME_DAY', 'Online cancellation closes the day before your appointment. Please call the shop.');
  end if;
  update public.appointments set status = 'cancelled', cancelled_by = 'customer' where id = a.id;
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Admin API (requires a signed-in user listed in admin_users)
-- ---------------------------------------------------------------------------

create or replace function public.admin_add_booking(
  p_name text, p_phone text, p_notes text, p_service_id uuid, p_start timestamptz
) returns public.appointments
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then perform public._fail('FORBIDDEN', 'Admin only.'); end if;
  return public._book(p_name, p_phone, p_notes, p_service_id, p_start, 'phone', null, true);
end $$;

create or replace function public.admin_update_booking(
  p_id uuid, p_name text, p_phone text, p_notes text, p_service_id uuid,
  p_start timestamptz, p_status public.appointment_status
) returns public.appointments
language plpgsql security definer set search_path = public as $$
declare
  cur public.appointments;
  st record;
  tz text;
  v_row public.appointments;
begin
  if not public.is_admin() then perform public._fail('FORBIDDEN', 'Admin only.'); end if;
  select timezone into tz from public.settings;
  select * into cur from public.appointments where id = p_id for update;
  if not found then perform public._fail('NOT_FOUND', 'Booking not found.'); end if;

  if p_status <> 'cancelled' and (p_start <> cur.start_at or cur.status = 'cancelled') then
    perform public._lock_day((p_start at time zone tz)::date);
    select * into st from public._slot_state(p_start, p_id);
    if st.capacity = 0 then perform public._fail('BLOCKED', 'That time is blocked.'); end if;
    if st.booked >= st.capacity or st.free_seat is null then
      perform public._fail('SLOT_FULL', 'That time is full.');
    end if;
    update public.appointments
      set start_at = p_start, end_at = st.end_at, seat = st.free_seat
      where id = p_id;
  end if;

  update public.appointments set
    customer_name = btrim(p_name),
    customer_phone = coalesce(p_phone, ''),
    notes = coalesce(p_notes, ''),
    service_id = p_service_id,
    status = p_status,
    cancelled_by = case when p_status = 'cancelled' and cur.status <> 'cancelled' then 'shop'
                        when p_status = 'cancelled' then cur.cancelled_by end
  where id = p_id
  returning * into v_row;
  return v_row;
end $$;

-- ---------------------------------------------------------------------------
-- Grants. Postgres grants EXECUTE to PUBLIC by default and Supabase also grants
-- anon/authenticated, so revoke explicitly, then grant only what each role needs.
-- ---------------------------------------------------------------------------

do $$
declare f text;
begin
  foreach f in array array[
    'public._fail(text, text)',
    'public._barbers_on(date)',
    'public._slot_state(timestamptz, uuid)',
    'public._lock_day(date)',
    'public._book(text, text, text, uuid, timestamptz, public.appointment_source, text, boolean)',
    'public.record_booking_attempt(text)',
    'public.book_appointment(text, text, text, uuid, timestamptz, text)',
    'public.get_booking(text)',
    'public.cancel_booking(text)',
    'public.admin_add_booking(text, text, text, uuid, timestamptz)',
    'public.admin_update_booking(uuid, text, text, text, uuid, timestamptz, public.appointment_status)',
    'public.get_availability(date, int)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- Anyone: open/taken slots only.
grant execute on function public.get_availability(date, int) to anon, authenticated, service_role;
-- Server only (service-role key never reaches the browser).
grant execute on function public.record_booking_attempt(text) to service_role;
grant execute on function public.book_appointment(text, text, text, uuid, timestamptz, text) to service_role;
grant execute on function public.get_booking(text) to service_role;
grant execute on function public.cancel_booking(text) to service_role;
-- Signed-in owner (the functions also check admin_users themselves).
grant execute on function public.admin_add_booking(text, text, text, uuid, timestamptz) to authenticated;
grant execute on function public.admin_update_booking(uuid, text, text, text, uuid, timestamptz, public.appointment_status) to authenticated;
grant execute on function public.is_admin() to authenticated;
