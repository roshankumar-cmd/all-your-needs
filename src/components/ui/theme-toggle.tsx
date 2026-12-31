"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type ResolvedScheme = "light" | "dark";

const THEME_SYNC_EVENT = "ayn-theme-change";
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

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

function applyThemeWithoutTransition(root: HTMLElement, next: ResolvedScheme | null) {
  const current = root.dataset.theme ?? null;
  if (current === next) return;
  root.setAttribute("data-theme-switching", "");
  if (next) {
    root.dataset.theme = next;
  } else {
    delete root.dataset.theme;
  }
  void root.offsetHeight;
  requestAnimationFrame(() => {
    root.removeAttribute("data-theme-switching");
  });
}

export function ThemeToggle() {
  const [resolved, setResolved] = useState<ResolvedScheme>("light");

  useIsomorphicLayoutEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const stored = readStoredScheme();
      applyThemeWithoutTransition(document.documentElement, stored);
      setResolved(stored ?? (mq.matches ? "dark" : "light"));
    };
    sync();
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
    const root = document.documentElement;
    const nextStored: ResolvedScheme | null = target === system ? null : target;
    try {
      if (nextStored === null) {
        localStorage.removeItem("color-scheme");
      } else {
        localStorage.setItem("color-scheme", nextStored);
      }
      applyThemeWithoutTransition(root, nextStored);
    } catch {
      applyThemeWithoutTransition(root, target);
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
