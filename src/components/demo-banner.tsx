import { FlaskConical } from "lucide-react";
import { DEMO_MODE } from "@/lib/shop";

export function DemoBanner() {
  if (!DEMO_MODE) return null;
  return (
    <div className="bg-charcoal px-4 py-2 text-center text-xs font-medium tracking-wide text-[#f3e6c8]">
      <FlaskConical className="mr-1.5 inline size-3.5 -translate-y-px text-brass" aria-hidden />
      Independent Demo — Not Official Booking
    </div>
  );
}
