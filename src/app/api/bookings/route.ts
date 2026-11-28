// POST /api/bookings — create a public online booking (production mode only).
// All capacity and rule checks are repeated inside the database function
// book_appointment, under a per-day lock; this handler validates input,
// rate-limits by hashed IP, and calls it with the server-only service-role key.

import { after } from "next/server";
import { dbError, ipHash, json, notConfigured, readJson } from "@/lib/server/api";
import { notifyOwnerOfBooking } from "@/lib/server/notify";
import { serviceClient } from "@/lib/server/supabase";
import { normalizePhone, validateContact } from "@/lib/slots";
import { formatDate, formatTime, shopLocalToUtc } from "@/lib/time";

export async function POST(request: Request) {
  const off = notConfigured();
  if (off) return off;

  const body = await readJson(request);
  if (!body) return json({ error: "Invalid request." }, 400);

  // Honeypot: real users never fill this hidden field. Pretend success, save nothing.
  if (typeof body.website === "string" && body.website.trim()) return json({ ok: true }, 201);

  const name = typeof body.name === "string" ? body.name : "";
  const phoneRaw = typeof body.phone === "string" ? body.phone : "";
  const notes = typeof body.notes === "string" ? body.notes : "";
  const serviceId = typeof body.serviceId === "string" && /^[0-9a-f-]{36}$/i.test(body.serviceId) ? body.serviceId : null;
  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const time = typeof body.time === "number" && Number.isInteger(body.time) && body.time >= 0 && body.time < 1440 ? body.time : null;

  const fields = validateContact({ name, phone: phoneRaw, notes });
  if (Object.keys(fields).length || !date || time === null) {
    return json({ error: "Please check the highlighted fields.", fields }, 400);
  }
  const phone = normalizePhone(phoneRaw)!;
  const db = serviceClient();

  // Count this attempt first (its own transaction), so failed attempts count too.
  const { data: settings } = await db.from("settings").select("max_attempts_per_ip_hour").single();
  const hash = ipHash(request);
  const { data: attempts, error: attemptError } = await db.rpc("record_booking_attempt", { p_ip_hash: hash });
  if (attemptError) return dbError(attemptError);
  if ((attempts as number) > (settings?.max_attempts_per_ip_hour ?? 5)) {
    return json({ error: "Too many attempts. Please try again later or call the shop.", code: "RATE_LIMIT" }, 429);
  }

  const start = shopLocalToUtc(date, time);
  const { data, error } = await db.rpc("book_appointment", {
    p_name: name.trim(),
    p_phone: phone,
    p_notes: notes.trim(),
    p_service_id: serviceId,
    p_start: start.toISOString(),
    p_ip_hash: hash,
  });
  if (error) return dbError(error);

  const row = Array.isArray(data) ? data[0] : data;
  after(() =>
    notifyOwnerOfBooking({
      name: name.trim(),
      phone,
      when: `${formatDate(date, "EEE, MMM d")} at ${formatTime(time)}`,
      notes: notes.trim(),
    }),
  );
  return json({ ok: true, token: row.token, startAt: row.start_at }, 201);
}
