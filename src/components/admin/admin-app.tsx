"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Ban,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ListChecks,
  Loader2,
  Lock,
  LogOut,
  Phone,
  Plus,
  RotateCcw,
  Settings as SettingsIcon,
  Unlock,
  UserRound,
  X,
} from "lucide-react";
import {
  addBlock,
  ownerLoginConfigured,
  removeBlocksAt,
  resetDemo,
  setAdminErrorHandler,
  setAppointmentStatus,
  setDayOverride,
  signInOwner,
  signOutOwner,
  updateSettings,
  useAdminError,
  useAdminShop,
  useNow,
  useOwner,
} from "@/lib/store";
import { activeAppointmentsAt, getDayConfig, getDaySlots, isFirstVisit } from "@/lib/slots";
import { addDays, formatDate, formatShortTime, formatTime, shopNow } from "@/lib/time";
import { DEMO_MODE } from "@/lib/shop";
import type { Appointment, ShopState } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BookingDialog, type DialogState } from "./booking-dialog";
import { SettingsPanel } from "./settings-panel";

// ---------- demo "session" (sessionStorage) ----------
const SESSION_KEY = "sage-hill-demo-admin";
const sessionListeners = new Set<() => void>();
function readSession() {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}
function writeSession(on: boolean) {
  try {
    if (on) sessionStorage.setItem(SESSION_KEY, "1");
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {}
  sessionListeners.forEach((l) => l());
}
function useDemoSession(): boolean | null {
  return useSyncExternalStore(
    (cb) => {
      sessionListeners.add(cb);
      return () => sessionListeners.delete(cb);
    },
    readSession,
    () => null,
  );
}

export function AdminApp() {
  return DEMO_MODE ? <DemoAdmin /> : <LiveAdmin />;
}

function Spinner() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-muted-foreground">
      <Loader2 className="size-6 animate-spin" aria-label="Loading" />
    </div>
  );
}

function DemoAdmin() {
  const signedIn = useDemoSession();
  const shop = useAdminShop();
  const now = useNow();

  if (signedIn === null || !shop || !now) return <Spinner />;
  if (!signedIn) return <DemoLogin />;
  return <Dashboard shop={shop} now={now} onSignOut={() => writeSession(false)} />;
}

function LoginShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-sm px-4 py-16">
      <div className="mx-auto grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
        <Lock className="size-6" />
      </div>
      <h1 className="mt-5 text-center font-display text-3xl font-semibold">Owner Login</h1>
      {children}
      <Link href="/" className="mt-6 block text-center text-sm font-semibold text-primary">
        ← Back to website
      </Link>
    </div>
  );
}

function DemoLogin() {
  return (
    <LoginShell>
      <p className="mt-2 text-center text-sm text-muted-foreground">
        Demo mode uses sample data stored on this device only. A real version would use a secure owner login.
      </p>
      <button
        type="button"
        onClick={() => writeSession(true)}
        className="mt-8 h-13 w-full rounded-full bg-primary text-base font-semibold text-primary-foreground hover:bg-primary/90"
      >
        Enter Demo Admin
      </button>
    </LoginShell>
  );
}

// ---------- live mode: Supabase Auth ----------

function LiveAdmin() {
  const owner = useOwner();
  if (owner.status === "loading") return <Spinner />;
  if (owner.status === "signed-out") return <LiveLogin />;
  if (owner.status === "not-owner") {
    return (
      <LoginShell>
        <p className="mt-4 rounded-xl border border-border bg-card p-4 text-center text-sm">
          <strong>{owner.email}</strong> is signed in, but this account doesn&apos;t have owner access.
        </p>
        <button
          type="button"
          onClick={() => void signOutOwner()}
          className="mt-4 h-12 w-full rounded-full border border-border bg-card font-semibold hover:bg-muted"
        >
          Sign out
        </button>
      </LoginShell>
    );
  }
  return <LiveDashboard />;
}

function LiveDashboard() {
  const shop = useAdminShop();
  const error = useAdminError();
  const now = useNow();
  if (!shop || !now) {
    if (!error) return <Spinner />;
    return (
      <LoginShell>
        <p
          className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-center text-sm text-destructive"
          role="alert"
        >
          {error}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 h-12 w-full rounded-full bg-primary font-semibold text-primary-foreground"
        >
          Try again
        </button>
      </LoginShell>
    );
  }
  return (
    <Dashboard
      shop={shop}
      now={now}
      onSignOut={() => {
        if (confirm("Sign out of the Owner Dashboard?")) void signOutOwner();
      }}
    />
  );
}

const loginField =
  "h-12 w-full rounded-xl border border-input bg-card px-4 text-base outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";

function LiveLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ownerLoginConfigured) {
    return (
      <LoginShell>
        <p className="mt-4 rounded-xl border border-border bg-card p-4 text-center text-sm">
          Owner login is not configured yet.
        </p>
      </LoginShell>
    );
  }

  return (
    <LoginShell>
      <form
        className="mt-8 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError(null);
          const err = await signInOwner(email, password);
          setBusy(false);
          if (err) setError(err);
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Email</span>
          <input
            className={loginField}
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Password</span>
          <input
            className={loginField}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="rounded-xl bg-destructive/5 px-3 py-2.5 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {busy && <Loader2 className="size-5 animate-spin" />}
          Sign in
        </button>
        <p className="text-center text-xs text-muted-foreground">
          Forgot your password? Ask the person who set up this site to reset it.
        </p>
      </form>
    </LoginShell>
  );
}

type Tab = "day" | "upcoming" | "settings";

function Dashboard({ shop, now, onSignOut }: { shop: ShopState; now: Date; onSignOut: () => void }) {
  const today = shopNow(now).date;
  const [tab, setTab] = useState<Tab>("day");
  const [date, setDate] = useState(today);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600);
  };
  // Live mode: a save that fails after the screen already changed shows up as a toast.
  useEffect(() => {
    setAdminErrorHandler((msg) => {
      setToast(msg);
      setTimeout(() => setToast((t) => (t === msg ? null : t)), 5000);
    });
    return () => setAdminErrorHandler(null);
  }, []);

  return (
    <div className="min-h-dvh bg-[#f1ebdf] pb-28">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-semibold">Owner Dashboard</span>
            {DEMO_MODE && (
              <span className="rounded-full bg-brass/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#7a5f33] uppercase">
                Demo
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Link href="/" className="grid size-9 place-items-center rounded-full hover:bg-muted" aria-label="View website">
              <ExternalLink className="size-4" />
            </Link>
            <button
              type="button"
              onClick={onSignOut}
              className="grid size-9 place-items-center rounded-full hover:bg-muted"
              aria-label="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-3xl gap-1 px-3 pb-2">
          {(
            [
              ["day", "Schedule", CalendarDays],
              ["upcoming", "Upcoming", ListChecks],
              ["settings", "Settings", SettingsIcon],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                "flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition",
                tab === key ? "bg-charcoal text-[#fbf6ec]" : "text-muted-foreground hover:bg-muted",
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-4">
        {shop.settings.onlineBookingPaused && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3">
            <div>
              <p className="font-semibold text-destructive">Online booking is paused</p>
              <p className="text-sm text-muted-foreground">Customers are asked to call. Phone bookings still work.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                updateSettings({ onlineBookingPaused: false });
                flash("Online booking is back on");
              }}
              className="h-10 shrink-0 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              Resume
            </button>
          </div>
        )}
        {tab === "day" && (
          <DayView
            shop={shop}
            now={now}
            date={date}
            today={today}
            setDate={setDate}
            onAdd={(time) => setDialog({ mode: "add", date, time })}
            onEdit={(a) => setDialog({ mode: "edit", appointment: a })}
            flash={flash}
          />
        )}
        {tab === "upcoming" && (
          <UpcomingView shop={shop} today={today} onEdit={(a) => setDialog({ mode: "edit", appointment: a })} />
        )}
        {tab === "settings" && <SettingsPanel shop={shop} flash={flash} />}

        {DEMO_MODE && tab === "settings" && (
          <button
            type="button"
            onClick={() => {
              if (confirm("Reset all demo data back to the sample day?")) {
                resetDemo();
                setDate(shopNow().date);
                flash("Demo data reset");
              }
            }}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full border border-border bg-card font-semibold hover:bg-muted"
          >
            <RotateCcw className="size-4" /> Reset demo data
          </button>
        )}
      </main>

      {/* The most important action, always one tap away */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 p-3 backdrop-blur">
        <button
          type="button"
          onClick={() => setDialog({ mode: "add", date: tab === "day" ? date : today })}
          className="mx-auto flex h-14 w-full max-w-3xl items-center justify-center gap-2 rounded-full bg-primary text-lg font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 active:translate-y-px"
        >
          <Plus className="size-5" /> Add Phone Booking
        </button>
      </div>

      <BookingDialog shop={shop} state={dialog} onClose={() => setDialog(null)} onSaved={flash} />

      {toast && (
        <div className="fixed inset-x-0 bottom-24 z-50 flex justify-center px-4" role="status">
          <div className="rounded-full bg-charcoal px-5 py-2.5 text-sm font-medium text-[#fbf6ec] shadow-lg">{toast}</div>
        </div>
      )}
    </div>
  );
}

// ---------- Schedule (calendar + day list) ----------

function DayView({
  shop,
  now,
  date,
  today,
  setDate,
  onAdd,
  onEdit,
  flash,
}: {
  shop: ShopState;
  now: Date;
  date: string;
  today: string;
  setDate: (d: string) => void;
  onAdd: (time?: number) => void;
  onEdit: (a: Appointment) => void;
  flash: (m: string) => void;
}) {
  const cfg = getDayConfig(shop, date);
  const slots = getDaySlots(shop, date, now, { ignoreLead: true });
  // Overbooked customers beyond capacity are flagged per hour; don't let them hide open hours here.
  const totalBooked = slots.reduce((n, s) => n + Math.min(s.booked, s.capacity), 0);
  const totalSeats = slots.reduce((n, s) => n + s.capacity, 0);
  const strip = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);
  // Bookings that no longer fit the schedule (day closed, or hours changed after they booked).
  // Closing a day or changing hours never cancels anyone, so the owner must still see them.
  const dayAppts = shop.appointments.filter((a) => a.date === date && a.status !== "cancelled");
  const slotSet = new Set(slots.map((s) => s.time));
  const stranded = (cfg.closed ? dayAppts : dayAppts.filter((a) => !slotSet.has(a.time))).sort(
    (x, y) => x.time - y.time,
  );

  return (
    <div>
      {/* Calendar strip */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setDate(addDays(date, -1))}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card"
          aria-label="Previous day"
        >
          <ChevronLeft className="size-4" />
        </button>
        <div className="flex-1 text-center">
          <p className="font-display text-xl leading-tight font-semibold">
            {date === today ? "Today" : formatDate(date, "EEEE")}
          </p>
          <p className="text-sm text-muted-foreground">{formatDate(date, "MMMM d, yyyy")}</p>
        </div>
        <button
          type="button"
          onClick={() => setDate(addDays(date, 1))}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-border bg-card"
          aria-label="Next day"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>

      <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {strip.map((d) => {
          const c = getDayConfig(shop, d);
          const count = shop.appointments.filter((a) => a.date === d && a.status !== "cancelled").length;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setDate(d)}
              className={cn(
                "flex w-13 shrink-0 flex-col items-center rounded-xl border py-1.5 text-xs",
                d === date ? "border-charcoal bg-charcoal text-[#fbf6ec]" : "border-border bg-card",
                c.closed && !count && d !== date && "opacity-50",
              )}
            >
              <span className="font-medium">{formatDate(d, "EEE")}</span>
              <span className="text-base font-bold tabular-nums">{formatDate(d, "d")}</span>
              <span
                className={cn(
                  "text-[10px]",
                  c.closed && count
                    ? "font-bold text-destructive"
                    : d === date
                      ? "text-[#e9dfcb]"
                      : "text-muted-foreground",
                )}
              >
                {c.closed ? (count ? `Closed·${count}` : "Closed") : count ? `${count} booked` : "—"}
              </span>
            </button>
          );
        })}
        {date !== today && (
          <button
            type="button"
            onClick={() => setDate(today)}
            className="shrink-0 self-center px-2 text-sm font-semibold text-primary"
          >
            Today
          </button>
        )}
      </div>

      {/* Day controls */}
      <div className="mt-4 rounded-2xl border border-border bg-card p-4">
        {cfg.closed ? (
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold">Closed</p>
              <p className="text-sm text-muted-foreground">
                {cfg.override?.closed ? "You closed this day." : "Regular day off."}
              </p>
            </div>
            {cfg.override?.closed && (
              <button
                type="button"
                onClick={() => {
                  setDayOverride(date, { closed: false });
                  flash("Day reopened");
                }}
                className="h-10 rounded-full border border-border px-4 text-sm font-semibold"
              >
                Reopen
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold tabular-nums">
                  {totalBooked} of {totalSeats} spots booked
                </p>
                <p className="text-sm text-muted-foreground">
                  {cfg.hours && `${formatShortTime(cfg.hours.open)} – ${formatShortTime(cfg.hours.close)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const n = dayAppts.length;
                  const warning = n
                    ? `\n\n${n} customer${n > 1 ? "s are" : " is"} already booked this day. Closing will NOT cancel them — please call them.`
                    : "";
                  if (confirm(`Close ${formatDate(date, "EEEE, MMM d")}? Customers won't be able to book.${warning}`)) {
                    setDayOverride(date, { closed: true });
                    flash("Day closed");
                  }
                }}
                className="h-10 rounded-full border border-border px-4 text-sm font-semibold"
              >
                Close day
              </button>
            </div>
            <div className="mt-4">
              <p className="mb-2 text-sm font-semibold">Barbers working this day</p>
              <div className="grid grid-cols-2 gap-2 rounded-full bg-muted p-1">
                {[1, 2].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setDayOverride(date, { barbers: n });
                      flash(n === 1 ? "Only 1 barber — 1 customer per hour" : "2 barbers — 2 customers per hour");
                    }}
                    className={cn(
                      "flex h-10 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition",
                      cfg.barbers === n ? "bg-card shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    <UserRound className="size-4" />
                    {n === 1 ? "1 barber" : "2 barbers"}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {stranded.length > 0 && (
        <section className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-3" role="alert">
          <p className="px-1 font-semibold text-destructive">
            {cfg.closed
              ? `${stranded.length} still booked on a closed day`
              : `${stranded.length} booked outside current opening hours`}
          </p>
          <p className="px-1 text-sm text-muted-foreground">
            These bookings were not cancelled. Please call the customers, then cancel or move them.
          </p>
          <div className="mt-2 space-y-2">
            {stranded.map((a) => (
              <div key={a.id}>
                <p className="px-1 pb-1 text-sm font-semibold tabular-nums">{formatTime(a.time)}</p>
                <AppointmentCard a={a} shop={shop} onEdit={() => onEdit(a)} flash={flash} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Hour-by-hour */}
      {!cfg.closed && (
        <ul className="mt-4 space-y-3">
          {slots.map((s) => {
            const appts = activeAppointmentsAt(shop, date, s.time);
            const blockedAll = s.capacity === 0;
            const past = s.status === "past";
            return (
              <li key={s.time} className={cn("rounded-2xl border border-border bg-card", past && "opacity-60")}>
                <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
                  <p className="font-display text-lg font-semibold tabular-nums">{formatTime(s.time)}</p>
                  <SlotBadge booked={s.booked} capacity={s.capacity} blockedSeats={s.blockedSeats} />
                </div>
                <div className="space-y-2 p-3">
                  {appts.map((a) => (
                    <AppointmentCard key={a.id} a={a} shop={shop} onEdit={() => onEdit(a)} flash={flash} />
                  ))}
                  {s.blockedSeats > 0 && (
                    <div className="flex items-center justify-between rounded-xl bg-muted px-3 py-2.5 text-sm">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <Ban className="size-4" />
                        {blockedAll ? "Whole hour blocked" : `${s.blockedSeats} seat blocked`}
                        {(() => {
                          const reason = shop.blocks.find((b) => b.date === date && b.time === s.time)?.reason;
                          return reason ? ` · ${reason}` : "";
                        })()}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          removeBlocksAt(date, s.time);
                          flash("Unblocked");
                        }}
                        className="flex items-center gap-1 font-semibold text-primary"
                      >
                        <Unlock className="size-3.5" /> Unblock
                      </button>
                    </div>
                  )}
                  {!past && s.remaining > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onAdd(s.time)}
                        className="flex h-10 items-center gap-1.5 rounded-full bg-primary/10 px-4 text-sm font-semibold text-primary hover:bg-primary/15"
                      >
                        <Plus className="size-4" /> Book
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          addBlock({ date, time: s.time, seats: 1 });
                          flash(`Blocked 1 seat at ${formatTime(s.time)}`);
                        }}
                        className="flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted"
                      >
                        <Ban className="size-4" /> Block 1 seat
                      </button>
                      {s.booked === 0 && s.capacity > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            addBlock({ date, time: s.time, seats: "all" });
                            flash(`Blocked ${formatTime(s.time)}`);
                          }}
                          className="flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted"
                        >
                          <Ban className="size-4" /> Block hour
                        </button>
                      )}
                    </div>
                  )}
                  {s.remaining < 0 && (
                    <p className="text-sm font-medium text-destructive">
                      Overbooked — more customers than barbers. Move or cancel one.
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SlotBadge({ booked, capacity, blockedSeats }: { booked: number; capacity: number; blockedSeats: number }) {
  if (capacity === 0) return <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">Blocked</span>;
  const full = booked >= capacity;
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums",
        full ? "bg-charcoal text-[#fbf6ec]" : booked ? "bg-brass/20 text-[#6b5229]" : "bg-[#e3eddf] text-[#2f5a2a]",
      )}
    >
      {full ? "Full" : `${capacity - booked} open`}
      {blockedSeats > 0 && !full ? "" : ""}
    </span>
  );
}

function AppointmentCard({
  a,
  shop,
  onEdit,
  flash,
}: {
  a: Appointment;
  shop: ShopState;
  onEdit: () => void;
  flash: (m: string) => void;
}) {
  const service = shop.services.find((s) => s.id === a.serviceId)?.name;
  return (
    <div className="rounded-xl border border-border/80 bg-background/60 p-3">
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={onEdit} className="min-w-0 text-left">
          <p className="truncate font-semibold">{a.name}</p>
          <p className="text-sm text-muted-foreground">
            {service ?? "Service not specified"}
            {a.status !== "confirmed" && ` · ${statusLabel(a.status)}`}
          </p>
        </button>
        <SourceTag a={a} shop={shop} />
      </div>
      {a.notes && <p className="mt-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-sm">“{a.notes}”</p>}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {a.phone && (
          <a
            href={`tel:${a.phone.replace(/\D/g, "")}`}
            className="flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-medium"
          >
            <Phone className="size-3.5" /> {a.phone}
          </a>
        )}
        <button type="button" onClick={onEdit} className="h-9 rounded-full border border-border px-3 text-sm font-medium">
          Edit
        </button>
        <button
          type="button"
          onClick={() => {
            if (confirm(`Cancel ${a.name}'s booking?`)) {
              setAppointmentStatus(a.id, "cancelled");
              flash("Booking cancelled");
            }
          }}
          className="flex h-9 items-center gap-1 rounded-full px-3 text-sm font-medium text-destructive hover:bg-destructive/5"
        >
          <X className="size-3.5" /> Cancel
        </button>
      </div>
    </div>
  );
}

/** Source badge, plus "New customer" for online bookings from a number with no earlier visits. */
function SourceTag({ a, shop }: { a: Appointment; shop: ShopState }) {
  const isNew = a.source === "online" && isFirstVisit(shop, a);
  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase",
          a.source === "phone" ? "bg-[#e2e8f0] text-[#2f4a6b]" : "bg-primary/10 text-primary",
        )}
      >
        {a.source === "phone" ? "Phone" : "Online"}
      </span>
      {isNew && (
        <span className="rounded-full bg-brass/25 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#5e4a28] uppercase">
          New customer
        </span>
      )}
    </span>
  );
}

function statusLabel(s: Appointment["status"]) {
  return { confirmed: "Confirmed", cancelled: "Cancelled", completed: "Completed", no_show: "No-show" }[s];
}

// ---------- Upcoming list ----------

function UpcomingView({ shop, today, onEdit }: { shop: ShopState; today: string; onEdit: (a: Appointment) => void }) {
  const [showCancelled, setShowCancelled] = useState(false);
  const list = shop.appointments
    .filter((a) => a.date >= today && (showCancelled || a.status !== "cancelled"))
    .sort((x, y) => (x.date === y.date ? x.time - y.time : x.date < y.date ? -1 : 1));
  const groups = new Map<string, Appointment[]>();
  for (const a of list) groups.set(a.date, [...(groups.get(a.date) ?? []), a]);

  return (
    <div>
      <label className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="size-4 accent-[#7b2d33]" />
        Show cancelled
      </label>
      {list.length === 0 && <p className="py-12 text-center text-muted-foreground">No upcoming bookings.</p>}
      {[...groups.entries()].map(([d, appts]) => (
        <section key={d} className="mt-4">
          <h2 className="mb-2 text-sm font-bold tracking-wide text-muted-foreground uppercase">
            {d === today ? "Today" : formatDate(d, "EEEE, MMM d")}
          </h2>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {appts.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => onEdit(a)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50">
                  <span className="w-20 shrink-0 font-semibold tabular-nums">{formatTime(a.time)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate font-medium", a.status === "cancelled" && "line-through opacity-60")}>
                      {a.name}
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {a.phone || "No phone"}
                      {a.status === "cancelled" && ` · Cancelled by ${a.cancelledBy === "customer" ? "customer" : "shop"}`}
                    </span>
                  </span>
                  <SourceTag a={a} shop={shop} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
