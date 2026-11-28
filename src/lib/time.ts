import { format } from "date-fns";

export const SHOP_TZ = "America/New_York";

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SHOP_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Current date and minute-of-day in Atlanta, regardless of the device's timezone. */
export function shopNow(now: Date = new Date()): { date: string; minutes: number } {
  const p: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(now)) p[part.type] = part.value;
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: (Number(p.hour) % 24) * 60 + Number(p.minute),
  };
}

/** Minutes Atlanta is ahead of UTC at a given instant (e.g. -300 in winter, -240 in summer). */
function shopOffsetMinutes(instant: number): number {
  const p: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(new Date(instant))) p[part.type] = part.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  return Math.round((asUtc - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

/** Converts an Atlanta-local date + minute-of-day to a UTC Date (DST-safe). */
export function shopLocalToUtc(date: string, minutes: number): Date {
  const [y, m, d] = parse(date);
  const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  let utc = guess - shopOffsetMinutes(guess) * 60_000;
  utc = guess - shopOffsetMinutes(utc) * 60_000; // second pass settles DST boundaries
  return new Date(utc);
}

function parse(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = parse(date);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = parse(from);
  const [y2, m2, d2] = parse(to);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function weekdayOf(date: string): number {
  const [y, m, d] = parse(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** A device-local Date at noon on the given calendar day — only used for display formatting. */
function displayDate(date: string): Date {
  const [y, m, d] = parse(date);
  return new Date(y, m - 1, d, 12);
}

export function formatDate(date: string, pattern = "EEE, MMM d"): string {
  return format(displayDate(date), pattern);
}

export function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatShortTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "08:30" <-> 510, for <input type="time"> */
export function minutesToHHMM(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function hhmmToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
