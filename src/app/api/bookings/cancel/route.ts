// POST /api/bookings/cancel { token } — customer cancels their own booking.
// The token travels in the body (not the URL) so it never lands in access logs.
// The "until the day before" rule is enforced inside cancel_booking.

import { dbError, json, notConfigured, readJson } from "@/lib/server/api";
import { serviceClient } from "@/lib/server/supabase";

export async function POST(request: Request) {
  const off = notConfigured();
  if (off) return off;
  const body = await readJson(request);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!/^[0-9a-f]{32,128}$/.test(token)) return json({ error: "Booking not found." }, 404);

  const { error } = await serviceClient().rpc("cancel_booking", { p_token: token });
  if (error) return dbError(error);
  return json({ ok: true });
}
