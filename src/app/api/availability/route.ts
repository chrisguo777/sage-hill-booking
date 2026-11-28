// GET /api/availability — open/taken slots for the booking window. No personal data.

import { dbError, json, notConfigured } from "@/lib/server/api";
import { serviceClient } from "@/lib/server/supabase";

export async function GET() {
  const off = notConfigured();
  if (off) return off;
  const { data, error } = await serviceClient().rpc("get_availability", { p_from: null, p_days: null });
  if (error) return dbError(error);
  return json({
    slots: (data ?? []).map((r: { day: string; slot_start: string; available: boolean }) => ({
      day: r.day,
      start: r.slot_start,
      available: r.available,
    })),
  });
}
