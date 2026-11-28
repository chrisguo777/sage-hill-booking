"use client";

import { CalendarCheck, CalendarX2, Phone } from "lucide-react";
import { findByToken, useLoadError, useMyTokens, useNow, useShop } from "@/lib/store";
import { LoadingState } from "./loading-state";
import { shopNow, formatDate, formatTime } from "@/lib/time";
import { DEMO_MODE, SHOP } from "@/lib/shop";
import type { Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CancelSection } from "./cancel-section";

export function MyBookings() {
  const shop = useShop();
  const now = useNow();
  const tokens = useMyTokens();
  const loadError = useLoadError();

  if (!shop || !now || !tokens) return <LoadingState error={loadError} />;

  const today = shopNow(now).date;
  const mine = tokens
    .map((t) => findByToken(shop, t))
    .filter((a): a is Appointment => !!a && a.date >= today)
    .sort((x, y) => (x.date === y.date ? x.time - y.time : x.date < y.date ? -1 : 1));

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold">My bookings</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Upcoming appointments booked online from this {DEMO_MODE ? "device (demo)" : "device"}.
      </p>

      {mine.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-border bg-card p-6 text-center">
          <CalendarCheck className="mx-auto size-9 text-muted-foreground" />
          <p className="mt-3 font-semibold">No upcoming bookings on this device</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Booked by phone or on another device? Call the shop to check.
          </p>
          <a
            href="/book"
            className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground"
          >
            Book an Appointment
          </a>
        </div>
      ) : (
        <ul className="mt-6 space-y-4">
          {mine.map((a) => {
            const cancelled = a.status === "cancelled";
            const service = shop.services.find((s) => s.id === a.serviceId)?.name;
            return (
              <li
                key={a.id}
                className={cn("rounded-2xl border bg-card p-4", cancelled ? "border-destructive/25" : "border-border")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={cn(cancelled && "text-muted-foreground line-through")}>
                    <p className="font-display text-xl font-semibold">{formatDate(a.date, "EEEE, MMM d")}</p>
                    <p className="tabular-nums">{formatTime(a.time)}</p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
                      cancelled ? "bg-destructive/10 text-destructive" : "bg-[#e3eddf] text-[#2f5a2a]",
                    )}
                  >
                    {cancelled ? (
                      <span className="flex items-center gap-1">
                        <CalendarX2 className="size-3.5" /> Cancelled
                      </span>
                    ) : (
                      "Confirmed"
                    )}
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {service ?? "Service not specified"} · {a.name}
                </p>
                {!cancelled && (
                  <div className="mt-3">
                    <CancelSection appt={a} now={now} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-6 grid gap-3">
        {mine.length > 0 && (
          <a
            href="/book"
            className="inline-flex h-12 items-center justify-center rounded-full border border-charcoal/20 bg-card font-semibold hover:bg-muted"
          >
            Book another time
          </a>
        )}
        <a
          href={SHOP.phoneHref}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full font-semibold text-primary hover:bg-primary/5"
        >
          <Phone className="size-4" /> Call {SHOP.phoneDisplay}
        </a>
      </div>
    </div>
  );
}
