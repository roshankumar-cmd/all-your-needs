"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LocalCheck } from "@/components/ui/local-check";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import { formatDayHeading, formatShortDate, getTodayISO, getTomorrowISO } from "@/lib/utils";
import type { DailyUpdate, Subject } from "@/types/database";

type TabKey = "tomorrow" | "upcoming" | "past";

export function HomeworkView({
  updates,
  subjects,
}: {
  updates: DailyUpdate[];
  subjects: Subject[];
  basePath?: string;
}) {
  const [tab, setTab] = useState<TabKey>("tomorrow");
  const [subjectId, setSubjectId] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const today = getTodayISO();
  const tomorrow = getTomorrowISO();

  const withHomework = useMemo(
    () => updates.filter((u) => Boolean(u.homework_text && u.homework_text.trim())),
    [updates]
  );

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const focusHomework = useCallback(
    (targetId: string) => {
      const target = withHomework.find((u) => u.id === targetId);
      if (!target) return;

      const due = target.homework_due_date ?? target.update_date;
      if (due === today || due === tomorrow || target.update_date === today) {
        setTab("tomorrow");
      } else if (due >= today) {
        setTab("upcoming");
      } else {
        setTab("past");
      }
      setSubjectId("all");
      setFiltersOpen(false);
      setHighlightedId(target.id);

      cleanupRef.current?.();
      cleanupRef.current = scrollToFocusedElement(`hw-${target.id}`);

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
        highlightTimerRef.current = null;
      }, 2600);
    },
    [withHomework, today, tomorrow]
  );

  const filtered = useMemo(() => {
    return withHomework.filter((u) => {
      if (subjectId !== "all" && u.subject_id !== subjectId) return false;
      const due = u.homework_due_date ?? u.update_date;
      if (tab === "tomorrow") return due === today || due === tomorrow || u.update_date === today;
      if (tab === "upcoming") return due >= today;
      return due < today;
    });
  }, [withHomework, subjectId, tab, today, tomorrow]);

  const hasActiveFilter = subjectId !== "all";

  return (
    <div className="space-y-4 sm:space-y-5">
      <DeepLinkFocus param="hw" onTarget={focusHomework} />
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center gap-2 sm:contents">
          <div
            className="grid min-w-0 flex-1 grid-cols-3 rounded-lg border p-1 sm:inline-flex sm:flex-none"
            style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
          >
            {(
              [
                ["tomorrow", "Today / Tmrw", "Tomorrow / Today"],
                ["upcoming", "Upcoming", "All Upcoming"],
                ["past", "Archive", "Past Archive"],
              ] as const
            ).map(([key, mobileLabel, desktopLabel]) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(key)}
                  className="truncate rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs"
                  style={{
                    backgroundColor: active ? "var(--surface)" : "transparent",
                    color: active ? "var(--accent)" : "var(--fg-muted)",
                    boxShadow: active ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                  }}
                >
                  <span className="sm:hidden">{mobileLabel}</span>
                  <span className="hidden sm:inline">{desktopLabel}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="hw-filter-panel"
            onClick={() => setFiltersOpen((v) => !v)}
            className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors sm:hidden"
            style={{
              backgroundColor:
                filtersOpen || hasActiveFilter ? "var(--accent-soft)" : "var(--surface-muted)",
              borderColor:
                filtersOpen || hasActiveFilter ? "var(--accent-border)" : "var(--border)",
              color:
                filtersOpen || hasActiveFilter ? "var(--accent)" : "var(--fg-muted)",
            }}
          >
            {filtersOpen ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <SlidersHorizontal className="h-3.5 w-3.5" />
            )}
            <span>Filter</span>
            {hasActiveFilter && (
              <span
                className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold"
                style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
              >
                1
              </span>
            )}
          </button>
        </div>

        <div
          id="hw-filter-panel"
          className={`${filtersOpen ? "flex" : "hidden"} items-center gap-2 sm:block sm:w-56`}
        >
          <label htmlFor="hw-subject" className="visually-hidden">
            Filter homework by subject
          </label>
          <select
            id="hw-subject"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="field-input"
          >
            <option value="all">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.short_name}
              </option>
            ))}
          </select>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => setSubjectId("all")}
              className="btn-secondary shrink-0 px-2.5 text-xs sm:hidden"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No homework entries in this view.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Check &ldquo;All Upcoming&rdquo; or &ldquo;Past Archive&rdquo; to browse other dates.
          </p>
        </div>
      ) : (
        <div key={`${tab}-${subjectId}`} className="page-enter grid gap-4">
          {filtered.map((item) => {
            const due = item.homework_due_date ?? item.update_date;
            return (
              <article
                key={item.id}
                id={`hw-${item.id}`}
                className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-5 transition-shadow duration-500"
                style={
                  highlightedId === item.id
                    ? {
                        borderColor: "var(--accent)",
                        boxShadow:
                          "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                      }
                    : undefined
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="accent">{item.subject?.short_name ?? "Subject"}</Badge>
                    {item.unit_name?.trim() && (
                      <Badge tone="neutral" className="max-w-full truncate">
                        {item.unit_name.trim()}
                      </Badge>
                    )}
                    <Badge tone={due === tomorrow ? "warn" : due === today ? "danger" : "neutral"}>
                      {due === today || due === tomorrow
                        ? `Due ${formatDayHeading(due)} (${formatShortDate(due)})`
                        : `Due ${formatDayHeading(due)}, ${due.slice(0, 4)}`}
                    </Badge>
                  </div>
                </div>

                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">
                  {item.homework_text}
                </p>

                {item.class_overview && (
                  <p
                    className="mt-3 rounded-lg border px-3 py-2 text-xs"
                    style={{
                      backgroundColor: "var(--surface-muted)",
                      borderColor: "var(--border)",
                      color: "var(--fg-muted)",
                    }}
                  >
                    <strong style={{ color: "var(--fg)" }}>Class context:</strong>{" "}
                    {item.class_overview}
                  </p>
                )}

                <UpdateNote note={item.update_note} />

                <AttachmentList documents={item.documents} />

                <div className="mt-4 border-t pt-3" style={{ borderColor: "var(--border)" }}>
                  <LocalCheck
                    storageKey={`ayn:hw:${item.id}`}
                    label="Mark homework done on this device"
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

