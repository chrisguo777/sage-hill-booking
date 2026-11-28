import type { Metadata } from "next";
import { TITLE_SUFFIX } from "@/lib/shop";
import { SiteHeader } from "@/components/site-chrome";
import { ManageBookingFromHash } from "@/components/booking/manage-booking";

export const metadata: Metadata = { title: `Your Booking — Sage Hill Village Barber Shop${TITLE_SUFFIX}` };

// The booking code travels in the URL hash (/booking#<code>): it never reaches a server log.
export default function BookingPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-8 pb-16">
        <ManageBookingFromHash />
      </main>
    </>
  );
}
