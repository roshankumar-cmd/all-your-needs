"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, CheckCircle2, ClipboardList, FileText } from "lucide-react";

/**
 * Tactile 3D stacked archival folio — pure hardware-accelerated CSS 3D
 * transforms with pointer tilt and hover/tap fan-out along the Z-axis.
 * Instant load, zero WebGL overhead, warm archival press aesthetic.
 */
export function ArchivalFolio3D() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [fanned, setFanned] = useState(false);
  const [tilt, setTilt] = useState({ rx: -8, ry: -12 });
  const [sheen, setSheen] = useState({ x: 35, y: 28 });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setReducedMotion(
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || e.pointerType !== "mouse") return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 24;
    const rx = (0.5 - py) * 18;
    setTilt({ rx, ry });
    setSheen({ x: px * 100, y: py * 100 });
  };

  const handlePointerLeave = () => {
    setFanned(false);
    setTilt({ rx: -8, ry: -12 });
    setSheen({ x: 35, y: 28 });
  };

  const gap = fanned ? 46 : 22;
  const shiftX = fanned ? 18 : 10;
  const shiftY = fanned ? -16 : -8;

  return (
    <div
      ref={stageRef}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setFanned(true);
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={() => setFanned((f) => !f)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setFanned((f) => !f);
        }
      }}
      aria-label="Interactive 3D academic folio preview. Hover or click to fan out layers."
      className="folio-float relative mx-auto flex h-[300px] w-full max-w-[340px] cursor-pointer items-center justify-center select-none sm:h-[340px] sm:max-w-[370px]"
      style={{ perspective: "1200px" }}
    >
      {/* Ground contact shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-8 bottom-3 left-8 h-8 rounded-full blur-xl transition-all duration-500"
        style={{
          backgroundColor: "rgba(26, 24, 21, 0.22)",
          transform: fanned ? "scale(1.06)" : "scale(0.96)",
        }}
      />

      {/* 3D preserved stack */}
      <div
        className="relative h-[230px] w-[260px] sm:h-[246px] sm:w-[286px]"
        style={{
          transformStyle: "preserve-3d",
          transform: reducedMotion
            ? "none"
            : `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
          transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* Layer 4 (Back) — Exams */}
        <div
          className="absolute inset-0 rounded-xl border p-4 shadow-lg"
          style={{
            backgroundColor: "var(--surface-muted)",
            borderColor: "var(--border-strong)",
            transform: `translate3d(${shiftX * -1.4}px, ${shiftY * -1.1}px, ${-gap * 2}px) rotateZ(-3deg)`,
            transition: "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider uppercase"
              style={{ color: "var(--fg-muted)" }}
            >
              <CalendarDays className="h-3 w-3" />
              Exams
            </span>
            <span
              className="rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold"
              style={{
                backgroundColor: "var(--status-warn-bg)",
                color: "var(--status-warn)",
              }}
            >
              Mid-Sem
            </span>
          </div>
          <div className="mt-4 space-y-2 opacity-60">
            <div className="h-2 w-3/4 rounded" style={{ backgroundColor: "var(--border-strong)" }} />
            <div className="h-2 w-1/2 rounded" style={{ backgroundColor: "var(--border-strong)" }} />
          </div>
        </div>

        {/* Layer 3 — Syllabus */}
        <div
          className="absolute inset-0 rounded-xl border p-4 shadow-lg"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-strong)",
            transform: `translate3d(${shiftX * 1.15}px, ${shiftY * 0.4}px, ${-gap}px) rotateZ(2.5deg)`,
            transition: "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider uppercase"
              style={{ color: "var(--status-success)" }}
            >
              <BookOpen className="h-3 w-3" />
              Syllabus
            </span>
            <span
              className="font-mono text-[10px] font-semibold"
              style={{ color: "var(--status-success)" }}
            >
              Unit 2 · 68%
            </span>
          </div>
          <div className="mt-4 space-y-3">
            <div className="space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--surface-muted)" }}>
                <div className="h-full w-4/5 rounded-full" style={{ backgroundColor: "var(--status-success)" }} />
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--surface-muted)" }}>
                <div className="h-full w-3/5 rounded-full" style={{ backgroundColor: "var(--status-warn)" }} />
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--fg-muted)" }}>
              <CheckCircle2 className="h-3.5 w-3.5" style={{ color: "var(--status-success)" }} />
              <span>Eigenvalues &amp; Rank</span>
            </div>
          </div>
        </div>

        {/* Layer 2 — Assignments */}
        <div
          className="absolute inset-0 rounded-xl border p-4 shadow-xl"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-strong)",
            transform: `translate3d(${shiftX * -0.55}px, ${shiftY * 0.9}px, ${0}px) rotateZ(-1.2deg)`,
            transition: "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider uppercase"
              style={{ color: "var(--status-warn)" }}
            >
              <ClipboardList className="h-3 w-3" />
              Assignment
            </span>
            <span
              className="rounded px-1.5 py-0.5 font-mono text-[9px] font-medium"
              style={{
                backgroundColor: "var(--status-warn-bg)",
                color: "var(--status-warn)",
              }}
            >
              Instructions
            </span>
          </div>
          <p className="mt-3 font-serif text-sm font-semibold">Lab Record &amp; Guide</p>
          <div className="mt-2.5 space-y-1.5">
            <div className="h-1.5 w-full rounded" style={{ backgroundColor: "var(--surface-muted)" }} />
            <div className="h-1.5 w-5/6 rounded" style={{ backgroundColor: "var(--surface-muted)" }} />
          </div>
        </div>

        {/* Layer 1 (Front) — Today's Archival Folio Cover */}
        <div
          className="absolute inset-0 overflow-hidden rounded-xl border p-5 shadow-2xl"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--accent-border)",
            transform: `translate3d(0px, 0px, ${gap * 1.15}px)`,
            transition: "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          {/* Warm directional paper sheen following pointer */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(240px circle at ${sheen.x}% ${sheen.y}%, color-mix(in srgb, #fffaf0 28%, transparent), transparent 60%)`,
            }}
          />

          {/* Top index margin rule */}
          <div
            className="flex items-center justify-between border-b pb-2.5"
            style={{ borderColor: "var(--border)" }}
          >
            <span
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider uppercase"
              style={{ color: "var(--accent)" }}
            >
              <FileText className="h-3.5 w-3.5" />
              Today&apos;s Folio
            </span>
            <span
              className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              Sem 1–8
            </span>
          </div>

          <div className="mt-4 space-y-2.5">
            <h3 className="font-serif text-lg leading-snug font-semibold">
              Daily Notes, Syllabus &amp; Exams
            </h3>
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--fg-muted)" }}>
              CSE · IT · ECE · MECH — cleanly organized by branch, subject, and unit.
            </p>
          </div>

          {/* Ruled ledger preview lines */}
          <div
            className="mt-5 grid grid-cols-3 gap-2 border-t pt-3 font-mono text-[10px]"
            style={{ borderColor: "var(--border)" }}
          >
            <div>
              <p style={{ color: "var(--fg-muted)" }}>Notes</p>
              <p className="font-semibold" style={{ color: "var(--accent)" }}>
                PDF + Img
              </p>
            </div>
            <div>
              <p style={{ color: "var(--fg-muted)" }}>Syllabus</p>
              <p className="font-semibold" style={{ color: "var(--status-success)" }}>
                Live
              </p>
            </div>
            <div>
              <p style={{ color: "var(--fg-muted)" }}>Updates</p>
              <p className="font-semibold" style={{ color: "var(--status-warn)" }}>
                Daily
              </p>
            </div>
          </div>

          {/* Subtle bottom Oxford Navy spine stripe */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-1"
            style={{ backgroundColor: "var(--accent)" }}
          />
        </div>
      </div>

      {/* Tiny quiet hint */}
      <span
        className="pointer-events-none absolute -bottom-1 font-mono text-[10px] tracking-wider uppercase"
        style={{ color: "var(--fg-muted)", opacity: 0.72 }}
      >
        {fanned ? "Click to close" : "Hover or tap folio"}
      </span>
    </div>
  );
}
