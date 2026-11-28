"use client";

// DEMO MODE storage: everything lives in this browser's localStorage.
// It never touches a server or real business data. Every write re-reads the
// latest saved state first and re-runs the same slot rules, so a second tab
// cannot overbook a slot that the first tab just took.

import { useSyncExternalStore } from "react";
import { buildDemoState } from "./demo-seed";
import {
  canCustomerCancel,
  checkSlot,
  MAX_ACTIVE_ONLINE_BOOKINGS_PER_PHONE,
  normalizePhone,
  validateContact,
  type BookingInput,
  type FieldErrors,
} from "./slots";
import { shopNow } from "./time";
import type {
  Appointment,
  AppointmentStatus,
  Block,
  DayHours,
  Service,
  Settings,
  ShopState,
  Weekday,
} from "./types";

// v2: sample data now includes past visits. Bumping the key re-seeds every device once.
const KEY = "sage-hill-demo-v2";

let cache: ShopState | null = null;
const listeners = new Set<() => void>();

function readStorage(): ShopState | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ShopState;
    return parsed?.version === 1 ? parsed : null;
  } catch {
    return null;
  }
}

function load(): ShopState {
  const stored = readStorage();
  // Re-seed when nothing is saved, or the sample data is from an earlier day.
  if (!stored || stored.seededOn < shopNow().date) {
    const fresh = buildDemoState();
    persist(fresh);
    return fresh;
  }
  return stored;
}

function persist(next: ShopState) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode / storage full: keep working in memory for this visit.
  }
}

function emit() {
  for (const l of listeners) l();
}

function update(fn: (s: ShopState) => ShopState) {
  const latest = readStorage() ?? cache ?? load();
  persist(fn(latest));
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = readStorage();
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): ShopState {
  if (!cache) cache = load();
  return cache;
}

/** Returns null during server render / first hydration pass. */
export function useShop(): ShopState | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

// ---------- "My bookings": booking codes saved on this device ----------
// No customer accounts: the device remembers the private codes of bookings made on it.
const MY_KEY = "sage-hill-my-bookings-v1";
let myCache: string[] | null = null;

function readMine(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(MY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function rememberMine(token: string) {
  const next = [...readMine().filter((t) => t !== token), token];
  myCache = next;
  try {
    window.localStorage.setItem(MY_KEY, JSON.stringify(next));
  } catch {}
  emit();
}

/** Booking codes made on this device (null during server render). */
export function useMyTokens(): string[] | null {
  return useSyncExternalStore(
    (cb) => {
      const unsub = subscribe(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === MY_KEY) {
          myCache = readMine();
          cb();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        unsub();
        window.removeEventListener("storage", onStorage);
      };
    },
    () => (myCache ??= readMine()),
    () => null,
  );
}

export { useNow } from "./now";

// ---------- operations ----------

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; fields?: FieldErrors };

const newId = () => crypto.randomUUID();
const newToken = () => crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().slice(0, 8);

export function createBooking(
  input: BookingInput,
  opts: { actor: "customer" | "admin"; source: "online" | "phone" },
): Result<Appointment> {
  const fields = validateContact(input, { phoneRequired: opts.actor === "customer" });
  if (Object.keys(fields).length) return { ok: false, error: "Please fix the highlighted fields.", fields };

  let result: Result<Appointment> = { ok: false, error: "Something went wrong." };
  update((state) => {
    const now = new Date();
    const slotError = checkSlot(state, input.date, input.time, now, { actor: opts.actor });
    if (slotError) {
      result = { ok: false, error: slotError, fields: { slot: slotError } };
      return state;
    }
    const phone = input.phone.trim() ? normalizePhone(input.phone)! : "";
    if (opts.actor === "customer") {
      const today = shopNow(now).date;
      const mine = state.appointments.filter(
        (a) => a.phone === phone && a.status === "confirmed" && a.date >= today,
      );
      if (mine.some((a) => a.date === input.date && a.time === input.time)) {
        result = { ok: false, error: "You already have a booking at this time." };
        return state;
      }
      if (mine.length >= MAX_ACTIVE_ONLINE_BOOKINGS_PER_PHONE) {
        result = {
          ok: false,
          error: `You already have ${mine.length} upcoming bookings. Please call the shop for more.`,
        };
        return state;
      }
    }
    const appointment: Appointment = {
      id: newId(),
      token: newToken(),
      name: input.name.trim(),
      phone,
      notes: (input.notes ?? "").trim(),
      serviceId: input.serviceId ?? null,
      date: input.date,
      time: input.time,
      status: "confirmed",
      source: opts.source,
      createdAt: now.toISOString(),
    };
    result = { ok: true, value: appointment };
    return { ...state, appointments: [...state.appointments, appointment] };
  });
  // (cast: TS can't see the assignment made inside the update callback)
  const final = result as Result<Appointment>;
  if (final.ok && opts.actor === "customer") rememberMine(final.value.token);
  return final;
}

export function findByToken(state: ShopState, token: string): Appointment | undefined {
  return state.appointments.find((a) => a.token === token);
}

export function cancelByToken(token: string): Result<Appointment> {
  let result: Result<Appointment> = { ok: false, error: "Booking not found." };
  update((state) => {
    const appt = findByToken(state, token);
    if (!appt) return state;
    if (!canCustomerCancel(appt, new Date())) {
      result = {
        ok: false,
        error: "Online cancellation closes the day before your appointment. Please call the shop.",
      };
      return state;
    }
    const updated: Appointment = { ...appt, status: "cancelled", cancelledBy: "customer" };
    result = { ok: true, value: updated };
    return { ...state, appointments: state.appointments.map((a) => (a.id === appt.id ? updated : a)) };
  });
  return result;
}

export function adminUpdateAppointment(
  id: string,
  patch: Partial<Pick<Appointment, "name" | "phone" | "notes" | "serviceId" | "date" | "time" | "status">>,
): Result<Appointment> {
  let result: Result<Appointment> = { ok: false, error: "Booking not found." };
  update((state) => {
    const current = state.appointments.find((a) => a.id === id);
    if (!current) return state;
    const next: Appointment = { ...current, ...patch };

    if (patch.name !== undefined || patch.phone !== undefined || patch.notes !== undefined) {
      const fields = validateContact(next, { phoneRequired: false });
      if (Object.keys(fields).length) {
        result = { ok: false, error: "Please fix the highlighted fields.", fields };
        return state;
      }
      next.phone = next.phone.trim() ? normalizePhone(next.phone)! : "";
      next.name = next.name.trim();
    }
    const moved = next.date !== current.date || next.time !== current.time;
    const reactivated = current.status === "cancelled" && next.status !== "cancelled";
    if (next.status !== "cancelled" && (moved || reactivated)) {
      const err = checkSlot(state, next.date, next.time, new Date(), { actor: "admin", excludeId: id });
      if (err) {
        result = { ok: false, error: err, fields: { slot: err } };
        return state;
      }
    }
    if (next.status === "cancelled" && current.status !== "cancelled") next.cancelledBy = "shop";
    if (next.status !== "cancelled") delete next.cancelledBy;
    result = { ok: true, value: next };
    return { ...state, appointments: state.appointments.map((a) => (a.id === id ? next : a)) };
  });
  return result;
}

export function setAppointmentStatus(id: string, status: AppointmentStatus) {
  return adminUpdateAppointment(id, { status });
}

export function addBlock(block: Omit<Block, "id">) {
  update((s) => ({ ...s, blocks: [...s.blocks, { ...block, id: newId() }] }));
}

export function removeBlocksAt(date: string, time: number) {
  update((s) => ({ ...s, blocks: s.blocks.filter((b) => !(b.date === date && b.time === time)) }));
}

export function setDayOverride(date: string, patch: { closed?: boolean; barbers?: number } | null) {
  update((s) => {
    const others = s.overrides.filter((o) => o.date !== date);
    if (!patch) return { ...s, overrides: others };
    const existing = s.overrides.find((o) => o.date === date) ?? { date };
    const merged = { ...existing, ...patch };
    if (merged.barbers === s.settings.defaultBarbers) delete merged.barbers;
    if (!merged.closed) delete merged.closed;
    const keep = merged.closed !== undefined || merged.barbers !== undefined;
    return { ...s, overrides: keep ? [...others, merged] : others };
  });
}

export function setWeekdayHours(day: Weekday, hours: DayHours | null) {
  update((s) => ({ ...s, hours: { ...s.hours, [day]: hours } }));
}

export function updateSettings(patch: Partial<Settings>) {
  update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
}

export function updateService(id: string, patch: Partial<Service>) {
  update((s) => ({ ...s, services: s.services.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}

export function addService() {
  update((s) => ({
    ...s,
    services: [...s.services, { id: newId(), name: "New service", description: "", enabled: false }],
  }));
}

export function removeService(id: string) {
  update((s) => ({ ...s, services: s.services.filter((x) => x.id !== id) }));
}

export function resetDemo() {
  persist(buildDemoState());
  emit();
}
