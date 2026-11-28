"use client";

import { Loader2, Phone, WifiOff } from "lucide-react";
import { refreshShop } from "@/lib/store";
import { SHOP } from "@/lib/shop";

/** Spinner while the shop's data loads — or, if it couldn't load, a way out (retry or call). */
export function LoadingState({ error }: { error: string | null }) {
  if (!error) {
    return (
      <div className="grid place-items-center py-24 text-muted-foreground">
        <Loader2 className="size-6 animate-spin" aria-label="Loading" />
      </div>
    );
  }
  return (
    <div className="py-12 text-center" role="alert">
      <WifiOff className="mx-auto size-9 text-muted-foreground" />
      <p className="mt-4 font-display text-2xl font-semibold">{error}</p>
      <p className="mt-2 text-sm text-muted-foreground">Please try again, or call the shop to book.</p>
      <div className="mt-6 grid gap-3">
        <button
          type="button"
          onClick={() => void refreshShop()}
          className="h-12 rounded-full border border-charcoal/20 bg-card font-semibold hover:bg-muted"
        >
          Try again
        </button>
        <a
          href={SHOP.phoneHref}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground"
        >
          <Phone className="size-4" /> Call {SHOP.phoneDisplay}
        </a>
      </div>
    </div>
  );
}
