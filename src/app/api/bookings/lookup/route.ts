// POST /api/bookings/lookup { token } — the customer's own booking details.

import { dbError, json, notConfigured, readJson } from "@/lib/server/api";
import { serviceClient } from "@/lib/server/supabase";

export async function POST(request: Request) {
  const off = notConfigured();
  if (off) return off;
  const body = await readJson(request);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!/^[0-9a-f]{32,128}$/.test(token)) return json({ error: "Booking not found." }, 404);

  const { data, error } = await serviceClient().rpc("get_booking", { p_token: token });
  if (error) return dbError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return json({ error: "Booking not found." }, 404);
  return json({
    name: row.customer_name,
    phone: row.customer_phone,
    service: row.service_name,
    startAt: row.start_at,
    status: row.status,
    canCancelOnline: row.can_cancel_online,
  });
}
