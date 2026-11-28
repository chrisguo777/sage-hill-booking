// Availability engine. Pure functions only — the same rules are used by the
// customer booking flow, the admin dashboard and (later) the server.

import type { Appointment, ShopState, SlotInfo } from "./types";
import { addDays, daysBetween, shopNow, weekdayOf } from "./time";

export function slotTimes(open: number, close: number, slotMinutes: number): number[] {
  const times: number[] = [];
  for (let t = open; t + slotMinutes <= close; t += slotMinutes) times.push(t);
  return times;
}

export function getDayConfig(state: ShopState, date: string) {
  const override = state.overrides.find((o) => o.date === date);
  const hours = state.hours[weekdayOf(date) as keyof ShopState["hours"]];
  const closed = !hours || !!override?.closed;
  const barbers = override?.barbers ?? state.settings.defaultBarbers;
  return { closed, hours, barbers, override };
}

export function activeAppointmentsAt(
  state: ShopState,
  date: string,
  time: number,
  excludeId?: string,
): Appointment[] {
  return state.appointments.filter(
    (a) => a.date === date && a.time === time && a.status !== "cancelled" && a.id !== excludeId,
  );
}

/** Minutes from "now" (Atlanta) until the given slot starts. Negative = already started. */
export function minutesUntil(date: string, time: number, now: Date): number {
  const n = shopNow(now);
  return daysBetween(n.date, date) * 1440 + time - n.minutes;
}

export function isWithinBookingWindow(state: ShopState, date: string, now: Date): boolean {
  const today = shopNow(now).date;
  return date >= today && date <= addDays(today, state.settings.maxAdvanceDays - 1);
}

export function getDaySlots(
  state: ShopState,
  date: string,
  now: Date,
  opts: { excludeId?: string; ignoreLead?: boolean } = {},
): SlotInfo[] {
  const cfg = getDayConfig(state, date);
  if (cfg.closed || !cfg.hours) return [];
  const lead = opts.ignoreLead ? 0 : state.settings.leadMinutes;

  return slotTimes(cfg.hours.open, cfg.hours.close, state.settings.slotMinutes).map((time) => {
    const blocks = state.blocks.filter((b) => b.date === date && b.time === time);
    const blockedSeats = Math.min(
      cfg.barbers,
      blocks.reduce((sum, b) => sum + (b.seats === "all" ? cfg.barbers : b.seats), 0),
    );
    const capacity = Math.max(0, cfg.barbers - blockedSeats);
    const booked = activeAppointmentsAt(state, date, time, opts.excludeId).length;
    const remaining = capacity - booked;
    const past = minutesUntil(date, time, now) < lead;
    const status = past ? "past" : capacity === 0 ? "blocked" : remaining <= 0 ? "full" : "available";
    return { time, barbers: cfg.barbers, blockedSeats, capacity, booked, remaining, status };
  });
}

export type DayStatus = "available" | "full" | "closed" | "past";

export function getBookableDays(state: ShopState, now: Date) {
  const today = shopNow(now).date;
  return Array.from({ length: state.settings.maxAdvanceDays }, (_, i) => {
    const date = addDays(today, i);
    const cfg = getDayConfig(state, date);
    if (cfg.closed) return { date, status: "closed" as DayStatus, openSlots: 0 };
    const slots = getDaySlots(state, date, now);
    const openSlots = slots.filter((s) => s.status === "available").length;
    const anyFuture = slots.some((s) => s.status !== "past");
    const status: DayStatus = openSlots > 0 ? "available" : anyFuture ? "full" : "past";
    return { date, status, openSlots };
  });
}

// ---------- validation ----------

export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export interface BookingInput {
  name: string;
  phone: string;
  notes?: string;
  serviceId?: string | null;
  date: string;
  time: number;
}

export type FieldErrors = Partial<Record<"name" | "phone" | "notes" | "slot", string>>;

export function validateContact(
  input: Pick<BookingInput, "name" | "phone" | "notes">,
  opts: { phoneRequired: boolean } = { phoneRequired: true },
): FieldErrors {
  const errors: FieldErrors = {};
  const name = input.name.trim();
  if (name.length < 1) errors.name = "Please enter your name.";
  else if (name.length > 80) errors.name = "Name is too long.";
  if (input.phone.trim() || opts.phoneRequired) {
    if (!normalizePhone(input.phone)) errors.phone = "Please enter a 10-digit US phone number.";
  }
  if ((input.notes ?? "").length > 500) errors.notes = "Notes must be 500 characters or less.";
  return errors;
}

/**
 * Checks whether a slot can take one more appointment.
 * Customers must respect the booking window and minimum notice;
 * the owner ("admin") may book any future day but never over capacity.
 */
export function checkSlot(
  state: ShopState,
  date: string,
  time: number,
  now: Date,
  opts: { actor: "customer" | "admin"; excludeId?: string },
): string | null {
  const cfg = getDayConfig(state, date);
  if (cfg.closed) return "The shop is closed on this day.";
  const slots = getDaySlots(state, date, now, {
    excludeId: opts.excludeId,
    ignoreLead: opts.actor === "admin",
  });
  const slot = slots.find((s) => s.time === time);
  if (!slot) return "That time is outside business hours.";

  if (opts.actor === "customer") {
    if (state.settings.onlineBookingPaused) return ONLINE_PAUSED_MESSAGE;
    if (!isWithinBookingWindow(state, date, now))
      return `Bookings are available up to ${state.settings.maxAdvanceDays} days ahead.`;
    if (slot.status === "past") return "That time is too soon or has already passed.";
  } else if (minutesUntil(date, time, now) < -state.settings.slotMinutes) {
    return "That time has already passed.";
  }

  if (slot.capacity === 0) return "That time is blocked.";
  if (slot.remaining <= 0) return "Sorry — that time was just taken. Please pick another time.";
  return null;
}

/** Customers can cancel online until the end of the day before the appointment. */
export function canCustomerCancel(appt: Appointment, now: Date): boolean {
  return appt.status === "confirmed" && shopNow(now).date < appt.date;
}

export const MAX_ACTIVE_ONLINE_BOOKINGS_PER_PHONE = 2;

export const ONLINE_PAUSED_MESSAGE = "Online booking is paused right now. Please call the shop.";

/**
 * True when this phone number has no earlier (non-cancelled) appointment —
 * lets the owner spot unfamiliar numbers among online bookings.
 */
export function isFirstVisit(state: ShopState, appt: Appointment): boolean {
  if (!appt.phone) return false;
  return !state.appointments.some(
    (a) =>
      a.id !== appt.id &&
      a.phone === appt.phone &&
      a.status !== "cancelled" &&
      (a.date < appt.date || (a.date === appt.date && a.time < appt.time)),
  );
}
