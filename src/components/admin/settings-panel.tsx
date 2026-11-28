"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  addService,
  removeService,
  setWeekdayHours,
  updateService,
  updateSettings,
} from "@/lib/store";
import { hhmmToMinutes, minutesToHHMM, WEEKDAY_NAMES } from "@/lib/time";
import type { ShopState, Weekday } from "@/lib/types";
import { cn } from "@/lib/utils";

const input =
  "h-11 w-full rounded-xl border border-input bg-card px-3 text-base outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";

export function SettingsPanel({ shop, flash }: { shop: ShopState; flash: (m: string) => void }) {
  const order: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
  const s = shop.settings;

  // Reject impossible hours instead of silently leaving an "open" day with no bookable times.
  const saveHours = (d: Weekday, next: { open: number; close: number }) => {
    if (next.close - next.open < s.slotMinutes) {
      flash("Closing time must be at least one appointment after opening time");
      return;
    }
    setWeekdayHours(d, next);
  };

  return (
    <div className="space-y-5">
      <Card title="Online booking" hint="Pause it anytime — for example if you get fake or no-show bookings.">
        <button
          type="button"
          role="switch"
          aria-checked={!s.onlineBookingPaused}
          onClick={() => {
            const pause = !s.onlineBookingPaused;
            if (pause && !confirm("Pause online booking? Customers will be asked to call instead.")) return;
            updateSettings({ onlineBookingPaused: pause });
            flash(pause ? "Online booking paused" : "Online booking is back on");
          }}
          className="flex w-full items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-left"
        >
          <span>
            <span className="block font-semibold">
              {s.onlineBookingPaused ? "Paused — customers must call" : "On — customers can book online"}
            </span>
            <span className="block text-sm text-muted-foreground">
              Existing bookings and phone bookings are not affected.
            </span>
          </span>
          <span
            className={cn(
              "relative h-7 w-12 shrink-0 rounded-full transition",
              s.onlineBookingPaused ? "bg-border" : "bg-[#3f7a37]",
            )}
            aria-hidden
          >
            <span
              className={cn(
                "absolute top-1 size-5 rounded-full bg-white shadow transition-all",
                s.onlineBookingPaused ? "left-1" : "left-6",
              )}
            />
          </span>
        </button>
      </Card>

      <Card title="Opening hours" hint="Times on the hour work best — each appointment is one hour.">
        <ul className="divide-y divide-border/70">
          {order.map((d) => {
            const h = shop.hours[d];
            return (
              <li key={d} className="flex flex-wrap items-center gap-3 py-3">
                <label className="flex w-32 items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    className="size-5 accent-[#7b2d33]"
                    checked={!!h}
                    onChange={(e) => {
                      setWeekdayHours(d, e.target.checked ? { open: 480, close: 900 } : null);
                      flash(`${WEEKDAY_NAMES[d]} ${e.target.checked ? "opened" : "closed"}`);
                    }}
                  />
                  {WEEKDAY_NAMES[d]}
                </label>
                {h ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="time"
                      step={1800}
                      className={cn(input, "min-w-0")}
                      value={minutesToHHMM(h.open)}
                      onChange={(e) => e.target.value && saveHours(d, { ...h, open: hhmmToMinutes(e.target.value) })}
                      aria-label={`${WEEKDAY_NAMES[d]} opening time`}
                    />
                    <span className="text-muted-foreground">to</span>
                    <input
                      type="time"
                      step={1800}
                      className={cn(input, "min-w-0")}
                      value={minutesToHHMM(h.close)}
                      onChange={(e) => e.target.value && saveHours(d, { ...h, close: hhmmToMinutes(e.target.value) })}
                      aria-label={`${WEEKDAY_NAMES[d]} closing time`}
                    />
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">Closed</span>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Booking rules">
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            label="Barbers on a normal day"
            value={s.defaultBarbers}
            min={1}
            max={6}
            onChange={(v) => updateSettings({ defaultBarbers: v })}
          />
          <SelectField
            label="Appointment length"
            value={s.slotMinutes}
            options={[
              [30, "30 minutes"],
              [45, "45 minutes"],
              [60, "1 hour"],
            ]}
            onChange={(v) => updateSettings({ slotMinutes: v })}
          />
          <SelectField
            label="Minimum notice for online bookings"
            value={s.leadMinutes}
            options={[
              [0, "None"],
              [30, "30 minutes"],
              [60, "1 hour"],
              [120, "2 hours"],
              [1440, "1 day"],
            ]}
            onChange={(v) => updateSettings({ leadMinutes: v })}
          />
          <SelectField
            label="How far ahead customers can book"
            value={s.maxAdvanceDays}
            options={[
              [7, "1 week"],
              [14, "2 weeks"],
              [21, "3 weeks"],
              [30, "30 days"],
            ]}
            onChange={(v) => updateSettings({ maxAdvanceDays: v })}
          />
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-5 accent-[#7b2d33]"
            checked={s.servicesEnabled}
            onChange={(e) => updateSettings({ servicesEnabled: e.target.checked })}
          />
          Ask customers which service they want
        </label>
      </Card>

      <Card title="Services" hint="Prices are optional — leave blank to hide them.">
        <ul className="space-y-3">
          {shop.services.map((svc) => (
            <li key={svc.id} className="rounded-xl border border-border p-3">
              <div className="flex items-center gap-2">
                <input
                  className={cn(input, "font-semibold")}
                  value={svc.name}
                  onChange={(e) => updateService(svc.id, { name: e.target.value })}
                  aria-label="Service name"
                />
                <input
                  className={cn(input, "w-24 shrink-0")}
                  value={svc.price ?? ""}
                  placeholder="Price"
                  onChange={(e) => updateService(svc.id, { price: e.target.value || undefined })}
                  aria-label="Price"
                />
              </div>
              <input
                className={cn(input, "mt-2 text-sm")}
                value={svc.description}
                placeholder="Short description (optional)"
                onChange={(e) => updateService(svc.id, { description: e.target.value })}
                aria-label="Description"
              />
              <div className="mt-2 flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="size-5 accent-[#7b2d33]"
                    checked={svc.enabled}
                    onChange={(e) => updateService(svc.id, { enabled: e.target.checked })}
                  />
                  Show on website
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Remove "${svc.name}"?`)) removeService(svc.id);
                  }}
                  className="flex items-center gap-1 text-sm font-medium text-destructive"
                >
                  <Trash2 className="size-4" /> Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={addService}
          className="mt-3 flex h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted"
        >
          <Plus className="size-4" /> Add service
        </button>
      </Card>
    </div>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="font-display text-xl font-semibold">{title}</h2>
      {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <select className={input} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: number;
  options: [number, string][];
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <select className={input} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
