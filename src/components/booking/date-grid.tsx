"use client";

import { cn } from "@/lib/utils";
import { formatDate, weekdayOf } from "@/lib/time";
import type { DayStatus } from "@/lib/slots";

export interface DayCell {
  date: string;
  status: DayStatus;
  openSlots: number;
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Compact calendar covering only the bookable window, laid out Sun–Sat. */
export function DateGrid({
  days,
  selected,
  onSelect,
}: {
  days: DayCell[];
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  if (!days.length) return null;
  const leading = weekdayOf(days[0].date);
  const cells: (DayCell | null)[] = [...Array(leading).fill(null), ...days];
  while (cells.length % 7) cells.push(null);

  const firstMonth = formatDate(days[0].date, "MMMM");
  const lastMonth = formatDate(days[days.length - 1].date, "MMMM yyyy");

  return (
    <div>
      <p className="mb-3 text-center font-display text-lg font-semibold">
        {firstMonth === formatDate(days[days.length - 1].date, "MMMM") ? lastMonth : `${firstMonth} – ${lastMonth}`}
      </p>
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {DOW.map((d) => (
          <div key={d} className="pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {d}
          </div>
        ))}
        {cells.map((c, i) => {
          if (!c) return <div key={`e${i}`} />;
          const enabled = c.status === "available";
          const isSel = selected === c.date;
          return (
            <button
              key={c.date}
              type="button"
              disabled={!enabled}
              onClick={() => onSelect(c.date)}
              aria-pressed={isSel}
              aria-label={`${formatDate(c.date, "EEEE, MMMM d")}${enabled ? "" : c.status === "closed" ? ", closed" : ", no times available"}`}
              className={cn(
                "relative flex aspect-square flex-col items-center justify-center rounded-xl border text-base font-semibold tabular-nums transition",
                enabled && !isSel && "border-border bg-card hover:border-primary/50 hover:bg-primary/5",
                isSel && "border-primary bg-primary text-primary-foreground shadow-sm",
                !enabled && "cursor-not-allowed border-transparent bg-transparent text-muted-foreground/45",
              )}
            >
              {formatDate(c.date, "d")}
              <span
                className={cn(
                  "mt-0.5 text-[9px] leading-none font-medium tracking-wide uppercase",
                  isSel ? "text-primary-foreground/80" : "text-muted-foreground",
                )}
              >
                {c.status === "closed"
                  ? "Closed"
                  : c.status === "available"
                    ? `${c.openSlots} open`
                    : c.status === "full"
                      ? "Full"
                      : "—"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
