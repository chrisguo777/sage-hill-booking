import { ArrowRight, CalendarCheck, Clock, MapPin, Navigation, Phone } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { HoursList, ServicesList } from "@/components/live-shop-info";
import { DEMO_MODE, SHOP } from "@/lib/shop";

function Provisional({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-brass/50 bg-brass/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-[#7a5f33] uppercase">
      {children}
    </span>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        {/* Hero */}
        <section className="paper-grain relative overflow-hidden">
          <div className="mx-auto max-w-5xl px-4 pt-12 pb-14 sm:pt-20 sm:pb-20">
            <p className="flex items-center gap-3 text-xs font-semibold tracking-[0.25em] text-brass uppercase">
              <span className="h-px w-8 bg-brass" aria-hidden />
              Briarcliff Rd · Atlanta
            </p>
            <h1 className="mt-5 max-w-2xl font-display text-[2.6rem] leading-[1.05] font-semibold tracking-tight sm:text-6xl">
              Book Your Next <span className="text-primary italic">Haircut</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              {SHOP.name} — a traditional neighborhood barbershop. Pick a time that works for you, no phone tag
              required.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href="/book"
                className="inline-flex h-13 items-center justify-center gap-2 rounded-full bg-primary px-7 text-base font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:translate-y-px"
              >
                <CalendarCheck className="size-5" aria-hidden />
                Book an Appointment
              </a>
              <a
                href={SHOP.phoneHref}
                className="inline-flex h-13 items-center justify-center gap-2 rounded-full border border-charcoal/20 bg-card px-7 text-base font-semibold transition hover:bg-muted"
              >
                <Phone className="size-5" aria-hidden />
                Call {SHOP.phoneDisplay}
              </a>
            </div>
            <a
              href="/my-bookings"
              className="mt-4 inline-block text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              Already booked? View my bookings →
            </a>
          </div>
          <div className="barber-stripe h-2" aria-hidden />
        </section>

        {/* About */}
        <section className="mx-auto max-w-5xl px-4 py-14">
          <div className="grid gap-8 sm:grid-cols-[1fr_1.4fr] sm:items-center">
            <h2 className="font-display text-3xl leading-tight font-semibold">
              The old-school
              <br />
              barbershop experience.
            </h2>
            <p className="leading-relaxed text-muted-foreground">
              Straightforward cuts and friendly conversation at a neighborhood shop. Online booking simply saves you
              a phone call — the barbers can keep cutting while you pick your time.
            </p>
          </div>
        </section>

        {/* Services */}
        <section className="border-y border-border/70 bg-secondary/40">
          <div className="mx-auto max-w-5xl px-4 py-14">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-display text-3xl font-semibold">Services</h2>
              {DEMO_MODE && <Provisional>Demo content · to be confirmed</Provisional>}
            </div>
            <div className="mt-6">
              <ServicesList />
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Service list and prices are placeholders until confirmed by the shop.
            </p>
          </div>
        </section>

        {/* Hours + Location */}
        <section className="mx-auto grid max-w-5xl gap-6 px-4 py-14 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
                <Clock className="size-5 text-brass" aria-hidden />
                Hours
              </h2>
              {DEMO_MODE && <Provisional>Provisional</Provisional>}
            </div>
            <div className="mt-3">
              <HoursList />
            </div>
          </div>

          <div className="flex flex-col rounded-2xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 font-display text-2xl font-semibold">
              <MapPin className="size-5 text-brass" aria-hidden />
              Visit Us
            </h2>
            <address className="mt-4 text-lg leading-relaxed not-italic">
              {SHOP.street}
              <br />
              {SHOP.cityLine}
            </address>
            <div className="mt-auto grid gap-3 pt-6">
              <a
                href={SHOP.mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-charcoal px-6 font-semibold text-[#fbf6ec] hover:bg-charcoal/90"
              >
                <Navigation className="size-4" aria-hidden />
                Get Directions
              </a>
              <a
                href={SHOP.phoneHref}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-charcoal/20 px-6 font-semibold hover:bg-muted"
              >
                <Phone className="size-4" aria-hidden />
                Call Us
              </a>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-5xl px-4 pb-16">
          <a
            href="/book"
            className="group flex items-center justify-between gap-4 rounded-2xl bg-primary px-6 py-6 text-primary-foreground transition hover:bg-primary/95"
          >
            <span>
              <span className="block font-display text-2xl font-semibold">Ready for a fresh cut?</span>
              <span className="mt-1 block text-sm text-primary-foreground/80">See open times for the next two weeks.</span>
            </span>
            <ArrowRight className="size-6 shrink-0 transition group-hover:translate-x-1" aria-hidden />
          </a>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
