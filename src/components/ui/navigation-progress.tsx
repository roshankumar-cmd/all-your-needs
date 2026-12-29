"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw, Wifi, WifiOff, X } from "lucide-react";

/** Trigger the top loading bar immediately before a programmatic router.push(). */
export function startNavigationProgress() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("ayn:nav-start"));
  }
}

type NavPhase = "idle" | "loading" | "slow" | "stalled";
type NetworkState = "online" | "offline" | "reconnected";

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? "";

  const [barVisible, setBarVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showPill, setShowPill] = useState(false);
  const [navPhase, setNavPhase] = useState<NavPhase>("idle");
  const [networkState, setNetworkState] = useState<NetworkState>("online");

  const trickleRef = useRef<number | null>(null);
  const pillTimerRef = useRef<number | null>(null);
  const slowTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const hideBarTimerRef = useRef<number | null>(null);
  const popDelayRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const stalledRef = useRef(false);
  const currentUrlRef = useRef("");
  const pendingHrefRef = useRef<string | null>(null);

  const clearNavTimers = () => {
    if (popDelayRef.current !== null) {
      window.clearTimeout(popDelayRef.current);
      popDelayRef.current = null;
    }
    if (trickleRef.current !== null) {
      window.clearInterval(trickleRef.current);
      trickleRef.current = null;
    }
    if (pillTimerRef.current !== null) {
      window.clearTimeout(pillTimerRef.current);
      pillTimerRef.current = null;
    }
    if (slowTimerRef.current !== null) {
      window.clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    if (hideBarTimerRef.current !== null) {
      window.clearTimeout(hideBarTimerRef.current);
      hideBarTimerRef.current = null;
    }
  };

  const finish = () => {
    if (popDelayRef.current !== null) {
      window.clearTimeout(popDelayRef.current);
      popDelayRef.current = null;
    }
    if (!activeRef.current && !stalledRef.current) return;
    activeRef.current = false;
    stalledRef.current = false;
    pendingHrefRef.current = null;
    clearNavTimers();
    setShowPill(false);
    setNavPhase("idle");
    setProgress(100);
    hideBarTimerRef.current = window.setTimeout(() => {
      setBarVisible(false);
      setProgress(0);
    }, 220);
  };

  const begin = () => {
    clearNavTimers();
    activeRef.current = true;
    stalledRef.current = false;
    setBarVisible(true);
    setShowPill(false);
    setNavPhase("loading");
    setProgress((p) => (p > 12 && p < 90 ? p : 14));

    trickleRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 88) return prev;
        const step = prev < 45 ? 10 : prev < 70 ? 4 : 1.5;
        return Math.min(88, prev + step);
      });
    }, 320);

    // Show subtle "Loading page…" pill after 650 ms on slower networks
    pillTimerRef.current = window.setTimeout(() => {
      if (activeRef.current) setShowPill(true);
    }, 650);

    // Escalate copy after 6.5 s so users know the connection is slow
    slowTimerRef.current = window.setTimeout(() => {
      if (activeRef.current) {
        setShowPill(true);
        setNavPhase("slow");
      }
    }, 6500);

    // After 20 s, stop trickling and offer a Retry action instead of vanishing silently
    stallTimerRef.current = window.setTimeout(() => {
      if (!activeRef.current) return;
      if (trickleRef.current !== null) {
        window.clearInterval(trickleRef.current);
        trickleRef.current = null;
      }
      stalledRef.current = true;
      setBarVisible(false);
      setProgress(0);
      setShowPill(true);
      setNavPhase("stalled");
    }, 20000);
  };

  // Finish whenever the route actually changes
  useEffect(() => {
    currentUrlRef.current = `${pathname}${searchKey ? `?${searchKey}` : ""}`;
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchKey]);

  // Navigation event listeners
  useEffect(() => {
    const onNavStart = () => {
      pendingHrefRef.current = null;
      begin();
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (
        anchor.hasAttribute("download") ||
        anchor.hasAttribute("data-no-progress") ||
        Boolean(anchor.closest("[data-no-progress]"))
      ) {
        return;
      }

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
        const normalizedSearch = new URLSearchParams(dest.search).toString();
        const destKey = `${dest.pathname}${normalizedSearch ? `?${normalizedSearch}` : ""}`;
        if (destKey === currentUrlRef.current) return;
        pendingHrefRef.current = dest.href;
        begin();
      } catch {
        // Ignore malformed URLs
      }
    };

    const getWindowRouteKey = () => {
      const normalized = new URLSearchParams(window.location.search).toString();
      return `${window.location.pathname}${normalized ? `?${normalized}` : ""}`;
    };

    const onPopState = () => {
      const nextKey = getWindowRouteKey();
      // If Next.js already updated the route (or only hash/state changed), don't start a stuck loader
      if (nextKey === currentUrlRef.current) {
        finish();
        return;
      }
      // Wait briefly so cached Back/Forward navigations finish without triggering a false loader
      if (popDelayRef.current !== null) {
        window.clearTimeout(popDelayRef.current);
      }
      popDelayRef.current = window.setTimeout(() => {
        popDelayRef.current = null;
        const latestKey = getWindowRouteKey();
        if (latestKey !== currentUrlRef.current) {
          pendingHrefRef.current = window.location.href;
          begin();
        }
      }, 120);
    };

    const onPageShow = () => finish();
    const onPageHide = () => finish();
    const onHashChange = () => finish();

    window.addEventListener("ayn:nav-start", onNavStart);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("hashchange", onHashChange);

    return () => {
      clearNavTimers();
      window.removeEventListener("ayn:nav-start", onNavStart);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("hashchange", onHashChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Offline / Reconnected detection
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setNetworkState("offline");
    }

    const handleOffline = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      setNetworkState("offline");
    };

    const handleOnline = () => {
      setNetworkState((prev) => {
        if (prev !== "offline") return "online";
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
        }
        reconnectTimerRef.current = window.setTimeout(() => {
          setNetworkState("online");
          reconnectTimerRef.current = null;
        }, 2500);
        return "reconnected";
      });
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  const showNetworkPill = networkState === "offline" || networkState === "reconnected";
  const showAnyPill = showPill || showNetworkPill;

  if (!barVisible && !showAnyPill) return null;

  return (
    <>
      {/* Crisp top navigation progress bar */}
      {barVisible && (
        <div
          data-fixed-overlay="true"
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
      )}

      {/* Bottom-right status pill stack (loading / slow / retry + offline / back online) */}
      {showAnyPill && (
        <div
          data-fixed-overlay="true"
          className="pointer-events-none fixed right-4 z-[100] flex flex-col items-end gap-2"
          style={{ bottom: "max(1rem, env(safe-area-inset-bottom))" }}
        >
          {showNetworkPill && (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium shadow-md"
              style={
                networkState === "offline"
                  ? {
                      backgroundColor: "var(--status-warn-bg)",
                      borderColor:
                        "color-mix(in srgb, var(--status-warn) 38%, transparent)",
                      color: "var(--status-warn)",
                    }
                  : {
                      backgroundColor: "var(--status-success-bg)",
                      borderColor:
                        "color-mix(in srgb, var(--status-success) 38%, transparent)",
                      color: "var(--status-success)",
                    }
              }
            >
              {networkState === "offline" ? (
                <>
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  <span>You&apos;re offline — check your connection</span>
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5 shrink-0" />
                  <span>Back online</span>
                </>
              )}
            </div>
          )}

          {showPill && (
            <div
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium shadow-md ${
                navPhase === "stalled" ? "pointer-events-auto" : "pointer-events-none"
              }`}
              style={{
                backgroundColor: "var(--surface)",
                borderColor:
                  navPhase === "slow" || navPhase === "stalled"
                    ? "color-mix(in srgb, var(--status-warn) 42%, var(--border-strong))"
                    : "var(--border-strong)",
                color: "var(--fg)",
              }}
            >
              {navPhase === "stalled" ? (
                <>
                  <span style={{ color: "var(--status-warn)" }}>Taking too long</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (pendingHrefRef.current) {
                        window.location.assign(pendingHrefRef.current);
                      } else {
                        window.location.reload();
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors hover:bg-[var(--surface-muted)]"
                    style={{ color: "var(--accent)" }}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={finish}
                    aria-label="Dismiss loading notice"
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface-muted)]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </>
              ) : (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 shrink-0 animate-spin"
                    style={{
                      color:
                        navPhase === "slow" ? "var(--status-warn)" : "var(--accent)",
                    }}
                  />
                  <span>
                    {navPhase === "slow"
                      ? "Still loading — slow connection"
                      : "Loading page…"}
                  </span>
                </>
              )}
            </div>
          )}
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
