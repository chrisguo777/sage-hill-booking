import { describe, expect, it } from "vitest";
import { defaultState } from "./demo-seed";
import {
  canCustomerCancel,
  checkSlot,
  getBookableDays,
  getDaySlots,
  isFirstVisit,
  normalizePhone,
  validateContact,
} from "./slots";
import { addDays, shopLocalToUtc, shopNow } from "./time";
import type { Appointment, ShopState } from "./types";

// 2026-11-20 is a Friday. 13:00 UTC = 8:00 AM in Atlanta (EST, UTC-5).
const FRI_8AM = new Date("2026-11-20T13:00:00Z");
const FRI = "2026-11-20";
const SAT = "2026-11-21";
const SUN = "2026-11-22";
const MON = "2026-11-23";
const TUE = "2026-11-24";

function state(): ShopState {
  return defaultState(FRI);
}

function booking(date: string, hour: number, extra: Partial<Appointment> = {}): Appointment {
  return {
    id: Math.random().toString(36).slice(2),
    token: Math.random().toString(36).slice(2),
    name: "Test Person",
    phone: "(404) 555-0100",
    notes: "",
    serviceId: null,
    date,
    time: hour * 60,
    status: "confirmed",
    source: "online",
    createdAt: new Date().toISOString(),
    ...extra,
  };
}

describe("timezone", () => {
  it("reads Atlanta time regardless of the machine timezone", () => {
    expect(shopNow(FRI_8AM)).toEqual({ date: FRI, minutes: 480 });
    // 3:30 AM UTC on Nov 21 is still 10:30 PM Nov 20 in Atlanta.
    expect(shopNow(new Date("2026-11-21T03:30:00Z"))).toEqual({ date: FRI, minutes: 1350 });
  });

  it("handles daylight saving (EDT, UTC-4) in summer", () => {
    expect(shopNow(new Date("2026-07-10T12:00:00Z"))).toEqual({ date: "2026-07-10", minutes: 480 });
  });

  it("converts Atlanta local time to UTC in winter and summer", () => {
    expect(shopLocalToUtc("2026-11-20", 600).toISOString()).toBe("2026-11-20T15:00:00.000Z"); // EST
    expect(shopLocalToUtc("2026-07-10", 600).toISOString()).toBe("2026-07-10T14:00:00.000Z"); // EDT
    expect(shopLocalToUtc("2026-03-08", 600).toISOString()).toBe("2026-03-08T14:00:00.000Z"); // DST start day
    expect(shopLocalToUtc("2026-11-01", 480).toISOString()).toBe("2026-11-01T13:00:00.000Z"); // DST end day
  });

  it("adds days across month boundaries", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-07", 1)).toBe("2026-03-08"); // DST start day
  });
});

describe("business hours", () => {
  it("offers hourly slots 8 AM–2 PM on weekdays (last slot ends at 3 PM close)", () => {
    const slots = getDaySlots(state(), TUE, FRI_8AM);
    expect(slots.map((s) => s.time / 60)).toEqual([8, 9, 10, 11, 12, 13, 14]);
  });

  it("offers 8 AM–12 PM on Saturday", () => {
    const slots = getDaySlots(state(), SAT, FRI_8AM);
    expect(slots.map((s) => s.time / 60)).toEqual([8, 9, 10, 11, 12]);
  });

  it("has no slots on Sunday or Monday", () => {
    expect(getDaySlots(state(), SUN, FRI_8AM)).toEqual([]);
    expect(getDaySlots(state(), MON, FRI_8AM)).toEqual([]);
  });

  it("respects a day marked closed by the owner", () => {
    const s = state();
    s.overrides.push({ date: TUE, closed: true });
    expect(getDaySlots(s, TUE, FRI_8AM)).toEqual([]);
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toMatch(/closed/);
  });

  it("uses edited hours", () => {
    const s = state();
    s.hours[2] = { open: 600, close: 720 }; // Tue 10–12
    expect(getDaySlots(s, TUE, FRI_8AM).map((x) => x.time / 60)).toEqual([10, 11]);
  });
});

describe("past times and booking window", () => {
  it("disables slots within the 1-hour minimum notice", () => {
    const slots = getDaySlots(state(), FRI, FRI_8AM);
    expect(slots.find((s) => s.time === 480)!.status).toBe("past"); // 8 AM now
    expect(slots.find((s) => s.time === 540)!.status).toBe("available"); // exactly 60 min away
    const at815 = new Date("2026-11-20T13:15:00Z");
    expect(getDaySlots(state(), FRI, at815).find((s) => s.time === 540)!.status).toBe("past");
  });

  it("shows only 14 days, starting today", () => {
    const days = getBookableDays(state(), FRI_8AM);
    expect(days).toHaveLength(14);
    expect(days[0].date).toBe(FRI);
    expect(days[13].date).toBe(addDays(FRI, 13));
    expect(checkSlot(state(), addDays(FRI, 14), 600, FRI_8AM, { actor: "customer" })).toMatch(/days ahead|closed/);
  });

  it("rejects past dates", () => {
    expect(checkSlot(state(), "2026-11-19", 600, FRI_8AM, { actor: "customer" })).not.toBeNull();
  });
});

describe("capacity (2 barbers)", () => {
  it("allows two bookings per hour and rejects the third", () => {
    const s = state();
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toBeNull();
    s.appointments.push(booking(TUE, 10));
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toBeNull();
    s.appointments.push(booking(TUE, 10));
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toMatch(/taken/);
  });

  it("allows only one booking per hour on a 1-barber day", () => {
    const s = state();
    s.overrides.push({ date: TUE, barbers: 1 });
    s.appointments.push(booking(TUE, 10));
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toMatch(/taken/);
    expect(checkSlot(s, TUE, 660, FRI_8AM, { actor: "customer" })).toBeNull();
  });

  it("ignores cancelled bookings", () => {
    const s = state();
    s.appointments.push(booking(TUE, 10), booking(TUE, 10, { status: "cancelled" }));
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toBeNull();
  });

  it("phone bookings take seats just like online ones", () => {
    const s = state();
    s.appointments.push(booking(TUE, 10, { source: "phone" }), booking(TUE, 10, { source: "phone" }));
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toMatch(/taken/);
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "admin" })).toMatch(/taken/);
  });
});

describe("blocked time", () => {
  it("blocking one seat leaves one seat", () => {
    const s = state();
    s.blocks.push({ id: "b", date: TUE, time: 600, seats: 1 });
    const slot = getDaySlots(s, TUE, FRI_8AM).find((x) => x.time === 600)!;
    expect(slot.capacity).toBe(1);
    s.appointments.push(booking(TUE, 10));
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toMatch(/taken/);
  });

  it("blocking the whole hour removes it", () => {
    const s = state();
    s.blocks.push({ id: "b", date: TUE, time: 600, seats: "all" });
    const slot = getDaySlots(s, TUE, FRI_8AM).find((x) => x.time === 600)!;
    expect(slot.status).toBe("blocked");
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "admin" })).toMatch(/blocked/);
  });
});

describe("cancellation rule", () => {
  it("customers can cancel until the day before", () => {
    expect(canCustomerCancel(booking(SAT, 10), FRI_8AM)).toBe(true);
    expect(canCustomerCancel(booking(FRI, 14), FRI_8AM)).toBe(false);
    expect(canCustomerCancel(booking(SAT, 10, { status: "cancelled" }), FRI_8AM)).toBe(false);
  });
});

describe("online booking pause", () => {
  it("blocks customers but not the owner", () => {
    const s = state();
    s.settings.onlineBookingPaused = true;
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "customer" })).toMatch(/paused/);
    expect(checkSlot(s, TUE, 600, FRI_8AM, { actor: "admin" })).toBeNull();
  });
});

describe("first-visit flag", () => {
  it("flags a phone number with no earlier visits", () => {
    const s = state();
    const first = booking(TUE, 10, { phone: "(404) 555-0111" });
    s.appointments.push(first);
    expect(isFirstVisit(s, first)).toBe(true);
  });

  it("does not flag a returning customer, but ignores cancelled history", () => {
    const s = state();
    const past = booking("2026-11-10", 9, { phone: "(404) 555-0111", status: "completed" });
    const cancelledPast = booking("2026-11-03", 9, { phone: "(404) 555-0122", status: "cancelled" });
    const a = booking(TUE, 10, { phone: "(404) 555-0111" });
    const b = booking(TUE, 11, { phone: "(404) 555-0122" });
    s.appointments.push(past, cancelledPast, a, b);
    expect(isFirstVisit(s, a)).toBe(false);
    expect(isFirstVisit(s, b)).toBe(true);
  });
});

describe("validation", () => {
  it("normalizes US phone numbers", () => {
    expect(normalizePhone("404-555-0123")).toBe("(404) 555-0123");
    expect(normalizePhone("+1 (404) 555 0123")).toBe("(404) 555-0123");
    expect(normalizePhone("555-0123")).toBeNull();
  });

  it("requires name and phone for customers", () => {
    expect(validateContact({ name: "", phone: "" })).toMatchObject({ name: expect.any(String), phone: expect.any(String) });
    expect(validateContact({ name: "Jo Smith", phone: "4045550123" })).toEqual({});
    expect(validateContact({ name: "Jo Smith", phone: "" }, { phoneRequired: false })).toEqual({});
  });
});
