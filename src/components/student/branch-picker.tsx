"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpen } from "lucide-react";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { buildStudentHref, cn } from "@/lib/utils";
import type { Branch, HomepageUpdate, HomepageUpdateBadge, Semester } from "@/types/database";

function getUpdateBadgeStyle(badge: HomepageUpdateBadge): React.CSSProperties {
  if (badge === "PROMO") {
    return {
      backgroundColor: "var(--status-warn-bg)",
      color: "var(--status-warn)",
      border: "1px solid color-mix(in srgb, var(--status-warn) 28%, transparent)",
    };
  }
  if (badge === "SITE UPDATE") {
    return {
      backgroundColor: "var(--status-success-bg)",
      color: "var(--status-success)",
      border: "1px solid color-mix(in srgb, var(--status-success) 28%, transparent)",
    };
  }
  if (badge === "NOTICE") {
    return {
      backgroundColor: "var(--surface-muted)",
      color: "var(--fg-muted)",
      border: "1px solid var(--border)",
    };
  }
  return {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent)",
    border: "1px solid var(--accent-border)",
  };
}

function formatShortUpdateDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const LAST_PICK_KEY = "ayn:last-selection";

export function BranchPicker({
  branches,
  semesters,
  sessionLabel,
  updates = [],
}: {
  branches: Branch[];
  semesters: Semester[];
  sessionLabel: string;
  updates?: HomepageUpdate[];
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

      {updates.length > 0 && (
        <section
          aria-label="Latest updates"
          className="mt-5 space-y-2 border-t pt-4"
          style={{ borderColor: "var(--border)" }}
        >
          {updates.slice(0, 3).map((item) => {
            const ctaUrl = item.cta_url?.trim() || null;
            const ctaLabel = item.cta_label?.trim() || "Click here";
            const isExternal = ctaUrl ? /^https?:\/\//i.test(ctaUrl) : false;
            const dateLabel = item.is_pinned
              ? "Pinned"
              : formatShortUpdateDate(item.created_at);

            return (
              <div
                key={item.id}
                className="rounded-xl border px-3 py-2.5 transition-colors"
                style={{
                  backgroundColor: "var(--bg)",
                  borderColor: item.is_pinned ? "var(--accent-border)" : "var(--border)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider uppercase"
                      style={getUpdateBadgeStyle(item.badge)}
                    >
                      {item.badge}
                    </span>
                    {dateLabel && (
                      <span
                        className={cn(
                          "text-[10px]",
                          item.is_pinned && "font-mono font-medium"
                        )}
                        style={{
                          color: item.is_pinned ? "var(--accent)" : "var(--fg-muted)",
                        }}
                      >
                        · {dateLabel}
                      </span>
                    )}
                  </div>

                  {ctaUrl &&
                    (isExternal ? (
                      <a
                        href={ctaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                          borderColor: "var(--accent-border)",
                        }}
                      >
                        <span>{ctaLabel}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ) : (
                      <Link
                        href={ctaUrl}
                        onClick={() => startNavigationProgress()}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[7px] border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                          borderColor: "var(--accent-border)",
                        }}
                      >
                        <span>{ctaLabel}</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    ))}
                </div>

                <p
                  className="mt-1.5 text-xs leading-snug sm:text-[13px]"
                  style={{ color: "var(--fg)" }}
                >
                  {item.message}
                </p>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

