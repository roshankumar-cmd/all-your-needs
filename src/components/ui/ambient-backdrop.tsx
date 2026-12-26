"use client";

import { useEffect, useRef } from "react";

/**
 * Tactile archival-editorial ambient backdrop applied across the site.
 * - Engineering dot-matrix paper grid + subtle atmospheric washes
 * - Desktop-only cursor reading-lamp spotlight and scroll-linked drafting arcs
 * - Static, zero-JS-frame rendering on touch/mobile devices to preserve 60fps
 *   scrolling, tap responsiveness (INP), and battery life.
 * Respects `prefers-reduced-motion: reduce`.
 */
export function AmbientBackdrop() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!finePointer) return;

    let rafPointer: number | null = null;
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.32;
    let curX = targetX;
    let curY = targetY;

    const setSpot = (x: number, y: number) => {
      el.style.setProperty("--mx", `${x.toFixed(1)}px`);
      el.style.setProperty("--my", `${y.toFixed(1)}px`);
    };

    const tickPointer = () => {
      curX += (targetX - curX) * 0.16;
      curY += (targetY - curY) * 0.16;
      setSpot(curX, curY);

      if (Math.abs(targetX - curX) > 0.5 || Math.abs(targetY - curY) > 0.5) {
        rafPointer = window.requestAnimationFrame(tickPointer);
      } else {
        rafPointer = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      el.dataset.pointerActive = "true";
      if (rafPointer === null) {
        rafPointer = window.requestAnimationFrame(tickPointer);
      }
    };

    const onPointerLeave = () => {
      delete el.dataset.pointerActive;
    };

    let rafScroll: number | null = null;
    const onScroll = () => {
      if (rafScroll !== null) return;
      rafScroll = window.requestAnimationFrame(() => {
        const y = Math.min(window.scrollY, 2600);
        el.style.setProperty("--sy", `${(y * -0.055).toFixed(1)}px`);
        rafScroll = null;
      });
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      if (rafPointer !== null) window.cancelAnimationFrame(rafPointer);
      if (rafScroll !== null) window.cancelAnimationFrame(rafScroll);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div ref={rootRef} className="ambient-backdrop" aria-hidden="true">
      {/* Slow breathing ink & ochre atmospheric washes */}
      <div className="ambient-wash ambient-wash-navy" />
      <div className="ambient-wash ambient-wash-ochre" />

      {/* Base archival engineering dot-matrix */}
      <div className="ambient-dot-grid" />

      {/* Desktop cursor-revealed crisp grid + warm reading-lamp glow */}
      <div className="ambient-spotlight-grid" />
      <div className="ambient-spotlight-glow" />

      {/* Subtle architectural drafting arcs */}
      <svg
        className="ambient-drafting-top"
        viewBox="0 0 640 640"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="580" cy="40" r="240" stroke="currentColor" strokeWidth="1.2" />
        <circle
          cx="580"
          cy="40"
          r="380"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeDasharray="4 8"
        />
        <line x1="120" y1="40" x2="640" y2="40" stroke="currentColor" strokeWidth="0.9" />
        <line x1="580" y1="0" x2="580" y2="520" stroke="currentColor" strokeWidth="0.9" />
      </svg>

      <svg
        className="ambient-drafting-bottom"
        viewBox="0 0 560 560"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle cx="40" cy="520" r="210" stroke="currentColor" strokeWidth="1.2" />
        <circle
          cx="40"
          cy="520"
          r="340"
          stroke="currentColor"
          strokeWidth="1.05"
          strokeDasharray="3 9"
        />
      </svg>

      {/* Whisper-soft archival paper grain (desktop only via CSS) */}
      <div className="ambient-grain" />
    </div>
  );
}
