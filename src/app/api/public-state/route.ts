// POST /api/public-state { tokens?: string[] }
// Everything the public booking pages need to compute open times with the same
// slot engine as the demo: settings, hours, day overrides, enabled services,
// blocked times and upcoming appointments — with every appointment stripped to
// date/time/status (no names, phones, notes or tokens). Appointments whose
// secret token the caller already holds (their own bookings, saved on their
// device) come back in full so "My bookings" and the booking page can show them.
// POST so tokens never appear in URLs or access logs.

import { dbError, json, notConfigured, readJson } from "@/lib/server/api";
import { serviceClient } from "@/lib/server/supabase";
import {
  APPOINTMENT_COLUMNS,
  buildState,
  localSlot,
  mapAppointment,
  mapBlock,
  SETTINGS_COLUMNS,
  type AppointmentRow,
  type BlockRow,
  type HoursRow,
  type OverrideRow,
  type ServiceRow,
  type SettingsRow,
} from "@/lib/db-mapping";
import { addDays, shopLocalToUtc, shopNow } from "@/lib/time";
import type { Appointment } from "@/lib/types";

const TOKEN = /^[0-9a-f]{32,128}$/;

export async function POST(request: Request) {
  const off = notConfigured();
  if (off) return off;

  const body = (await readJson(request)) ?? {};
  const tokens = Array.isArray(body.tokens)
    ? [...new Set(body.tokens.filter((t): t is string => typeof t === "string" && TOKEN.test(t)))].slice(0, 20)
    : [];

  const db = serviceClient();
  const today = shopNow().date;
  const from = shopLocalToUtc(today, 0).toISOString();

  const settingsRes = await db.from("settings").select(SETTINGS_COLUMNS).single<SettingsRow>();
  if (settingsRes.error) return dbError(settingsRes.error);
  const settings = settingsRes.data;
  // One extra day so the window's last day is always fully covered.
  const until = shopLocalToUtc(addDays(today, settings.max_advance_days + 1), 0).toISOString();

  const [hours, overrides, services, blocks, appts, mine] = await Promise.all([
    db.from("business_hours").select("weekday, open_time, close_time").returns<HoursRow[]>(),
    db.from("day_overrides").select("day, closed, barbers").gte("day", today).returns<OverrideRow[]>(),
    db
      .from("services")
      .select("id, name, description, price, enabled, sort_order")
      .eq("enabled", true)
      .returns<ServiceRow[]>(),
    db
      .from("blocked_times")
      .select("id, start_at, seats, reason")
      .gte("start_at", from)
      .lt("start_at", until)
      .returns<BlockRow[]>(),
    db
      .from("appointments")
      .select("start_at, status")
      .neq("status", "cancelled")
      .gte("start_at", from)
      .lt("start_at", until)
      .limit(5000)
      .returns<{ start_at: string; status: Appointment["status"] }[]>(),
    tokens.length
      ? db.from("appointments").select(APPOINTMENT_COLUMNS).in("token", tokens).returns<AppointmentRow[]>()
      : Promise.resolve({ data: [] as AppointmentRow[], error: null }),
  ]);
  for (const r of [hours, overrides, services, blocks, appts, mine]) if (r.error) return dbError(r.error);

  // Anonymous seats-taken entries. The caller's own bookings replace one matching entry each,
  // so a slot is never counted twice.
  const own = (mine.data ?? []).map(mapAppointment);
  const ownActive = new Map<string, number>();
  for (const a of own) {
    if (a.status === "cancelled") continue;
    const k = `${a.date}|${a.time}`;
    ownActive.set(k, (ownActive.get(k) ?? 0) + 1);
  }
  const anonymous: Appointment[] = [];
  (appts.data ?? []).forEach((r, i) => {
    const { date, time } = localSlot(r.start_at);
    const k = `${date}|${time}`;
    const skip = ownActive.get(k) ?? 0;
    if (skip > 0) {
      ownActive.set(k, skip - 1);
      return;
    }
    anonymous.push({
      id: `taken-${i}`,
      token: "",
      name: "",
      phone: "",
      notes: "",
      serviceId: null,
      date,
      time,
      status: r.status,
      source: "online",
      createdAt: "",
    });
  });

  return json(
    buildState({
      settings,
      hours: hours.data ?? [],
      overrides: overrides.data ?? [],
      services: services.data ?? [],
      blocks: (blocks.data ?? []).map((b) => mapBlock(b, { includeReason: false })),
      appointments: [...anonymous, ...own],
    }),
  );
}
