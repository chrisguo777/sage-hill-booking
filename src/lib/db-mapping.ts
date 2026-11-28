// Converts Supabase rows (see supabase/migrations) into the ShopState shape the
// slot engine and UI already use. Shared by the server (public state) and the
// owner dashboard in the browser. No secrets here.

import { shopLocalToUtc, shopNow } from "./time";
import type {
  Appointment,
  AppointmentSource,
  AppointmentStatus,
  Block,
  DayHours,
  DayOverride,
  Service,
  Settings,
  ShopState,
  Weekday,
} from "./types";

export interface SettingsRow {
  slot_minutes: number;
  lead_minutes: number;
  max_advance_days: number;
  default_barbers: number;
  services_enabled: boolean;
  online_booking_paused: boolean;
}
export interface HoursRow {
  weekday: number;
  open_time: string | null; // "08:00:00"
  close_time: string | null;
}
export interface OverrideRow {
  day: string;
  closed: boolean;
  barbers: number | null;
}
export interface ServiceRow {
  id: string;
  name: string;
  description: string;
  price: string | null;
  enabled: boolean;
  sort_order: number;
}
export interface BlockRow {
  id: string;
  start_at: string;
  seats: number | null;
  reason: string | null;
}
export interface AppointmentRow {
  id: string;
  token: string;
  customer_name: string;
  customer_phone: string;
  notes: string;
  service_id: string | null;
  start_at: string;
  status: AppointmentStatus;
  source: AppointmentSource;
  cancelled_by: "customer" | "shop" | null;
  created_at: string;
}

export const SETTINGS_COLUMNS =
  "slot_minutes, lead_minutes, max_advance_days, default_barbers, services_enabled, online_booking_paused";
export const APPOINTMENT_COLUMNS =
  "id, token, customer_name, customer_phone, notes, service_id, start_at, status, source, cancelled_by, created_at";

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** UTC timestamp -> shop-local date + minute of day. */
export function localSlot(iso: string): { date: string; time: number } {
  const n = shopNow(new Date(iso));
  return { date: n.date, time: n.minutes };
}

export function slotIso(date: string, time: number): string {
  return shopLocalToUtc(date, time).toISOString();
}

export function mapSettings(r: SettingsRow): Settings {
  return {
    slotMinutes: r.slot_minutes,
    leadMinutes: r.lead_minutes,
    maxAdvanceDays: r.max_advance_days,
    defaultBarbers: r.default_barbers,
    servicesEnabled: r.services_enabled,
    onlineBookingPaused: r.online_booking_paused,
  };
}

/** Settings patch (camelCase) -> settings columns. */
export function settingsPatchToRow(patch: Partial<Settings>): Partial<SettingsRow> {
  const row: Partial<SettingsRow> = {};
  if (patch.slotMinutes !== undefined) row.slot_minutes = patch.slotMinutes;
  if (patch.leadMinutes !== undefined) row.lead_minutes = patch.leadMinutes;
  if (patch.maxAdvanceDays !== undefined) row.max_advance_days = patch.maxAdvanceDays;
  if (patch.defaultBarbers !== undefined) row.default_barbers = patch.defaultBarbers;
  if (patch.servicesEnabled !== undefined) row.services_enabled = patch.servicesEnabled;
  if (patch.onlineBookingPaused !== undefined) row.online_booking_paused = patch.onlineBookingPaused;
  return row;
}

export function mapHours(rows: HoursRow[]): Record<Weekday, DayHours | null> {
  const hours = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null } as Record<Weekday, DayHours | null>;
  for (const r of rows) {
    hours[r.weekday as Weekday] =
      r.open_time && r.close_time ? { open: timeToMinutes(r.open_time), close: timeToMinutes(r.close_time) } : null;
  }
  return hours;
}

export function mapOverride(r: OverrideRow): DayOverride {
  const o: DayOverride = { date: r.day };
  if (r.closed) o.closed = true;
  if (r.barbers !== null) o.barbers = r.barbers;
  return o;
}

export function mapService(r: ServiceRow): Service {
  return { id: r.id, name: r.name, description: r.description, price: r.price ?? undefined, enabled: r.enabled };
}

export function mapBlock(r: BlockRow, opts: { includeReason: boolean }): Block {
  const { date, time } = localSlot(r.start_at);
  return {
    id: r.id,
    date,
    time,
    seats: r.seats ?? "all",
    reason: opts.includeReason ? (r.reason ?? undefined) : undefined,
  };
}

export function mapAppointment(r: AppointmentRow): Appointment {
  const { date, time } = localSlot(r.start_at);
  return {
    id: r.id,
    token: r.token,
    name: r.customer_name,
    phone: r.customer_phone,
    notes: r.notes,
    serviceId: r.service_id,
    date,
    time,
    status: r.status,
    source: r.source,
    createdAt: r.created_at,
    cancelledBy: r.cancelled_by ?? undefined,
  };
}

export function buildState(parts: {
  settings: SettingsRow;
  hours: HoursRow[];
  overrides: OverrideRow[];
  services: ServiceRow[];
  blocks: Block[];
  appointments: Appointment[];
}): ShopState {
  return {
    version: 1,
    seededOn: shopNow().date,
    settings: mapSettings(parts.settings),
    hours: mapHours(parts.hours),
    overrides: parts.overrides.map(mapOverride),
    blocks: parts.blocks,
    services: [...parts.services].sort((a, b) => a.sort_order - b.sort_order).map(mapService),
    appointments: parts.appointments,
  };
}
