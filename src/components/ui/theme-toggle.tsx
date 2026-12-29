"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type ResolvedScheme = "light" | "dark";

const THEME_SYNC_EVENT = "ayn-theme-change";

function getSystemScheme(): ResolvedScheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStoredScheme(): ResolvedScheme | null {
  try {
    const val = localStorage.getItem("color-scheme");
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

export function ThemeToggle() {
  const [resolved, setResolved] = useState<ResolvedScheme>("light");

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const stored = readStoredScheme();
      const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
      if (meta) meta.content = stored ?? "light dark";
      setResolved(stored ?? (mq.matches ? "dark" : "light"));
    };
    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<ResolvedScheme | undefined>).detail;
      if (detail === "light" || detail === "dark") {
        setResolved(detail);
      } else {
        sync();
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme" || e.key === null) {
        sync();
      }
    };
    sync();
    mq.addEventListener("change", sync);
    window.addEventListener("storage", handleStorage);
    window.addEventListener(THEME_SYNC_EVENT, handleThemeEvent);
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(THEME_SYNC_EVENT, handleThemeEvent);
    };
  }, []);

  const toggle = () => {
    const system = getSystemScheme();
    const target: ResolvedScheme = resolved === "dark" ? "light" : "dark";
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    const root = document.documentElement;
    root.setAttribute("data-theme-switching", "");
    try {
      if (target === system) {
        localStorage.removeItem("color-scheme");
        if (meta) meta.content = "light dark";
      } else {
        localStorage.setItem("color-scheme", target);
        if (meta) meta.content = target;
      }
    } catch {
      if (meta) meta.content = target;
    }
    void root.offsetHeight;
    requestAnimationFrame(() => {
      root.removeAttribute("data-theme-switching");
    });
    setResolved(target);
    window.dispatchEvent(new CustomEvent<ResolvedScheme>(THEME_SYNC_EVENT, { detail: target }));
  };

  const isDark = resolved === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={toggle}
      aria-label="Dark theme"
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className="relative inline-flex h-9 w-[66px] shrink-0 cursor-pointer items-center rounded-full border p-[3px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      style={{
        backgroundColor: "var(--surface-muted)",
        borderColor: "var(--border-strong)",
      }}
    >
      {/* Sliding circular active thumb (CSS-driven so dark mode paints in place from frame 0) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[3px] top-[3px] h-7 w-7 rounded-full transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{
          transform: "translateX(var(--theme-thumb-x))",
          backgroundColor: "var(--theme-thumb-bg)",
          boxShadow: "var(--theme-thumb-shadow)",
        }}
      />

      {/* Sun (Light) & Moon (Dark) icons */}
      <span className="relative z-10 flex w-full items-center justify-between">
        <span
          className="flex h-7 w-7 items-center justify-center transition-colors duration-200"
          style={{
            color: "var(--theme-sun-color)",
            opacity: "var(--theme-sun-opacity)",
          }}
        >
          <Sun className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
        <span
          className="flex h-7 w-7 items-center justify-center transition-colors duration-200"
          style={{
            color: "var(--theme-moon-color)",
            opacity: "var(--theme-moon-opacity)",
          }}
        >
          <Moon className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
      </span>
    </button>
  );
}
