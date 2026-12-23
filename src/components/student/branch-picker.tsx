"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Loader2 } from "lucide-react";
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
  const router = useRouter();
  const defaultBranch = branches[0]?.code ?? "cse";
  const defaultSem =
    semesters.find((s) => s.is_default)?.number ?? semesters[0]?.number ?? 1;

  const [selectedBranch, setSelectedBranch] = useState(defaultBranch);
  const [selectedSem, setSelectedSem] = useState(defaultSem);
  const [remembered, setRemembered] = useState<{ branch: string; sem: number } | null>(null);
  const [isNavigating, startTransition] = useTransition();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LAST_PICK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { branch: string; sem: number };
        if (parsed.branch && parsed.sem) {
          setRemembered(parsed);
          setSelectedBranch(parsed.branch);
          setSelectedSem(parsed.sem);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleOpen = (branchCode = selectedBranch, semNum = selectedSem) => {
    try {
      localStorage.setItem(
        LAST_PICK_KEY,
        JSON.stringify({ branch: branchCode, sem: semNum })
      );
    } catch {
      // Ignore
    }
    startNavigationProgress();
    startTransition(() => {
      router.push(buildStudentHref(branchCode, semNum));
    });
  };

  const activeBranchObj = branches.find((b) => b.code === selectedBranch);

  return (
    <div className="surface-card p-6 sm:p-8">
      <div className="flex items-center justify-between gap-4 border-b pb-4" style={{ borderColor: "var(--border)" }}>
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-lg"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <BookOpen className="h-4.5 w-4.5" />
          </div>
          <div>
            <p className="text-sm font-semibold">Choose your batch</p>
            <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
              Session <span className="font-mono">{sessionLabel}</span>
            </p>
          </div>
        </div>
        {remembered && (
          <button
            type="button"
            disabled={isNavigating}
            onClick={() => handleOpen(remembered.branch, remembered.sem)}
            className="hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)] disabled:opacity-60 sm:inline-flex"
            style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
          >
            {isNavigating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : null}
            Resume {remembered.branch.toUpperCase()} · Sem {remembered.sem}
            {!isNavigating && <ArrowRight className="h-3 w-3" />}
          </button>
        )}
      </div>

      <fieldset className="mt-6">
        <legend className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
          1. Branch
        </legend>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {branches.map((branch) => {
            const active = selectedBranch === branch.code;
            return (
              <button
                key={branch.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedBranch(branch.code)}
                className={cn(
                  "group relative flex flex-col items-start rounded-xl border px-4 py-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm",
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
                <span className="mt-0.5 line-clamp-1 text-xs" style={{ color: "var(--fg-muted)" }}>
                  {branch.name}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
          2. Semester
        </legend>
        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
          {semesters.map((sem) => {
            const active = selectedSem === sem.number;
            return (
              <button
                key={sem.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedSem(sem.number)}
                className={cn(
                  "relative flex flex-col items-center justify-center rounded-lg border py-2.5 text-sm font-medium transition-all duration-200 hover:-translate-y-0.5",
                  active ? "shadow-xs" : "hover:bg-[var(--surface-muted)]"
                )}
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  backgroundColor: active ? "var(--accent-soft)" : "var(--surface)",
                  color: active ? "var(--accent)" : sem.is_active ? "var(--fg)" : "var(--fg-muted)",
                }}
              >
                <span className="font-mono text-sm font-semibold">{sem.number}</span>
                <span className="text-[10px]">
                  {sem.is_active ? "Active" : "Soon"}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-7 flex justify-end">
        <button
          type="button"
          disabled={isNavigating}
          onClick={() => handleOpen()}
          className="btn-primary w-full sm:w-auto"
        >
          {isNavigating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Opening…
            </>
          ) : (
            <>
              Open {activeBranchObj?.short_label ?? selectedBranch.toUpperCase()} · Sem {selectedSem}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

