import type { Metadata } from "next";
import { TITLE_SUFFIX } from "@/lib/shop";
import { SiteHeader } from "@/components/site-chrome";
import { MyBookings } from "@/components/booking/my-bookings";

export const metadata: Metadata = { title: `My Bookings — Sage Hill Village Barber Shop${TITLE_SUFFIX}` };

export default function MyBookingsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-8 pb-16">
        <MyBookings />
      </main>
    </>
  );
}
