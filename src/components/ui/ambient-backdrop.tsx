"use client";

import { useEffect, useRef } from "react";

/**
 * Tactile archival-editorial interactive backdrop applied across the entire site.
 * - Engineering dot-matrix paper grid + ultra-subtle paper grain
 * - Whisper-soft drifting Oxford Navy & warm ochre atmospheric washes (no purple/neon)
 * - Fine drafting-sheet corner arcs that glide smoothly on scroll
 * - Desktop cursor reading-lamp spotlight; on mobile/touch, responds to tap/drag
 *   AND gently drifts on its own so the background feels alive on every screen.
 * Strictly GPU-composited (zero React re-renders) and respects
 * `prefers-reduced-motion: reduce`.
 */
export function AmbientBackdrop() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    let rafPointer: number | null = null;
    let idleTimer: number | null = null;
    let userTouching = false;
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

    const moveTo = (x: number, y: number) => {
      targetX = x;
      targetY = y;
      el.dataset.pointerActive = "true";
      if (rafPointer === null) {
        rafPointer = window.requestAnimationFrame(tickPointer);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      moveTo(e.clientX, e.clientY);
    };

    const onPointerLeave = () => {
      if (finePointer) delete el.dataset.pointerActive;
    };

    // Touch feedback for phones & tablets
    const onTouchStartOrMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      userTouching = true;
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      moveTo(t.clientX, t.clientY);
    };

    const onTouchEnd = () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        userTouching = false;
      }, 2400);
    };

    // Gentle autonomous figure-eight drift on touch devices when not dragging
    let rafAuto: number | null = null;
    const startTime = performance.now();
    const tickAuto = (now: number) => {
      if (!userTouching) {
        const t = (now - startTime) * 0.00045;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const ax = w * (0.5 + 0.34 * Math.sin(t));
        const ay = h * (0.34 + 0.24 * Math.sin(t * 2));
        curX += (ax - curX) * 0.08;
        curY += (ay - curY) * 0.08;
        setSpot(curX, curY);
        el.dataset.pointerActive = "true";
      }
      rafAuto = window.requestAnimationFrame(tickAuto);
    };

    // Scroll-linked drafting arc parallax (works smoothly on mobile & desktop)
    let rafScroll: number | null = null;
    const onScroll = () => {
      if (rafScroll !== null) return;
      rafScroll = window.requestAnimationFrame(() => {
        const y = Math.min(window.scrollY, 2600);
        const factor = finePointer ? -0.055 : -0.11;
        el.style.setProperty("--sy", `${(y * factor).toFixed(1)}px`);
        rafScroll = null;
      });
    };

    if (finePointer) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("pointerleave", onPointerLeave, { passive: true });
    } else {
      el.dataset.touchMode = "true";
      el.dataset.pointerActive = "true";
      window.addEventListener("touchstart", onTouchStartOrMove, { passive: true });
      window.addEventListener("touchmove", onTouchStartOrMove, { passive: true });
      window.addEventListener("touchend", onTouchEnd, { passive: true });
      rafAuto = window.requestAnimationFrame(tickAuto);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    return () => {
      if (rafPointer !== null) window.cancelAnimationFrame(rafPointer);
      if (rafAuto !== null) window.cancelAnimationFrame(rafAuto);
      if (rafScroll !== null) window.cancelAnimationFrame(rafScroll);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("touchstart", onTouchStartOrMove);
      window.removeEventListener("touchmove", onTouchStartOrMove);
      window.removeEventListener("touchend", onTouchEnd);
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

      {/* Interactive cursor/touch-revealed crisp grid + warm reading-lamp glow */}
      <div className="ambient-spotlight-grid" />
      <div className="ambient-spotlight-glow" />

      {/* Subtle architectural drafting arcs (parallax on scroll) */}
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

      {/* Whisper-soft archival paper grain */}
      <div className="ambient-grain" />
    </div>
  );
}
