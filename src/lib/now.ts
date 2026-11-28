"use client";

import { useSyncExternalStore } from "react";

// "now", refreshed every 30s. Null on the server and during hydration so the
// first client render matches the server HTML.
const nowListeners = new Set<() => void>();
let nowTimer: ReturnType<typeof setInterval> | null = null;

function subscribeNow(cb: () => void) {
  nowListeners.add(cb);
  if (!nowTimer) nowTimer = setInterval(() => nowListeners.forEach((l) => l()), 30_000);
  return () => {
    nowListeners.delete(cb);
    if (nowListeners.size === 0 && nowTimer) {
      clearInterval(nowTimer);
      nowTimer = null;
    }
  };
}

const nowSnapshot = () => Math.floor(Date.now() / 30_000) * 30_000;

export function useNow(): Date | null {
  const t = useSyncExternalStore(subscribeNow, nowSnapshot, () => null);
  return t === null ? null : new Date(t);
}
