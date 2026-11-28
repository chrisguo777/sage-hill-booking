"use client";

// PRODUCTION storage (NEXT_PUBLIC_DEMO_MODE=false).
//
// Customers: the browser never talks to Supabase. It reads an anonymised
// snapshot from /api/public-state (open/taken seats only, plus the customer's
// own bookings by secret token) and books/cancels through /api/bookings*.
// The database re-checks every rule under a per-day lock, so the snapshot only
// has to be "fresh enough" for display.
//
// Owner: signs in with Supabase Auth (email + password) using the public anon
// key. Row-level security lets only users listed in admin_users read or change
// anything; appointment writes go through the admin_* database functions.

import { useSyncExternalStore } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  APPOINTMENT_COLUMNS,
  buildState,
  mapAppointment,
  mapBlock,
  minutesToTime,
  SETTINGS_COLUMNS,
  settingsPatchToRow,
  slotIso,
  type AppointmentRow,
  type BlockRow,
  type HoursRow,
  type OverrideRow,
  type ServiceRow,
  type SettingsRow,
} from "./db-mapping";
import type { Result } from "./demo-store";
import { normalizePhone, validateContact, type BookingInput, type FieldErrors } from "./slots";
import { addDays, shopLocalToUtc, shopNow } from "./time";
import type { Appointment, AppointmentStatus, Block, DayHours, Service, Settings, ShopState, Weekday } from "./types";

// ---------- tiny observable ----------

function signal<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(cb: () => void) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/** Starts `start` when the first component subscribes and `stop`s after the last one leaves. */
function refCounted(start: () => () => void) {
  let count = 0;
  let stop: (() => void) | null = null;
  return () => {
    if (count++ === 0) stop = start();
    return () => {
      if (--count === 0 && stop) {
        stop();
        stop = null;
      }
    };
  };
}

function poll(refresh: () => void, ms: number) {
  refresh();
  const timer = setInterval(() => document.visibilityState === "visible" && refresh(), ms);
  const onVisible = () => document.visibilityState === "visible" && refresh();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Database errors codes that mean "pick another time" — the UI sends the customer back to the time list. */
const SLOT_CODES = new Set(["SLOT_FULL", "BLOCKED", "TOO_SOON", "TOO_FAR", "CLOSED", "NOT_A_SLOT", "PAST"]);

const NETWORK_ERROR = "We couldn't reach the booking system. Please check your connection, or call the shop.";

// =====================================================================
// Customers
// =====================================================================

const publicState = signal<ShopState | null>(null);
const publicError = signal<string | null>(null);
const queriedTokens = signal<ReadonlySet<string>>(new Set());
const extraTokens = new Set<string>();
let publicGen = 0;

// "My bookings": secret codes of bookings made on this device (no customer accounts).
// A different key from Demo Mode so demo codes never mix with real ones.
const MY_KEY = "sage-hill-my-bookings-live-v1";
let myCache: string[] | null = null;
const myListeners = new Set<() => void>();

function readMine(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(MY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function rememberMine(token: string) {
  const next = [...readMine().filter((t) => t !== token), token].slice(-20);
  myCache = next;
  try {
    window.localStorage.setItem(MY_KEY, JSON.stringify(next));
  } catch {}
  myListeners.forEach((l) => l());
}

function subscribeMine(cb: () => void) {
  myListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === MY_KEY) {
      myCache = readMine();
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    myListeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useMyTokens(): string[] | null {
  return useSyncExternalStore(subscribeMine, () => (myCache ??= readMine()), () => null);
}

export async function refreshPublic(): Promise<void> {
  const gen = ++publicGen;
  const tokens = [...new Set([...(myCache ??= readMine()), ...extraTokens])];
  try {
    const res = await fetch("/api/public-state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tokens }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`public-state ${res.status}`);
    const state = (await res.json()) as ShopState;
    if (gen !== publicGen) return; // a newer refresh is on its way
    publicState.set(state);
    publicError.set(null);
    queriedTokens.set(new Set(tokens));
  } catch (e) {
    console.error(e);
    if (gen === publicGen && !publicState.get()) {
      publicError.set("We couldn't load available times right now.");
    }
  }
}

const subscribePublicPolling = refCounted(() => poll(() => void refreshPublic(), 60_000));

function subscribePublic(cb: () => void) {
  const a = publicState.subscribe(cb);
  const b = publicError.subscribe(cb);
  const c = queriedTokens.subscribe(cb);
  const stop = subscribePublicPolling();
  return () => {
    a();
    b();
    c();
    stop();
  };
}

export function usePublicShop(): ShopState | null {
  return useSyncExternalStore(subscribePublic, publicState.get, () => null);
}

export function usePublicError(): string | null {
  return useSyncExternalStore(subscribePublic, publicError.get, () => null);
}

/** Also load this booking (e.g. opened from its private link on another device). */
export function watchToken(token: string) {
  if (!token || extraTokens.has(token)) return;
  extraTokens.add(token);
  void refreshPublic();
}

/** True once a snapshot that included this token has arrived (so "not found" is real). */
export function useTokenQueried(token: string): boolean {
  return useSyncExternalStore(
    subscribePublic,
    () => queriedTokens.get().has(token),
    () => false,
  );
}

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

async function customerCreate(input: BookingInput): Promise<Result<Appointment>> {
  const fields = validateContact(input, { phoneRequired: true });
  if (Object.keys(fields).length) return { ok: false, error: "Please fix the highlighted fields.", fields };
  try {
    const { ok, data } = await postJson("/api/bookings", {
      name: input.name,
      phone: input.phone,
      notes: input.notes ?? "",
      serviceId: input.serviceId ?? null,
      date: input.date,
      time: input.time,
    });
    if (!ok) {
      await refreshPublic(); // show what's really open now
      const error = typeof data.error === "string" ? data.error : "Something went wrong. Please try again.";
      const code = typeof data.code === "string" ? data.code : "";
      return {
        ok: false,
        error,
        fields: SLOT_CODES.has(code) ? { slot: error } : (data.fields as FieldErrors | undefined),
      };
    }
    const token = String(data.token);
    rememberMine(token);
    await refreshPublic();
    const saved = publicState.get()?.appointments.find((a) => a.token === token);
    return {
      ok: true,
      value: saved ?? {
        id: token,
        token,
        name: input.name.trim(),
        phone: normalizePhone(input.phone) ?? input.phone,
        notes: (input.notes ?? "").trim(),
        serviceId: input.serviceId ?? null,
        date: input.date,
        time: input.time,
        status: "confirmed",
        source: "online",
        createdAt: new Date().toISOString(),
      },
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: NETWORK_ERROR };
  }
}

export async function cancelByToken(token: string): Promise<Result<Appointment>> {
  try {
    const { ok, data } = await postJson("/api/bookings/cancel", { token });
    await refreshPublic();
    const appt = publicState.get()?.appointments.find((a) => a.token === token);
    if (!ok) return { ok: false, error: typeof data.error === "string" ? data.error : "Couldn't cancel." };
    return appt ? { ok: true, value: appt } : { ok: false, error: "Booking not found." };
  } catch (e) {
    console.error(e);
    return { ok: false, error: NETWORK_ERROR };
  }
}

// =====================================================================
// Owner
// =====================================================================

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const ownerLoginConfigured = !!SUPABASE_URL && !!SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;
function sb(): SupabaseClient {
  if (!ownerLoginConfigured) throw new Error("Supabase is not configured.");
  client ??= createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "sage-hill-owner-auth" },
  });
  return client;
}

export type OwnerStatus =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "not-owner"; email: string }
  | { status: "owner"; email: string };

const owner = signal<OwnerStatus>({ status: "loading" });
const LOADING: OwnerStatus = { status: "loading" };

function setOwner(next: OwnerStatus) {
  const cur = owner.get();
  const same = cur.status === next.status && ("email" in cur ? cur.email : "") === ("email" in next ? next.email : "");
  if (!same) owner.set(next);
}

async function resolveOwner(session: { user: { email?: string } } | null) {
  if (!session) {
    setOwner({ status: "signed-out" });
    adminState.set(null);
    return;
  }
  const email = session.user.email ?? "";
  const { data, error } = await sb().rpc("is_admin");
  if (error) {
    console.error(error);
    adminError.set("Couldn't check your account. Please reload the page.");
  }
  setOwner(data === true ? { status: "owner", email } : { status: "not-owner", email });
}

const subscribeAuth = refCounted(() => {
  if (!ownerLoginConfigured) {
    setOwner({ status: "signed-out" });
    return () => {};
  }
  void sb()
    .auth.getSession()
    .then(({ data }) => resolveOwner(data.session));
  const { data } = sb().auth.onAuthStateChange((event, session) => {
    // Supabase advises not to call other Supabase methods inside this callback; defer.
    if (event === "SIGNED_IN" || event === "SIGNED_OUT") setTimeout(() => void resolveOwner(session), 0);
  });
  return () => data.subscription.unsubscribe();
});

// Subscribe functions must keep the same identity across renders: React re-subscribes
// whenever it changes, and re-subscribing here restarts the auth check.
function subscribeOwner(cb: () => void) {
  const a = owner.subscribe(cb);
  const b = subscribeAuth();
  return () => {
    a();
    b();
  };
}

export function useOwner(): OwnerStatus {
  return useSyncExternalStore(subscribeOwner, owner.get, () => LOADING);
}

export async function signInOwner(email: string, password: string): Promise<string | null> {
  try {
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return null;
    if (/invalid login credentials/i.test(error.message)) return "Wrong email or password.";
    if (/fetch|network/i.test(error.message)) return "Couldn't reach the login service. Please check your connection.";
    if (error.status === 429) return "Too many tries. Please wait a few minutes and try again.";
    return error.message;
  } catch (e) {
    console.error(e);
    return "Couldn't reach the login service. Please check your connection.";
  }
}

export async function signOutOwner() {
  try {
    await sb().auth.signOut();
  } finally {
    adminState.set(null);
    setOwner({ status: "signed-out" });
  }
}

// ---------- owner data ----------

const adminState = signal<ShopState | null>(null);
const adminError = signal<string | null>(null);
let errorHandler: ((message: string) => void) | null = null;
let pendingWrites = 0;
let writeGen = 0;
const serviceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const servicePatches = new Map<string, Partial<Service>>();

export function setAdminErrorHandler(fn: ((message: string) => void) | null) {
  errorHandler = fn;
}

function report(message: string) {
  if (errorHandler) errorHandler(message);
  else console.error(message);
}

function friendly(error: { message?: string; details?: string | null; code?: string }): string {
  if (error.message && /^[A-Z_]+$/.test(error.message) && error.details) return error.details;
  console.error("Database error", error);
  if (error.code === "23514") return "That value isn't allowed.";
  if (error.code === "42501" || /permission|row-level/i.test(error.message ?? "")) {
    return "You don't have permission to change this. Try signing in again.";
  }
  return "Couldn't save. Please check your connection and try again.";
}

/** Appointments from this many days back are loaded, so "New customer" can look at recent history. */
const HISTORY_DAYS = 180;

async function loadAppointments(db: SupabaseClient, since: string): Promise<AppointmentRow[]> {
  const rows: AppointmentRow[] = [];
  const page = 1000; // Supabase returns at most 1000 rows per request by default
  for (let offset = 0; ; offset += page) {
    const { data, error } = await db
      .from("appointments")
      .select(APPOINTMENT_COLUMNS)
      .gte("start_at", since)
      .order("start_at")
      .order("id")
      .range(offset, offset + page - 1)
      .returns<AppointmentRow[]>();
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < page) return rows;
  }
}

export async function refreshAdmin(): Promise<void> {
  if (pendingWrites > 0 || serviceTimers.size > 0) return; // the write's own refresh follows
  const gen = writeGen;
  const db = sb();
  const today = shopNow().date;
  const since = shopLocalToUtc(addDays(today, -HISTORY_DAYS), 0).toISOString();
  try {
    const [settings, hours, overrides, services, blocks, appointments] = await Promise.all([
      db.from("settings").select(SETTINGS_COLUMNS).single<SettingsRow>(),
      db.from("business_hours").select("weekday, open_time, close_time").returns<HoursRow[]>(),
      db.from("day_overrides").select("day, closed, barbers").gte("day", addDays(today, -HISTORY_DAYS)).returns<OverrideRow[]>(),
      db.from("services").select("id, name, description, price, enabled, sort_order").returns<ServiceRow[]>(),
      db.from("blocked_times").select("id, start_at, seats, reason").gte("start_at", since).returns<BlockRow[]>(),
      loadAppointments(db, since),
    ]);
    for (const r of [settings, hours, overrides, services, blocks]) if (r.error) throw r.error;
    if (gen !== writeGen || pendingWrites > 0) return; // stale: a local change happened meanwhile
    adminState.set(
      buildState({
        settings: settings.data!,
        hours: hours.data ?? [],
        overrides: overrides.data ?? [],
        services: services.data ?? [],
        blocks: (blocks.data ?? []).map((b) => mapBlock(b, { includeReason: true })),
        appointments: appointments.map(mapAppointment),
      }),
    );
    adminError.set(null);
  } catch (e) {
    console.error(e);
    if (!adminState.get()) adminError.set("Couldn't load the schedule. Please check your connection.");
    else report("Couldn't refresh — showing the last loaded schedule.");
  }
}

const subscribeAdminPolling = refCounted(() => poll(() => void refreshAdmin(), 30_000));

function subscribeAdmin(cb: () => void) {
  const a = adminState.subscribe(cb);
  const b = adminError.subscribe(cb);
  const stop = subscribeAdminPolling();
  return () => {
    a();
    b();
    stop();
  };
}

export function useAdminShop(): ShopState | null {
  return useSyncExternalStore(subscribeAdmin, adminState.get, () => null);
}

export function useAdminError(): string | null {
  return useSyncExternalStore(subscribeAdmin, adminError.get, () => null);
}

/** Apply a change locally right away so taps feel instant; the database write follows. */
function optimistic(fn: (s: ShopState) => ShopState) {
  const s = adminState.get();
  writeGen++;
  if (s) adminState.set(fn(s));
}

async function write(op: () => PromiseLike<{ error: { message?: string; details?: string | null; code?: string } | null }>) {
  pendingWrites++;
  try {
    const { error } = await op();
    if (error) {
      report(friendly(error));
      return false;
    }
    return true;
  } catch (e) {
    console.error(e);
    report("Couldn't save. Please check your connection and try again.");
    return false;
  } finally {
    pendingWrites--;
    if (pendingWrites === 0) void refreshAdmin();
  }
}

function slotResult(error: { message?: string; details?: string | null; code?: string }): Result<Appointment> {
  const message = friendly(error);
  return { ok: false, error: message, fields: SLOT_CODES.has(error.message ?? "") ? { slot: message } : undefined };
}

async function adminCreate(input: BookingInput): Promise<Result<Appointment>> {
  const fields = validateContact(input, { phoneRequired: false });
  if (Object.keys(fields).length) return { ok: false, error: "Please fix the highlighted fields.", fields };
  const phone = input.phone.trim() ? normalizePhone(input.phone)! : "";
  pendingWrites++;
  try {
    const { data, error } = await sb().rpc("admin_add_booking", {
      p_name: input.name.trim(),
      p_phone: phone,
      p_notes: (input.notes ?? "").trim(),
      p_service_id: input.serviceId ?? null,
      p_start: slotIso(input.date, input.time),
    });
    if (error) return slotResult(error);
    const appt = mapAppointment(data as AppointmentRow);
    optimistic((s) => ({ ...s, appointments: [...s.appointments, appt] }));
    return { ok: true, value: appt };
  } catch (e) {
    console.error(e);
    return { ok: false, error: NETWORK_ERROR };
  } finally {
    pendingWrites--;
    if (pendingWrites === 0) void refreshAdmin();
  }
}

export async function adminUpdateAppointment(
  id: string,
  patch: Partial<Pick<Appointment, "name" | "phone" | "notes" | "serviceId" | "date" | "time" | "status">>,
): Promise<Result<Appointment>> {
  const current = adminState.get()?.appointments.find((a) => a.id === id);
  if (!current) return { ok: false, error: "Booking not found." };
  const next = { ...current, ...patch };
  const fields = validateContact(next, { phoneRequired: false });
  if (Object.keys(fields).length) return { ok: false, error: "Please fix the highlighted fields.", fields };
  pendingWrites++;
  try {
    const { data, error } = await sb().rpc("admin_update_booking", {
      p_id: id,
      p_name: next.name.trim(),
      p_phone: next.phone.trim() ? normalizePhone(next.phone)! : "",
      p_notes: next.notes.trim(),
      p_service_id: next.serviceId,
      p_start: slotIso(next.date, next.time),
      p_status: next.status,
    });
    if (error) return slotResult(error);
    const saved = mapAppointment(data as AppointmentRow);
    optimistic((s) => ({ ...s, appointments: s.appointments.map((a) => (a.id === id ? saved : a)) }));
    return { ok: true, value: saved };
  } catch (e) {
    console.error(e);
    return { ok: false, error: NETWORK_ERROR };
  } finally {
    pendingWrites--;
    if (pendingWrites === 0) void refreshAdmin();
  }
}

export function createBooking(
  input: BookingInput,
  opts: { actor: "customer" | "admin"; source: "online" | "phone" },
): Promise<Result<Appointment>> {
  return opts.actor === "admin" ? adminCreate(input) : customerCreate(input);
}

/** Quick action from the schedule (e.g. Cancel) — no form to show errors in, so report them. */
export async function setAppointmentStatus(id: string, status: AppointmentStatus) {
  const res = await adminUpdateAppointment(id, { status });
  if (!res.ok) report(res.error);
  return res;
}

export function addBlock(block: Omit<Block, "id">) {
  optimistic((s) => ({ ...s, blocks: [...s.blocks, { ...block, id: `pending-${Date.now()}` }] }));
  return write(() =>
    sb()
      .from("blocked_times")
      .insert({
        start_at: slotIso(block.date, block.time),
        seats: block.seats === "all" ? null : block.seats,
        reason: block.reason ?? null,
      }),
  );
}

export function removeBlocksAt(date: string, time: number) {
  optimistic((s) => ({ ...s, blocks: s.blocks.filter((b) => !(b.date === date && b.time === time)) }));
  return write(() => sb().from("blocked_times").delete().eq("start_at", slotIso(date, time)));
}

export function setDayOverride(date: string, patch: { closed?: boolean; barbers?: number } | null) {
  const s = adminState.get();
  if (!s) return Promise.resolve(false);
  const existing = s.overrides.find((o) => o.date === date) ?? { date };
  const merged = patch ? { ...existing, ...patch } : { date };
  if (merged.barbers === s.settings.defaultBarbers) delete merged.barbers;
  if (!merged.closed) delete merged.closed;
  const keep = merged.closed !== undefined || merged.barbers !== undefined;
  optimistic((st) => {
    const others = st.overrides.filter((o) => o.date !== date);
    return { ...st, overrides: keep ? [...others, merged] : others };
  });
  return write(() =>
    keep
      ? sb()
          .from("day_overrides")
          .upsert({ day: date, closed: !!merged.closed, barbers: merged.barbers ?? null })
      : sb().from("day_overrides").delete().eq("day", date),
  );
}

export function setWeekdayHours(day: Weekday, hours: DayHours | null) {
  optimistic((s) => ({ ...s, hours: { ...s.hours, [day]: hours } }));
  return write(() =>
    sb()
      .from("business_hours")
      .update({
        open_time: hours ? minutesToTime(hours.open) : null,
        close_time: hours ? minutesToTime(hours.close) : null,
      })
      .eq("weekday", day),
  );
}

export function updateSettings(patch: Partial<Settings>) {
  optimistic((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  return write(() =>
    sb()
      .from("settings")
      .update({ ...settingsPatchToRow(patch), updated_at: new Date().toISOString() })
      .eq("id", true),
  );
}

/** Service fields are edited as you type, so writes are batched per service. */
export function updateService(id: string, patch: Partial<Service>) {
  optimistic((s) => ({ ...s, services: s.services.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  servicePatches.set(id, { ...servicePatches.get(id), ...patch });
  clearTimeout(serviceTimers.get(id));
  serviceTimers.set(
    id,
    setTimeout(() => {
      serviceTimers.delete(id);
      const p = servicePatches.get(id) ?? {};
      servicePatches.delete(id);
      const row: Record<string, unknown> = {};
      if (p.name !== undefined) {
        if (!p.name.trim()) {
          report("A service needs a name — the old name is kept until you type one.");
        } else row.name = p.name.trim().slice(0, 80);
      }
      if (p.description !== undefined) row.description = p.description.slice(0, 300);
      if ("price" in p) row.price = p.price?.trim() ? p.price.trim().slice(0, 20) : null;
      if (p.enabled !== undefined) row.enabled = p.enabled;
      if (Object.keys(row).length === 0) {
        void refreshAdmin();
        return;
      }
      void write(() => sb().from("services").update(row).eq("id", id));
    }, 700),
  );
}

export function addService() {
  const count = adminState.get()?.services.length ?? 0;
  return write(() =>
    sb()
      .from("services")
      .insert({ name: "New service", description: "", enabled: false, sort_order: count + 1 }),
  );
}

export function removeService(id: string) {
  clearTimeout(serviceTimers.get(id));
  serviceTimers.delete(id);
  servicePatches.delete(id);
  optimistic((s) => ({ ...s, services: s.services.filter((x) => x.id !== id) }));
  return write(() => sb().from("services").delete().eq("id", id));
}
