import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { SHOP } from "@/lib/shop";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-16 text-center">
        <p className="text-xs font-semibold tracking-[0.25em] text-brass uppercase">Page not found</p>
        <h1 className="mt-3 font-display text-3xl font-semibold">We couldn&apos;t find that page</h1>
        <p className="mt-2 text-muted-foreground">The link may be mistyped or out of date.</p>
        <div className="mt-8 grid gap-3">
          <a
            href="/book"
            className="inline-flex h-12 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground"
          >
            Book an Appointment
          </a>
          <Link href="/" className="inline-flex h-12 items-center justify-center rounded-full border border-charcoal/20 bg-card font-semibold">
            Go to the homepage
          </Link>
          <a href={SHOP.phoneHref} className="text-sm font-semibold text-primary">
            Or call {SHOP.phoneDisplay}
          </a>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
