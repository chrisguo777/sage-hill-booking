"use client";

// Services and hours are editable in /admin, so the homepage reads them from
// the (demo) store on the client.

import { Clock, Scissors, Sparkles, SprayCan } from "lucide-react";
import { useShop } from "@/lib/store";
import { defaultState } from "@/lib/demo-seed";
import { formatShortTime, WEEKDAY_NAMES } from "@/lib/time";
import type { ShopState } from "@/lib/types";

const ICONS: Record<string, typeof Scissors> = { haircut: Scissors, beard: SprayCan, shave: Sparkles };

// Shown during the first render (before localStorage is read) so the page never flashes empty.
const FALLBACK = defaultState("2000-01-01");

function useShopOrDefault(): ShopState {
  return useShop() ?? FALLBACK;
}

export function ServicesList() {
  const shop = useShopOrDefault();
  const services = shop.services.filter((s) => s.enabled);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {services.map((s) => {
        const Icon = ICONS[s.id] ?? Scissors;
        return (
          <article key={s.id} className="rounded-2xl border border-border bg-card p-5 shadow-[0_1px_0_rgba(35,32,29,0.04)]">
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-full bg-primary/8 text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              {s.price ? (
                <span className="font-display text-lg font-semibold text-primary">{s.price}</span>
              ) : null}
            </div>
            <h3 className="mt-4 font-display text-xl font-semibold">{s.name}</h3>
            {s.description ? <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.description}</p> : null}
          </article>
        );
      })}
    </div>
  );
}

export function HoursList({ compact = false }: { compact?: boolean }) {
  const shop = useShopOrDefault();
  // Week starting Monday reads more naturally for a shop schedule.
  const order = [1, 2, 3, 4, 5, 6, 0] as const;
  return (
    <ul className={compact ? "space-y-1.5 text-sm" : "divide-y divide-border/70"}>
      {order.map((d) => {
        const h = shop.hours[d];
        return (
          <li key={d} className={compact ? "flex justify-between gap-4" : "flex items-center justify-between py-3"}>
            <span className={h ? "font-medium" : "text-muted-foreground"}>{WEEKDAY_NAMES[d]}</span>
            <span className={h ? "tabular-nums" : "text-muted-foreground"}>
              {h ? `${formatShortTime(h.open)} – ${formatShortTime(h.close)}` : "Closed"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function HoursIcon() {
  return <Clock className="size-5" aria-hidden />;
}
