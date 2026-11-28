// Sample data for the demo. Everything is generated relative to "today" in
// Atlanta so the demo always shows a realistic, busy-looking day.
// All names are fictional; phone numbers use the reserved 555-01xx range.

import type { Appointment, Block, ShopState } from "./types";
import { getDayConfig } from "./slots";
import { addDays, shopNow } from "./time";

export function defaultState(today: string): ShopState {
  return {
    version: 1,
    seededOn: today,
    settings: {
      slotMinutes: 60,
      leadMinutes: 60,
      maxAdvanceDays: 14,
      defaultBarbers: 2,
      servicesEnabled: true,
      onlineBookingPaused: false,
    },
    hours: {
      0: null,
      1: null,
      2: { open: 480, close: 900 },
      3: { open: 480, close: 900 },
      4: { open: 480, close: 900 },
      5: { open: 480, close: 900 },
      6: { open: 480, close: 780 },
    },
    overrides: [],
    blocks: [],
    services: [
      {
        id: "haircut",
        name: "Classic Haircut",
        description: "A traditional cut, finished the old-school way.",
        enabled: true,
      },
      {
        id: "beard",
        name: "Beard Trim",
        description: "Shape-up and tidy for beards of any length.",
        enabled: true,
      },
      {
        id: "shave",
        name: "Traditional Shave",
        description: "A classic hot-towel style shave.",
        enabled: true,
      },
    ],
    appointments: [],
  };
}

const id = () => crypto.randomUUID();
const token = () => crypto.randomUUID().replace(/-/g, "");

function appt(
  date: string,
  hour: number,
  name: string,
  phone: string,
  source: "online" | "phone",
  serviceId: string | null,
  notes = "",
): Appointment {
  return {
    id: id(),
    token: token(),
    name,
    phone,
    notes,
    serviceId,
    date,
    time: hour * 60,
    status: "confirmed",
    source,
    createdAt: new Date().toISOString(),
  };
}

function nextOpenDays(state: ShopState, from: string, count: number): string[] {
  const days: string[] = [];
  for (let i = 0; days.length < count && i < 21; i++) {
    const d = addDays(from, i);
    if (!getDayConfig(state, d).closed) days.push(d);
  }
  return days;
}

export function buildDemoState(now: Date = new Date()): ShopState {
  const today = shopNow(now).date;
  const state = defaultState(today);
  const [day1, day2, day3] = nextOpenDays(state, today, 3);

  const appointments: Appointment[] = [
    // Featured day: a mix of full, half-full and open hours.
    appt(day1, 8, "Marcus Bell", "(404) 555-0142", "phone", "haircut"),
    appt(day1, 8, "Daniel Ortiz", "(404) 555-0178", "online", "beard"),
    appt(day1, 9, "James Whitfield", "(678) 555-0113", "online", "haircut", "Same as last time, please."),
    appt(day1, 10, "Kevin Tran", "(404) 555-0190", "online", "haircut"),
    appt(day1, 10, "Robert Hayes", "(770) 555-0127", "phone", "shave"),
    appt(day1, 13, "Andre Coleman", "(404) 555-0165", "phone", "haircut", "Bringing his son too — may call."),
    // Following days: lighter.
    appt(day2, 9, "Tom Brennan", "(404) 555-0134", "online", "haircut"),
    appt(day2, 11, "Luis Ramirez", "(678) 555-0187", "phone", "beard"),
    appt(day3, 8, "Michael Grant", "(404) 555-0151", "online", "haircut"),
  ];

  // Past visits for regulars, so only genuinely unfamiliar numbers show as "New customer".
  // Daniel Ortiz (online) and Andre Coleman (phone) have no history on purpose.
  const regulars: [string, string, string][] = [
    ["Marcus Bell", "(404) 555-0142", "haircut"],
    ["James Whitfield", "(678) 555-0113", "haircut"],
    ["Kevin Tran", "(404) 555-0190", "haircut"],
    ["Robert Hayes", "(770) 555-0127", "shave"],
    ["Tom Brennan", "(404) 555-0134", "haircut"],
    ["Luis Ramirez", "(678) 555-0187", "beard"],
    ["Michael Grant", "(404) 555-0151", "haircut"],
  ];
  const history = regulars.flatMap(([name, phone, svc], i) =>
    [7, 21].map((daysAgo) => ({
      ...appt(addDays(day1, -daysAgo - (i % 2) * 7), 8 + (i % 5), name, phone, "phone", svc),
      status: "completed" as const,
    })),
  );

  const blocks: Block[] = [
    { id: id(), date: day1, time: 12 * 60, seats: 1, reason: "Lunch break" },
  ];

  return { ...state, appointments: [...history, ...appointments], blocks };
}
