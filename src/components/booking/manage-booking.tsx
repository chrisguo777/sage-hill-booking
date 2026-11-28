"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CalendarX2, CircleCheckBig, Phone } from "lucide-react";
import { findByToken, useLoadError, useNow, useShop, useTokenQueried, watchToken } from "@/lib/store";
import { LoadingState } from "./loading-state";
import { CancelSection } from "./cancel-section";
import { canCustomerCancel } from "@/lib/slots";
import { formatDate, formatTime } from "@/lib/time";
import { DEMO_MODE, SHOP } from "@/lib/shop";
import { cn } from "@/lib/utils";

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export function ManageBookingFromHash() {
  const token = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.replace(/^#/, ""),
    () => null,
  );
  if (token === null) return <div className="py-24" />;
  return <ManageBooking token={token} />;
}

export function ManageBooking({ token }: { token: string }) {
  const shop = useShop();
  const loadError = useLoadError();
  const now = useNow();
  const queried = useTokenQueried(token);
  useEffect(() => watchToken(token), [token]);

  const appt = shop ? findByToken(shop, token) : undefined;
  // Live mode: the booking may come from another device's link — wait until it was looked up.
  if (!shop || !now || (!appt && !queried)) return <LoadingState error={loadError} />;

  if (!appt) {
    return (
      <div className="py-12 text-center">
        <CalendarX2 className="mx-auto size-10 text-muted-foreground" />
        <h1 className="mt-4 font-display text-2xl font-semibold">Booking not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {DEMO_MODE
            ? "Demo bookings are stored only on the device where they were made."
            : "This link may be incorrect or expired."}
        </p>
        <a href="/book" className="mt-6 inline-block font-semibold text-primary underline">
          Book a new appointment
        </a>
      </div>
    );
  }

  const service = shop.services.find((s) => s.id === appt.serviceId)?.name;
  const cancelled = appt.status === "cancelled";

  return (
    <div>
      {cancelled ? (
        <div className="mb-6 rounded-2xl border border-destructive/25 bg-destructive/5 p-5 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-destructive/10">
            <CalendarX2 className="size-7 text-destructive" />
          </div>
          <p className="mt-3 font-display text-2xl font-semibold">Booking cancelled</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {appt.cancelledBy === "shop"
              ? "The shop cancelled this appointment. Please call if you have questions."
              : "This time is free again for other customers."}
          </p>
        </div>
      ) : (
        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-[#cfe0c9] bg-[#eef5eb] px-4 py-3 text-sm font-semibold text-[#2f5a2a]">
          <CircleCheckBig className="size-5 shrink-0" />
          {DEMO_MODE ? "Test booking confirmed" : "Your booking is confirmed"}
        </div>
      )}
      <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {DEMO_MODE ? "Test booking" : "Your booking"}
      </p>
      <h1 className={cn("mt-1 font-display text-3xl font-semibold", cancelled && "text-muted-foreground line-through decoration-2")}>
        {formatDate(appt.date, "EEEE, MMMM d")}
      </h1>
      <p className={cn("text-lg tabular-nums", cancelled && "text-muted-foreground line-through")}>
        {formatTime(appt.time)} · Atlanta time
      </p>

      <div className={cn("mt-5 rounded-2xl border bg-card p-5", cancelled ? "border-destructive/30" : "border-border")}>
        <dl className="space-y-2 text-sm">
          <Row label="Status" value={cancelled ? "Cancelled" : "Confirmed"} strong />
          {service && <Row label="Service" value={service} />}
          <Row label="Name" value={appt.name} />
          <Row label="Phone" value={appt.phone} />
          <Row label="Location" value={`${SHOP.street}, ${SHOP.cityLine}`} />
        </dl>
      </div>

      <div className="mt-6">
        <CancelSection appt={appt} now={now} />
      </div>

      <div className="mt-4 grid gap-3">
        {/* Plain link (full reload) so the booking flow always starts at step 1. */}
        <a
          href="/book"
          className={cn(
            "inline-flex h-12 items-center justify-center rounded-full font-semibold",
            cancelled
              ? "bg-primary text-primary-foreground"
              : "border border-charcoal/20 bg-card hover:bg-muted",
          )}
        >
          {cancelled ? "Book another time" : "See other available times"}
        </a>
        {appt.status !== "cancelled" && canCustomerCancel(appt, now) && (
          <a
            href={SHOP.phoneHref}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full font-semibold text-primary hover:bg-primary/5"
          >
            <Phone className="size-4" /> Questions? Call {SHOP.phoneDisplay}
          </a>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("text-right", strong ? "font-semibold" : "font-medium")}>{value}</dd>
    </div>
  );
}
