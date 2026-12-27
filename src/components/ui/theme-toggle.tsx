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
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const stored = readStoredScheme();
      const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
      if (meta) meta.content = stored ?? "light dark";
      setResolved(stored ?? (mq.matches ? "dark" : "light"));
    };
    sync();
    setMounted(true);
    mq.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    window.addEventListener(THEME_SYNC_EVENT, sync);
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener(THEME_SYNC_EVENT, sync);
    };
  }, []);

  const toggle = () => {
    const system = getSystemScheme();
    const target: ResolvedScheme = resolved === "dark" ? "light" : "dark";
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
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
    setResolved(target);
    window.dispatchEvent(new Event(THEME_SYNC_EVENT));
  };

  const isDark = resolved === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={toggle}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className="relative inline-flex h-9 w-[66px] shrink-0 cursor-pointer items-center rounded-full border p-[3px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      style={{
        backgroundColor: "var(--surface-muted)",
        borderColor: "var(--border-strong)",
      }}
    >
      {/* Sliding circular active thumb */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-[3px] top-[3px] h-7 w-7 rounded-full motion-reduce:transition-none ${
          mounted ? "transition-transform duration-200 ease-out" : ""
        } ${isDark ? "translate-x-[30px]" : "translate-x-0"}`}
        style={{
          backgroundColor: isDark ? "var(--border)" : "var(--surface)",
          boxShadow: isDark
            ? "0 1px 3px rgba(0, 0, 0, 0.45), inset 0 0 0 1px var(--border-strong)"
            : "0 1px 2px rgba(26, 24, 21, 0.14), inset 0 0 0 1px var(--border)",
        }}
      />

      {/* Sun (Light) & Moon (Dark) icons */}
      <span className="relative z-10 flex w-full items-center justify-between">
        <span
          className="flex h-7 w-7 items-center justify-center transition-colors duration-200"
          style={{
            color: !isDark ? "var(--fg)" : "var(--fg-muted)",
            opacity: !isDark ? 1 : 0.72,
          }}
        >
          <Sun className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
        <span
          className="flex h-7 w-7 items-center justify-center transition-colors duration-200"
          style={{
            color: isDark ? "var(--fg)" : "var(--fg-muted)",
            opacity: isDark ? 1 : 0.72,
          }}
        >
          <Moon className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
      </span>
    </button>
  );
}
