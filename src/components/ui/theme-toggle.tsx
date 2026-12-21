"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type ResolvedScheme = "light" | "dark";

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
    sync();
    mq.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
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
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={resolved === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      title={resolved === "dark" ? "Switch to light theme" : "Switch to dark theme"}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
      style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
    >
      {resolved === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

