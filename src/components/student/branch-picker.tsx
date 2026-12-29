"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BookOpen } from "lucide-react";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { buildStudentHref, cn } from "@/lib/utils";
import type { Branch, Semester } from "@/types/database";

const LAST_PICK_KEY = "ayn:last-selection";

export function BranchPicker({
  branches,
  semesters,
  sessionLabel,
}: {
  branches: Branch[];
  semesters: Semester[];
  sessionLabel: string;
}) {
  const defaultBranch = branches[0]?.code ?? "cse";
  const activeSemesters = semesters.filter((s) => s.is_active);
  const defaultSem =
    activeSemesters.find((s) => s.is_default)?.number ??
    activeSemesters[0]?.number ??
    semesters[0]?.number ??
    1;

  const [selectedBranch, setSelectedBranch] = useState(defaultBranch);
  const [selectedSem, setSelectedSem] = useState(defaultSem);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LAST_PICK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { branch: string; sem: number };
        if (parsed.branch && branches.some((b) => b.code === parsed.branch)) {
          setSelectedBranch(parsed.branch);
        }
        if (parsed.sem && semesters.some((s) => s.number === parsed.sem && s.is_active)) {
          setSelectedSem(parsed.sem);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [branches, semesters]);

  const rememberSelection = (branchCode: string, semNum: number) => {
    try {
      localStorage.setItem(
        LAST_PICK_KEY,
        JSON.stringify({ branch: branchCode, sem: semNum })
      );
    } catch {
      // Ignore
    }
    startNavigationProgress();
  };

  const activeBranchObj = branches.find((b) => b.code === selectedBranch);
  const selectedHref = buildStudentHref(selectedBranch, selectedSem);

  return (
    <div className="surface-card p-4 sm:p-8">
      <div className="flex items-center gap-2.5 border-b pb-3 sm:pb-4" style={{ borderColor: "var(--border)" }}>
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9"
          style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
        >
          <BookOpen className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
        </div>
        <div>
          <p className="text-sm font-semibold">Choose your batch</p>
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            UCET · Session <span className="font-mono">{sessionLabel}</span>
          </p>
        </div>
      </div>

      <fieldset className="mt-4 sm:mt-6">
        <legend className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
          1. Branch
        </legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:mt-3 sm:grid-cols-4 sm:gap-2.5">
          {branches.map((branch) => {
            const active = selectedBranch === branch.code;
            return (
              <button
                key={branch.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedBranch(branch.code)}
                className={cn(
                  "group relative flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm sm:px-4 sm:py-3",
                  active ? "shadow-xs" : "hover:bg-[var(--surface-muted)]"
                )}
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  backgroundColor: active ? "var(--accent-soft)" : "var(--surface)",
                }}
              >
                <span
                  className="flex w-full items-center justify-between font-mono text-sm font-semibold"
                  style={{ color: active ? "var(--accent)" : "var(--fg)" }}
                >
                  <span>{branch.short_label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                </span>
                <span className="mt-0.5 line-clamp-1 text-[11px] leading-snug sm:line-clamp-2 sm:text-xs" style={{ color: "var(--fg-muted)" }}>
                  {branch.name}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-4 sm:mt-6">
        <legend className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
          2. Semester
        </legend>
        <div className="mt-2 grid grid-cols-4 gap-1.5 sm:mt-3 sm:grid-cols-8 sm:gap-2">
          {semesters.map((sem) => {
            const active = selectedSem === sem.number;
            const disabled = !sem.is_active;
            return (
              <button
                key={sem.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                title={disabled ? `Semester ${sem.number} — Coming soon` : undefined}
                onClick={() => !disabled && setSelectedSem(sem.number)}
                className={cn(
                  "relative flex flex-col items-center justify-center rounded-lg border py-1.5 text-sm font-medium transition-all duration-200 sm:py-2.5",
                  disabled
                    ? "cursor-not-allowed"
                    : active
                      ? "shadow-xs hover:-translate-y-0.5"
                      : "hover:-translate-y-0.5 hover:bg-[var(--surface-muted)]"
                )}
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  backgroundColor: active ? "var(--accent-soft)" : "var(--surface)",
                  color: active ? "var(--accent)" : sem.is_active ? "var(--fg)" : "var(--fg-muted)",
                  opacity: disabled ? 0.55 : 1,
                }}
              >
                <span className="font-mono text-sm font-semibold">{sem.number}</span>
                <span className="text-[10px] leading-tight">
                  {sem.is_active ? "Active" : "Soon"}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-4 flex justify-end sm:mt-7">
        <Link
          href={selectedHref}
          onClick={() => rememberSelection(selectedBranch, selectedSem)}
          className="btn-primary w-full sm:w-auto"
        >
          Open {activeBranchObj?.short_label ?? selectedBranch.toUpperCase()} · Sem {selectedSem}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {branches.length > 0 && activeSemesters.length > 0 && (
        <nav
          aria-label="Direct batch links"
          className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-4 text-xs"
          style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
        >
          <span className="font-mono text-[10px] tracking-wider uppercase">
            Quick links:
          </span>
          {branches.flatMap((branch) =>
            activeSemesters.map((sem) => (
              <Link
                key={`${branch.id}-${sem.id}`}
                href={buildStudentHref(branch.code, sem.number)}
                onClick={() => rememberSelection(branch.code, sem.number)}
                className="font-medium underline-offset-4 transition-colors hover:text-[var(--accent)] hover:underline"
              >
                {branch.short_label} Sem {sem.number}
              </Link>
            ))
          )}
        </nav>
      )}
    </div>
  );
}

