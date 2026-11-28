import Link from "next/link";
import { MapPin, Phone, Scissors } from "lucide-react";
import { DEMO_MODE, SHOP } from "@/lib/shop";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-full border border-brass/60 text-primary">
            <Scissors className="size-4" aria-hidden />
          </span>
          <span className="font-display text-[15px] leading-tight font-semibold sm:text-base">
            Sage Hill <span className="hidden sm:inline">Village </span>Barber Shop
          </span>
        </Link>
        <nav className="flex items-center gap-1">
          <a
            href={SHOP.phoneHref}
            className="flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-muted"
            aria-label={`Call ${SHOP.phoneDisplay}`}
          >
            <Phone className="size-4" aria-hidden />
            <span className="hidden sm:inline">{SHOP.phoneDisplay}</span>
          </a>
          <a
            href="/book"
            className="flex h-9 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Book
          </a>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-charcoal text-[#e9dfcb]">
      <div className="barber-stripe h-1.5 opacity-80" aria-hidden />
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div>
          <p className="font-display text-lg font-semibold text-[#fbf6ec]">{SHOP.name}</p>
          <p className="mt-2 text-sm text-[#c9bda5]">A traditional neighborhood barbershop in Atlanta.</p>
        </div>
        <div className="space-y-2 text-sm">
          <a href={SHOP.mapsHref} target="_blank" rel="noopener noreferrer" className="flex gap-2 hover:text-white">
            <MapPin className="mt-0.5 size-4 shrink-0 text-brass" aria-hidden />
            <span>
              {SHOP.street}
              <br />
              {SHOP.cityLine}
            </span>
          </a>
          <a href={SHOP.phoneHref} className="flex gap-2 hover:text-white">
            <Phone className="mt-0.5 size-4 shrink-0 text-brass" aria-hidden />
            {SHOP.phoneDisplay}
          </a>
        </div>
        <div className="space-y-2 text-sm">
          <a href="/book" className="block hover:text-white">
            Book an appointment
          </a>
          <Link href="/my-bookings" className="block hover:text-white">
            My bookings
          </Link>
          <Link href="/privacy" className="block hover:text-white">
            Privacy notice
          </Link>
          <Link href="/admin" className="block hover:text-white">
            Owner login
          </Link>
        </div>
      </div>
      {DEMO_MODE && (
        <p className="border-t border-white/10 px-4 py-4 text-center text-xs text-[#a89d88]">
          This is an independent prototype, not affiliated with or operated by {SHOP.name}.
        </p>
      )}
    </footer>
  );
}
