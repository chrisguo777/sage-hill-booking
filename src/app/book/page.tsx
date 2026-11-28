import type { Metadata } from "next";
import { TITLE_SUFFIX } from "@/lib/shop";
import { BookingFlow } from "@/components/booking/booking-flow";
import { SiteHeader } from "@/components/site-chrome";

export const metadata: Metadata = { title: `Book an Appointment — Sage Hill Village Barber Shop${TITLE_SUFFIX}` };

export default function BookPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-6 pb-16">
        <BookingFlow />
      </main>
    </>
  );
}
