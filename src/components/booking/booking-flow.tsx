"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck,
  CalendarDays,
  CalendarX2,
  ChevronRight,
  Check,
  CircleCheckBig,
  Clock,
  Loader2,
  Phone,
  Scissors,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createBooking, useLoadError, useNow, useShop } from "@/lib/store";
import {
  canCustomerCancel,
  getBookableDays,
  getDaySlots,
  normalizePhone,
  validateContact,
  type FieldErrors,
} from "@/lib/slots";
import { formatDate, formatTime } from "@/lib/time";
import { DEMO_MODE, SHOP } from "@/lib/shop";
import type { Appointment } from "@/lib/types";
import { CancelSection } from "./cancel-section";
import { DateGrid } from "./date-grid";
import { LoadingState } from "./loading-state";

type Step = "service" | "date" | "time" | "details" | "review" | "done";
const NOT_SURE = "not-sure";

export function BookingFlow() {
  const shop = useShop();
  const loadError = useLoadError();
  const now = useNow();

  const [step, setStep] = useState<Step>("service");
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [website, setWebsite] = useState(""); // honeypot — humans never see this field
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [booked, setBooked] = useState<Appointment | null>(null);
  const [previous, setPrevious] = useState<Appointment | null>(null); // booking made just before "Book another time"
  const submitLock = useRef(false);

  const days = useMemo(() => (shop && now ? getBookableDays(shop, now) : []), [shop, now]);
  const slots = useMemo(
    () => (shop && now && date ? getDaySlots(shop, date, now).filter((s) => s.status === "available") : []),
    [shop, now, date],
  );

  // Each step is a browser-history entry, so the phone's Back button goes to the
  // previous step instead of leaving the booking page and losing everything.
  useEffect(() => {
    window.history.replaceState({ ...window.history.state, bookingStep: "service" }, "");
    const onPop = (e: PopStateEvent) => {
      const s = (e.state as { bookingStep?: Step } | null)?.bookingStep;
      if (s) {
        setStep(s);
        setSubmitError(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (!shop || !now) return <LoadingState error={loadError} />;

  // Owner paused online booking: say so plainly and offer the phone instead.
  if (shop.settings.onlineBookingPaused && step !== "done") {
    return (
      <div className="py-10 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-brass/15">
          <Phone className="size-8 text-[#7a5f33]" />
        </div>
        <h1 className="mt-5 font-display text-3xl font-semibold">Online booking is paused</h1>
        <p className="mx-auto mt-2 max-w-sm text-muted-foreground">
          Please call the shop to book. Existing bookings are not affected.
        </p>
        <a
          href={SHOP.phoneHref}
          className="mt-6 inline-flex h-13 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-semibold text-primary-foreground"
        >
          <Phone className="size-5" /> Call {SHOP.phoneDisplay}
        </a>
        <Link href="/my-bookings" className="mt-4 inline-block text-sm font-semibold text-primary underline">
          View or cancel my bookings
        </Link>
      </div>
    );
  }

  const services = shop.services.filter((s) => s.enabled);
  const useServices = shop.settings.servicesEnabled && services.length > 0;
  const steps: Step[] = useServices
    ? ["service", "date", "time", "details", "review"]
    : ["date", "time", "details", "review"];
  const current = step === "service" && !useServices ? "date" : step;
  const stepIndex = steps.indexOf(current as Step);
  const serviceName =
    serviceId && serviceId !== NOT_SURE ? services.find((s) => s.id === serviceId)?.name : "Not sure yet";

  const go = (s: Step, mode: "push" | "replace" = "push") => {
    setStep(s);
    setSubmitError(null);
    const state = { ...window.history.state, bookingStep: s };
    if (mode === "push") window.history.pushState(state, "");
    else window.history.replaceState(state, "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // The on-screen back arrow behaves exactly like the phone's Back button.
  const back = () => window.history.back();

  function submitDetails(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateContact({ name, phone, notes });
    setErrors(errs);
    if (Object.keys(errs).length === 0) go("review");
  }

  async function confirm() {
    if (submitLock.current || date === null || time === null) return;
    submitLock.current = true;
    setSubmitting(true);
    setSubmitError(null);
    // Honeypot filled → silently pretend success without saving.
    if (website) {
      setStep("done");
      return;
    }
    if (DEMO_MODE) await new Promise((r) => setTimeout(r, 450)); // feels like a real network round-trip
    const res = await createBooking(
      { name, phone, notes, serviceId: serviceId === NOT_SURE ? null : serviceId, date, time },
      { actor: "customer", source: "online" },
    );
    setSubmitting(false);
    submitLock.current = false;
    if (res.ok) {
      setBooked(res.value);
      go("done", "replace"); // Back from the confirmation shouldn't land on "Confirm" again
      window.scrollTo({ top: 0 });
    } else if (res.fields?.slot) {
      // The time was taken (or blocked) while the customer was reviewing:
      // send them back to the time list with an explanation, keeping their details.
      setTime(null);
      go("time", "replace");
      setSubmitError(res.error);
    } else {
      setSubmitError(res.error);
    }
  }

  // Jump straight back to the time list for the same day (service, name, phone kept).
  // The previous booking stays visible in a status banner so its state is never a guess.
  function bookAnother() {
    setPrevious(booked);
    setTime(null);
    setNotes("");
    setErrors({}); // (booked is kept so Back returns to that confirmation)
    go(date ? "time" : "date");
  }

  if (current === "done") {
    // Read the live record so a later cancellation (then "Back") shows correctly.
    const live = booked ? (shop.appointments.find((a) => a.id === booked.id) ?? booked) : null;
    return <Confirmation appointment={live} serviceName={serviceName} now={now} onBookAnother={bookAnother} />;
  }

  return (
    <div>
      {/* Progress */}
      <div className="mb-6 flex items-center gap-3">
        {stepIndex > 0 ? (
          <button
            type="button"
            onClick={back}
            className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card hover:bg-muted"
            aria-label="Back"
          >
            <ArrowLeft className="size-4" />
          </button>
        ) : (
          <Link
            href="/"
            className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card hover:bg-muted"
            aria-label="Back to home"
          >
            <ArrowLeft className="size-4" />
          </Link>
        )}
        <div className="flex-1">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Step {stepIndex + 1} of {steps.length}
          </p>
          <div className="mt-1.5 flex gap-1.5">
            {steps.map((s, i) => (
              <span
                key={s}
                className={cn("h-1.5 flex-1 rounded-full", i <= stepIndex ? "bg-primary" : "bg-border")}
              />
            ))}
          </div>
        </div>
      </div>

      {previous && (() => {
        const live = shop.appointments.find((a) => a.id === previous.id) ?? previous;
        const when = `${formatDate(live.date, "EEE, MMM d")} at ${formatTime(live.time)}`;
        const cancelled = live.status === "cancelled";
        return (
          <div
            className={cn(
              "mb-5 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm",
              cancelled
                ? "border-destructive/25 bg-destructive/5"
                : "border-[#cfe0c9] bg-[#eef5eb] text-[#2f5a2a]",
            )}
          >
            {cancelled ? (
              <CalendarX2 className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
            ) : (
              <CircleCheckBig className="mt-0.5 size-5 shrink-0" aria-hidden />
            )}
            <div>
              <p className="font-semibold text-foreground">
                {cancelled ? `Your ${when} booking was cancelled.` : `You're still booked for ${when}.`}
              </p>
              <p className="mt-0.5 text-muted-foreground">
                {cancelled
                  ? "Pick a new time below."
                  : "Booking another time adds a second appointment — it won't replace this one."}{" "}
                <Link href="/my-bookings" className="font-semibold text-primary underline">
                  My bookings
                </Link>
              </p>
            </div>
          </div>
        );
      })()}

      {stepIndex === 0 && !previous && (
        <Link
          href="/my-bookings"
          className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 hover:border-primary/40"
        >
          <span className="flex items-center gap-3">
            <CalendarCheck className="size-5 text-brass" aria-hidden />
            <span>
              <span className="block font-semibold">Already booked?</span>
              <span className="block text-sm text-muted-foreground">View or cancel my bookings</span>
            </span>
          </span>
          <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
        </Link>
      )}

      {current === "service" && (
        <section>
          <StepTitle icon={Scissors} title="What are you coming in for?" subtitle="Every appointment is one hour." />
          <div className="grid gap-2.5">
            {[...services.map((s) => ({ id: s.id, name: s.name, hint: s.description, price: s.price })), {
              id: NOT_SURE,
              name: "Not sure yet",
              hint: "Decide in the chair — or add a note later.",
              price: undefined,
            }].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setServiceId(s.id);
                  go("date");
                }}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50",
                  serviceId === s.id ? "border-primary ring-2 ring-primary/15" : "border-border",
                )}
              >
                <span>
                  <span className="block font-semibold">{s.name}</span>
                  {s.hint ? <span className="mt-0.5 block text-sm text-muted-foreground">{s.hint}</span> : null}
                </span>
                {s.price ? <span className="font-display font-semibold text-primary">{s.price}</span> : null}
              </button>
            ))}
          </div>
        </section>
      )}

      {current === "date" && (
        <section>
          <StepTitle icon={CalendarDays} title="Pick a day" subtitle="Showing the next two weeks." />
          <div className="rounded-2xl border border-border bg-card p-4">
            <DateGrid
              days={days}
              selected={date}
              onSelect={(d) => {
                setDate(d);
                setTime(null);
                go("time");
              }}
            />
          </div>
          {days.every((d) => d.status !== "available") && (
            <Notice>No online times are open right now. Please call {SHOP.phoneDisplay}.</Notice>
          )}
        </section>
      )}

      {current === "time" && date && (
        <section>
          <StepTitle icon={Clock} title={formatDate(date, "EEEE, MMMM d")} subtitle="Choose a start time (Atlanta time)." />
          {submitError && <Notice tone="error">{submitError}</Notice>}
          {slots.length ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {slots.map((s) => (
                <button
                  key={s.time}
                  type="button"
                  onClick={() => {
                    setTime(s.time);
                    go("details");
                  }}
                  className={cn(
                    "flex h-14 flex-col items-center justify-center rounded-xl border bg-card font-semibold tabular-nums transition hover:border-primary/50 hover:bg-primary/5",
                    time === s.time ? "border-primary ring-2 ring-primary/15" : "border-border",
                  )}
                >
                  {formatTime(s.time)}
                  {s.remaining === 1 && (
                    <span className="text-[10px] font-medium tracking-wide text-primary uppercase">Last spot</span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <Notice>
              This day just filled up.{" "}
              <button type="button" className="font-semibold underline" onClick={() => go("date")}>
                Pick another day
              </button>
            </Notice>
          )}
        </section>
      )}

      {current === "details" && (
        <section>
          <StepTitle icon={User} title="Your details" subtitle="So the shop knows who's coming." />
          <form onSubmit={submitDetails} noValidate className="space-y-4">
            <Field label="Name" error={errors.name}>
              <input
                className={inputCls(!!errors.name)}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                placeholder="e.g. John"
                maxLength={80}
              />
            </Field>
            <Field label="Phone number" error={errors.phone}>
              <input
                className={inputCls(!!errors.phone)}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => {
                  const n = normalizePhone(phone);
                  if (n) setPhone(n);
                }}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="(404) 555-0123"
              />
            </Field>
            <Field label="Notes (optional)" error={errors.notes}>
              <textarea
                className={cn(inputCls(!!errors.notes), "h-24 resize-none py-3")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Anything the barber should know?"
                maxLength={500}
              />
            </Field>
            {/* Honeypot */}
            <div className="absolute -left-[9999px]" aria-hidden>
              <label>
                Website
                <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </label>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Your name and phone are only used to manage this appointment.{" "}
              <Link href="/privacy" className="underline">
                Privacy notice
              </Link>
            </p>
            <PrimaryButton type="submit">Continue</PrimaryButton>
          </form>
        </section>
      )}

      {current === "review" && date && time !== null && (
        <section>
          <StepTitle icon={Check} title="Review your booking" />
          <div className="divide-y divide-border rounded-2xl border border-border bg-card">
            <ReviewRow label="Service" value={useServices ? serviceName : "Appointment"} onEdit={useServices ? () => go("service") : undefined} />
            <ReviewRow label="Date" value={formatDate(date, "EEEE, MMMM d")} onEdit={() => go("date")} />
            <ReviewRow label="Time" value={`${formatTime(time)} (Atlanta time)`} onEdit={() => go("time")} />
            <ReviewRow label="Name" value={name.trim()} onEdit={() => go("details")} />
            <ReviewRow label="Phone" value={normalizePhone(phone) ?? phone} onEdit={() => go("details")} />
            {notes.trim() && <ReviewRow label="Notes" value={notes.trim()} onEdit={() => go("details")} />}
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            Need to cancel? You can cancel online until the day before. On the day, please call the shop.
          </p>
          {DEMO_MODE && (
            <Notice tone="demo">
              Demo only — this creates a <strong>test booking</strong> on this device. The shop will not receive it.
            </Notice>
          )}
          {submitError && <Notice tone="error">{submitError}</Notice>}
          <div className="mt-5">
            <PrimaryButton onClick={confirm} disabled={submitting}>
              {submitting ? <Loader2 className="size-5 animate-spin" /> : null}
              {submitting ? "Booking…" : DEMO_MODE ? "Confirm Test Booking" : "Confirm Booking"}
            </PrimaryButton>
          </div>
        </section>
      )}
    </div>
  );
}

function Confirmation({
  appointment,
  serviceName,
  now,
  onBookAnother,
}: {
  appointment: Appointment | null;
  serviceName?: string;
  now: Date;
  onBookAnother: () => void;
}) {
  if (!appointment) {
    return (
      <div className="py-16 text-center">
        <CircleCheckBig className="mx-auto size-12 text-primary" />
        <p className="mt-4 font-display text-2xl font-semibold">Request received</p>
      </div>
    );
  }
  if (appointment.status === "cancelled") {
    return (
      <div className="text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-destructive/10">
          <CalendarX2 className="size-9 text-destructive" />
        </div>
        <h2 className="mt-5 font-display text-3xl font-semibold">Booking cancelled</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          {formatDate(appointment.date, "EEEE, MMMM d")} at {formatTime(appointment.time)} is free again.
        </p>
        <button
          type="button"
          onClick={onBookAnother}
          className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground"
        >
          Pick a new time
        </button>
      </div>
    );
  }
  return (
    <div className="text-center">
      <div className="mx-auto grid size-16 place-items-center rounded-full bg-primary/10">
        <CircleCheckBig className="size-9 text-primary" />
      </div>
      <h2 className="mt-5 font-display text-3xl font-semibold">
        {DEMO_MODE ? "Test booking saved" : "You're booked!"}
      </h2>
      {DEMO_MODE && (
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          This is a demo. No real appointment was made and the shop was not notified.
        </p>
      )}
      <div className="mt-6 rounded-2xl border border-border bg-card p-5 text-left">
        <p className="font-display text-xl font-semibold">{formatDate(appointment.date, "EEEE, MMMM d")}</p>
        <p className="mt-0.5 text-lg tabular-nums">{formatTime(appointment.time)}</p>
        <dl className="mt-4 space-y-1.5 text-sm">
          {appointment.serviceId || serviceName ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Service</dt>
              <dd className="font-medium">{serviceName}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{appointment.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Location</dt>
            <dd className="text-right font-medium">{SHOP.street}</dd>
          </div>
        </dl>
      </div>
      <div className="mt-5 grid gap-3">
        <button
          type="button"
          onClick={onBookAnother}
          className="inline-flex h-12 items-center justify-center rounded-full border border-charcoal/20 bg-card font-semibold hover:bg-muted"
        >
          See other available times
        </button>
        <CancelSection appt={appointment} now={now} />
        {canCustomerCancel(appointment, now) && (
          <a
            href={SHOP.phoneHref}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full font-semibold text-primary hover:bg-primary/5"
          >
            <Phone className="size-4" /> Questions? Call {SHOP.phoneDisplay}
          </a>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Cancel online until the day before your appointment. You can find this booking anytime under{" "}
        <Link href="/my-bookings" className="font-semibold underline">
          My bookings
        </Link>
        .
      </p>
    </div>
  );
}

// ---------- small UI helpers ----------

function StepTitle({ icon: Icon, title, subtitle }: { icon: typeof Clock; title: string; subtitle?: string }) {
  return (
    <div className="mb-5">
      <h1 className="flex items-center gap-2.5 font-display text-2xl font-semibold sm:text-3xl">
        <Icon className="size-5 text-brass" aria-hidden />
        {title}
      </h1>
      {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {error && (
        <span className="mt-1.5 flex items-center gap-1 text-sm text-destructive" role="alert">
          <AlertCircle className="size-4" /> {error}
        </span>
      )}
    </label>
  );
}

export function inputCls(invalid: boolean) {
  return cn(
    "h-12 w-full rounded-xl border bg-card px-4 text-base outline-none transition placeholder:text-muted-foreground/60 focus:border-primary focus:ring-3 focus:ring-primary/15",
    invalid ? "border-destructive" : "border-input",
  );
}

function PrimaryButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:translate-y-px disabled:opacity-60"
    />
  );
}

function ReviewRow({ label, value, onEdit }: { label: string; value?: string; onEdit?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className="mt-0.5 font-medium break-words">{value}</p>
      </div>
      {onEdit && (
        <button type="button" onClick={onEdit} className="shrink-0 text-sm font-semibold text-primary">
          Edit
        </button>
      )}
    </div>
  );
}

function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "error" | "demo" }) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cn(
        "mt-4 flex gap-2 rounded-xl border px-4 py-3 text-sm",
        tone === "error" && "border-destructive/30 bg-destructive/5 text-destructive",
        tone === "demo" && "border-brass/40 bg-brass/10 text-[#5e4a28]",
        tone === "info" && "border-border bg-card",
      )}
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}
