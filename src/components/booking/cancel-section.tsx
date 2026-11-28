"use client";

import { useState } from "react";
import { Loader2, Phone } from "lucide-react";
import { cancelByToken } from "@/lib/store";
import { canCustomerCancel } from "@/lib/slots";
import { SHOP } from "@/lib/shop";
import type { Appointment } from "@/lib/types";

/**
 * Cancel action shown on the confirmation page and the manage-booking page.
 * When online cancellation is closed (same day), it never just disappears:
 * it explains why and offers a one-tap call instead.
 */
export function CancelSection({ appt, now }: { appt: Appointment; now: Date }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (appt.status === "cancelled") return null;

  // Same day: the button is still there, but tapping it explains the rule and offers a call.
  if (!canCustomerCancel(appt, now) && confirming) {
    return (
      <div className="rounded-2xl border border-brass/40 bg-brass/10 p-4 text-left" role="alert">
        <p className="font-semibold">Same-day bookings can&apos;t be cancelled online</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Online cancellation closes the day before your appointment. To cancel or change today&apos;s booking,
          please call the shop.
        </p>
        <a
          href={SHOP.phoneHref}
          className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <Phone className="size-4" /> Call {SHOP.phoneDisplay}
        </a>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="mt-2 h-10 w-full rounded-full text-sm font-semibold text-muted-foreground hover:bg-muted"
        >
          Keep my booking
        </button>
      </div>
    );
  }

  if (!confirming) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="h-12 w-full rounded-full border border-destructive/40 bg-card font-semibold text-destructive hover:bg-destructive/5"
        >
          Cancel booking
        </button>
        {error && (
          <p className="mt-2 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-left">
      <p className="font-semibold">Cancel this appointment?</p>
      <p className="mt-1 text-sm text-muted-foreground">The time will be released for other customers.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="h-11 rounded-full border border-border bg-card font-semibold"
        >
          Keep it
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await cancelByToken(appt.token);
            setBusy(false);
            setError(res.ok ? null : res.error);
            setConfirming(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-destructive font-semibold text-white disabled:opacity-60"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          Yes, cancel
        </button>
      </div>
    </div>
  );
}
