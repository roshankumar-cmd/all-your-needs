"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

/** Trigger the top loading bar immediately before a programmatic router.push(). */
export function startNavigationProgress() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("ayn:nav-start"));
  }
}

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? "";

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showSlowPill, setShowSlowPill] = useState(false);

  const trickleRef = useRef<number | null>(null);
  const slowTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const currentUrlRef = useRef("");

  const clearTimers = () => {
    if (trickleRef.current !== null) {
      window.clearInterval(trickleRef.current);
      trickleRef.current = null;
    }
    if (slowTimerRef.current !== null) {
      window.clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const finish = () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    clearTimers();
    setShowSlowPill(false);
    setProgress(100);
    hideTimerRef.current = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 220);
  };

  const begin = () => {
    clearTimers();
    activeRef.current = true;
    setVisible(true);
    setShowSlowPill(false);
    setProgress((p) => (p > 12 && p < 90 ? p : 14));

    trickleRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 88) return prev;
        const step = prev < 45 ? 10 : prev < 70 ? 4 : 1.5;
        return Math.min(88, prev + step);
      });
    }, 320);

    // On slow networks, surface a subtle "Loading..." pill after 650 ms
    slowTimerRef.current = window.setTimeout(() => {
      if (activeRef.current) setShowSlowPill(true);
    }, 650);

    // Safety auto-hide if navigation was cancelled or silently aborted
    hideTimerRef.current = window.setTimeout(() => {
      finish();
    }, 20000);
  };

  // Finish whenever the route actually changes
  useEffect(() => {
    currentUrlRef.current = `${pathname}${searchKey ? `?${searchKey}` : ""}`;
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchKey]);

  useEffect(() => {
    const onNavStart = () => begin();

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref) return;
      if (
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") ||
        rawHref.startsWith("javascript:")
      ) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        const destKey = `${dest.pathname}${dest.search}`;
        if (destKey === currentUrlRef.current) return;
        begin();
      } catch {
        // Ignore malformed URLs
      }
    };

    const onPopState = () => begin();

    window.addEventListener("ayn:nav-start", onNavStart);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);

    return () => {
      clearTimers();
      window.removeEventListener("ayn:nav-start", onNavStart);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible && !showSlowPill) return null;

  return (
    <>
      {/* Crisp top navigation progress bar */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"
        style={{ backgroundColor: "color-mix(in srgb, var(--accent) 16%, transparent)" }}
      >
        <div
          className="h-full"
          style={{
            width: `${progress}%`,
            backgroundColor: "var(--accent)",
            transition:
              progress === 100
                ? "width 180ms ease-out, opacity 220ms ease-out"
                : "width 280ms cubic-bezier(0.22, 1, 0.36, 1)",
            opacity: progress === 100 ? 0.4 : 1,
            boxShadow: "0 0 8px color-mix(in srgb, var(--accent) 45%, transparent)",
          }}
        />
      </div>

      {/* Clear feedback pill when a page takes >650ms on slow internet */}
      {showSlowPill && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-4 z-[100] inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium shadow-md"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-strong)",
            color: "var(--fg)",
          }}
        >
          <Loader2
            className="h-3.5 w-3.5 animate-spin"
            style={{ color: "var(--accent)" }}
          />
          <span>Loading page…</span>
        </div>
      )}
    </>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}
