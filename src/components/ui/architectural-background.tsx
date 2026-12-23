"use client";

import { useEffect, useRef } from "react";

/**
 * Architectural drafting background with fine engineering grid, warm vellum
 * wash, rotating hairline compass arcs, and subtle pointer parallax.
 * Pure CSS + lightweight SVG — zero WebGL bloat, zero purple/neon clichés.
 */
export function ArchitecturalBackground({
  showCompass = true,
  subtle = false,
}: {
  showCompass?: boolean;
  subtle?: boolean;
}) {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = layerRef.current;
    if (!el) return;
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia("(pointer: fine)").matches
    ) {
      return;
    }

    let rafId: number | null = null;
    let targetX = 0;
    let targetY = 0;

    const apply = () => {
      rafId = null;
      el.style.setProperty("--bg-px", `${targetX.toFixed(2)}px`);
      el.style.setProperty("--bg-py", `${targetY.toFixed(2)}px`);
    };

    const onMove = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      targetX = nx * -16;
      targetY = ny * -12;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(apply);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{ zIndex: 0 }}
    >
      {/* Warm vellum directional wash */}
      <div
        className="drafting-wash absolute inset-0"
        style={{ opacity: subtle ? 0.55 : 1 }}
      />

      {/* Parallax fine architectural grid */}
      <div
        ref={layerRef}
        className="drafting-grid absolute -inset-8 transition-transform duration-500 ease-out"
        style={{
          opacity: subtle ? 0.35 : 0.72,
          transform: "translate3d(var(--bg-px, 0px), var(--bg-py, 0px), 0)",
        }}
      />

      {/* Hairline drafting compass geometry in upper right */}
      {showCompass && (
        <svg
          className="compass-drift absolute -top-36 -right-36 h-[560px] w-[560px] sm:-top-44 sm:-right-28 sm:h-[680px] sm:w-[680px]"
          viewBox="0 0 600 600"
          fill="none"
          style={{
            opacity: subtle ? 0.14 : 0.24,
            color: "var(--border-strong)",
          }}
        >
          <circle cx="300" cy="300" r="260" stroke="currentColor" strokeWidth="1" />
          <circle
            cx="300"
            cy="300"
            r="210"
            stroke="currentColor"
            strokeWidth="0.75"
            strokeDasharray="4 8"
          />
          <circle cx="300" cy="300" r="145" stroke="currentColor" strokeWidth="0.75" />
          <line x1="300" y1="16" x2="300" y2="584" stroke="currentColor" strokeWidth="0.6" />
          <line x1="16" y1="300" x2="584" y2="300" stroke="currentColor" strokeWidth="0.6" />
          <circle cx="300" cy="40" r="3" fill="currentColor" />
          <circle cx="560" cy="300" r="3" fill="currentColor" />
          <circle cx="300" cy="560" r="3" fill="currentColor" />
          <circle cx="40" cy="300" r="3" fill="currentColor" />
          <path
            d="M 116 116 L 130 130 M 470 470 L 484 484 M 484 116 L 470 130 M 130 470 L 116 484"
            stroke="currentColor"
            strokeWidth="1"
          />
        </svg>
      )}
    </div>
  );
}
