import "server-only";
import { DEMO_MODE, SHOP } from "@/lib/shop";

/**
 * Optional owner email for new online bookings, via Resend's HTTP API (no SDK).
 * Does nothing unless RESEND_API_KEY, NOTIFY_FROM_EMAIL and OWNER_NOTIFICATION_EMAIL are set,
 * never runs in Demo Mode, and never throws — a failed email must not fail a booking.
 */
export async function notifyOwnerOfBooking(b: { name: string; phone: string; when: string; service?: string | null; notes?: string }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFY_FROM_EMAIL;
  const to = process.env.OWNER_NOTIFICATION_EMAIL;
  if (DEMO_MODE || !key || !from || !to) return;

  const lines = [
    `New online booking — ${SHOP.name}`,
    "",
    `When: ${b.when}`,
    `Name: ${b.name}`,
    `Phone: ${b.phone}`,
    b.service ? `Service: ${b.service}` : null,
    b.notes ? `Notes: ${b.notes}` : null,
  ].filter((l) => l !== null);

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject: `New booking: ${b.name}, ${b.when}`, text: lines.join("\n") }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error("Owner notification failed", res.status);
  } catch (e) {
    console.error("Owner notification failed", e);
  }
}
