"use client";

import { useEffect, useState } from "react";
import { formatISODateIST, getNextDayISO } from "@/lib/utils";

/**
 * Hydration-safe live IST clock for ISR student views.
 * Initializes from the server's `initialNowIso` so SSR and initial hydration
 * match identically, then syncs to the browser's live clock after mount and
 * ticks every 60 seconds so ISR-cached pages never freeze on stale dates.
 */
export function useIstClock(initialNowIso?: string) {
  const [nowMs, setNowMs] = useState<number>(() => {
    if (initialNowIso) {
      const parsed = Date.parse(initialNowIso);
      if (!Number.isNaN(parsed)) return parsed;
    }
    return Date.now();
  });

  useEffect(() => {
    const syncTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => {
      window.clearTimeout(syncTimer);
      window.clearInterval(interval);
    };
  }, []);

  const now = new Date(nowMs);
  const today = formatISODateIST(now);
  const tomorrow = getNextDayISO(today);

  return { now, today, tomorrow };
}
