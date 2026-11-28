import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { DEMO_MODE, TITLE_SUFFIX } from "@/lib/shop";

export const metadata: Metadata = { title: `Privacy Notice — Sage Hill Village Barber Shop${TITLE_SUFFIX}` };

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
        <h1 className="font-display text-3xl font-semibold">Privacy Notice</h1>
        <div className="mt-6 space-y-4 leading-relaxed text-muted-foreground">
          <p>
            <strong className="text-foreground">What we collect:</strong> when you book, we collect your name, phone
            number, the service and time you choose, and any notes you add.
          </p>
          <p>
            <strong className="text-foreground">Why:</strong> only to manage your appointment — for example, to
            contact you if the shop needs to reschedule.
          </p>
          <p>
            <strong className="text-foreground">Who can see it:</strong> only the shop staff through the private admin
            page. The public booking calendar shows open and taken times only — never names or numbers.
          </p>
          <p>
            <strong className="text-foreground">No tracking:</strong> this site uses no analytics, advertising or
            marketing trackers, and your information is never sold or shared.
          </p>
          {DEMO_MODE && (
            <p className="rounded-xl border border-brass/40 bg-brass/10 p-4 text-[#5e4a28]">
              <strong>Demo mode:</strong> this is an independent prototype. Anything you enter is stored only in this
              browser on this device and is never sent to the barbershop or any server.
            </p>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
