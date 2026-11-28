"use client";

import { useMemo, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { adminUpdateAppointment, createBooking } from "@/lib/store";
import { getDayConfig, getDaySlots, type FieldErrors } from "@/lib/slots";
import { formatTime, shopNow } from "@/lib/time";
import type { Appointment, AppointmentStatus, ShopState } from "@/lib/types";
import { cn } from "@/lib/utils";

export type DialogState =
  | { mode: "add"; date: string; time?: number }
  | { mode: "edit"; appointment: Appointment }
  | null;

const field =
  "h-12 w-full rounded-xl border border-input bg-card px-3 text-base outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";

export function BookingDialog({
  shop,
  state,
  onClose,
  onSaved,
}: {
  shop: ShopState;
  state: DialogState;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto bg-card p-5 sm:max-w-md">
        {state && (
          <BookingForm
            key={state.mode === "edit" ? state.appointment.id : `add-${state.date}-${state.time}`}
            shop={shop}
            state={state}
            onClose={onClose}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BookingForm({
  shop,
  state,
  onClose,
  onSaved,
}: {
  shop: ShopState;
  state: NonNullable<DialogState>;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const editing = state.mode === "edit" ? state.appointment : null;
  const [date, setDate] = useState(editing?.date ?? (state.mode === "add" ? state.date : shopNow().date));
  const [time, setTime] = useState<number | null>(
    editing?.time ?? (state.mode === "add" ? (state.time ?? null) : null),
  );
  const [name, setName] = useState(editing?.name ?? "");
  const [phone, setPhone] = useState(editing?.phone ?? "");
  const [serviceId, setServiceId] = useState(editing?.serviceId ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [status, setStatus] = useState<AppointmentStatus>(editing?.status ?? "confirmed");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);

  const closed = getDayConfig(shop, date).closed;
  const slots = useMemo(
    () => getDaySlots(shop, date, new Date(), { ignoreLead: true, excludeId: editing?.id }),
    [shop, date, editing?.id],
  );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    if (time === null) {
      setError("Please choose a time.");
      return;
    }
    lock.current = true;
    setSaving(true);
    const payload = { name, phone, notes, serviceId: serviceId || null, date, time };
    const res = await (editing
      ? adminUpdateAppointment(editing.id, { ...payload, status })
      : createBooking(payload, { actor: "admin", source: "phone" }));
    lock.current = false;
    setSaving(false);
    if (res.ok) {
      onSaved(editing ? "Booking updated" : `Booked ${res.value.name} at ${formatTime(res.value.time)}`);
      onClose();
    } else {
      setErrors(res.fields ?? {});
      setError(res.error);
    }
  }

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle className="font-display text-2xl font-semibold">
          {editing ? "Edit booking" : "Add Phone Booking"}
        </DialogTitle>
        <DialogDescription>
          {editing ? "Change details, move the time, or update the status." : "Pick a time, type the name, save."}
        </DialogDescription>
      </DialogHeader>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Day</span>
        <input
          type="date"
          className={field}
          value={date}
          onChange={(e) => {
            if (e.target.value) {
              setDate(e.target.value);
              setTime(null);
            }
          }}
        />
      </label>

      <div>
        <span className="mb-1.5 block text-sm font-semibold">Time</span>
        {closed ? (
          <p className="rounded-xl bg-muted px-3 py-3 text-sm">The shop is closed this day.</p>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {slots.map((s) => {
              const free = s.remaining > 0 && s.status !== "blocked";
              const tooLate = s.status === "past" && !free;
              const selected = time === s.time;
              return (
                <button
                  key={s.time}
                  type="button"
                  disabled={!free && !selected}
                  onClick={() => setTime(s.time)}
                  className={cn(
                    "flex h-14 flex-col items-center justify-center rounded-xl border text-sm font-semibold tabular-nums",
                    selected && "border-primary bg-primary text-primary-foreground",
                    !selected && free && "border-border bg-card hover:border-primary/50",
                    !selected && !free && "border-transparent bg-muted text-muted-foreground/60",
                  )}
                >
                  {formatTime(s.time)}
                  <span className={cn("text-[10px] font-medium", selected ? "text-primary-foreground/80" : "text-muted-foreground")}>
                    {s.status === "blocked" ? "Blocked" : free ? `${s.remaining} free` : tooLate ? "Past" : "Full"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {errors.slot && <p className="mt-1.5 text-sm text-destructive">{errors.slot}</p>}
      </div>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Customer name</span>
        <input className={cn(field, errors.name && "border-destructive")} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. John" />
        {errors.name && <span className="mt-1 block text-sm text-destructive">{errors.name}</span>}
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">
          Phone <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <input className={cn(field, errors.phone && "border-destructive")} value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" placeholder="(404) 555-0123" />
        {errors.phone && <span className="mt-1 block text-sm text-destructive">{errors.phone}</span>}
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Service</span>
          <select className={field} value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            <option value="">Not specified</option>
            {shop.services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {editing && (
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Status</span>
            <select className={field} value={status} onChange={(e) => setStatus(e.target.value as AppointmentStatus)}>
              <option value="confirmed">Confirmed</option>
              <option value="completed">Completed</option>
              <option value="no_show">No-show</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
        )}
      </div>

      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">
          Notes <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <textarea className={cn(field, "h-20 resize-none py-2.5")} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      {error && (
        <p className="flex items-center gap-1.5 rounded-xl bg-destructive/5 px-3 py-2.5 text-sm text-destructive" role="alert">
          <AlertCircle className="size-4 shrink-0" /> {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button type="button" onClick={onClose} className="h-12 rounded-full border border-border font-semibold hover:bg-muted">
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          Save
        </button>
      </div>
    </form>
  );
}
