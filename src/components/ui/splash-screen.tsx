"use client";

import { useEffect, useLayoutEffect, useState } from "react";

const SPLASH_SESSION_KEY = "ayn:splash-seen";
const HOLD_MS = 1000;
const EXIT_MS = 280;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

declare global {
  interface Window {
    __aynSplash?: number;
    __aynSplashAt?: number;
  }
}

/**
 * One-time per-session Ink Draw logo splash screen.
 * Shown before first paint via html[data-splash="1"] set by the inline <head> script
 * (zero flash of the homepage), then dissolved smoothly after ~700ms and unmounted.
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<"ssr" | "visible" | "exiting" | "done">("ssr");

  useIsomorphicLayoutEffect(() => {
    let shouldShow = false;
    let remainingHold = HOLD_MS;

    try {
      if (window.__aynSplash === 1) {
        shouldShow = true;
        window.sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
        if (typeof window.__aynSplashAt === "number") {
          const elapsed = Math.max(0, Date.now() - window.__aynSplashAt);
          remainingHold = Math.max(220, HOLD_MS - elapsed);
        }
      }
    } catch {
      shouldShow = false;
    }

    if (!shouldShow) {
      window.__aynSplash = 0;
      delete document.documentElement.dataset.splash;
      setPhase("done");
      return;
    }

    setPhase("visible");

    const exitTimer = window.setTimeout(() => {
      setPhase("exiting");
    }, remainingHold);

    const hideTimer = window.setTimeout(() => {
      window.__aynSplash = 0;
      delete document.documentElement.dataset.splash;
      setPhase("done");
    }, remainingHold + EXIT_MS);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (phase === "done") return null;

  const isActive = phase === "visible" || phase === "exiting";
  const isExiting = phase === "exiting";

  return (
    <div
      data-fixed-overlay="true"
      data-active={isActive ? "true" : undefined}
      aria-hidden="true"
      className={`splash-overlay fixed inset-0 z-[100] h-dvh w-screen flex-col items-center justify-center transition-opacity duration-[280ms] ease-out ${
        isExiting ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{ backgroundColor: "var(--bg)" }}
    >
      <div
        className={`flex flex-col items-center text-center transition-all duration-[280ms] ease-out ${
          isExiting ? "scale-[1.04] opacity-0" : "scale-100 opacity-100"
        }`}
      >
        <div className="splash-tile">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 64 64"
            width={76}
            height={76}
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id="ayn-splash-grad"
                x1="0"
                y1="0"
                x2="64"
                y2="64"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#254874" />
                <stop offset="100%" stopColor="#162C49" />
              </linearGradient>
              <clipPath id="ayn-splash-clip">
                <rect width="64" height="64" rx="15" />
              </clipPath>
            </defs>
            <g clipPath="url(#ayn-splash-clip)">
              <rect width="64" height="64" fill="url(#ayn-splash-grad)" />
              <rect
                x="3.5"
                y="3.5"
                width="57"
                height="57"
                rx="12"
                fill="none"
                stroke="#FCF9F4"
                strokeOpacity="0.14"
                strokeWidth="1"
              />
              <path
                className="splash-ribbon"
                d="M44.5 0 H52.5 V18 L48.5 14.4 L44.5 18 Z"
                fill="#D46B2E"
              />
              <path
                d="M32 22 V47.5"
                stroke="#FCF9F4"
                strokeOpacity="0.2"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <path
                className="splash-stroke-a"
                d="M18.2 44.6 L30.3 17.5 C30.9 16.1 33.1 16.1 33.7 17.5 L45.8 44.6"
                fill="none"
                stroke="#FCF9F4"
                strokeWidth="4.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                className="splash-stroke-bar"
                d="M22.2 37.2 Q32 32.8 41.8 37.2"
                fill="none"
                stroke="#FCF9F4"
                strokeWidth="3.6"
                strokeLinecap="round"
              />
              <path
                className="splash-stroke-wave"
                d="M16.5 49.6 Q24.5 46.6 32 49.6 Q39.5 46.6 47.5 49.6"
                fill="none"
                stroke="#D46B2E"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          </svg>
        </div>

        <div className="splash-text mt-3.5">
          <p
            className="font-serif text-lg font-semibold tracking-tight"
            style={{ color: "var(--fg)" }}
          >
            All Your Needs
          </p>
          <p
            className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.14em]"
            style={{ color: "var(--fg-muted)" }}
          >
            Academic Hub
          </p>
        </div>
      </div>
    </div>
  );
}
