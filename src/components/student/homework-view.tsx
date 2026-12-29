"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { LocalCheck } from "@/components/ui/local-check";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import { DeepLinkFocus, scrollToFocusedElement } from "@/components/student/deep-link-focus";
import { useIstClock } from "@/lib/use-ist-clock";
import { formatDayHeading, formatShortDate } from "@/lib/utils";
import type { DailyUpdate, Subject } from "@/types/database";

type TabKey = "tomorrow" | "upcoming" | "past";

export function HomeworkView({
  updates,
  subjects,
  renderedAt,
}: {
  updates: DailyUpdate[];
  subjects: Subject[];
  basePath?: string;
  renderedAt?: string;
}) {
  const [tab, setTab] = useState<TabKey>("tomorrow");
  const [subjectId, setSubjectId] = useState("all");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const { today, tomorrow } = useIstClock(renderedAt);

  const withHomework = useMemo(
    () => updates.filter((u) => Boolean(u.homework_text && u.homework_text.trim())),
    [updates]
  );

  const cleanupRef = useRef<(() => void) | null>(null);

  const handleFocusTarget = useCallback(
    (targetId: string) => {
      const target = withHomework.find((u) => u.id === targetId);
      if (!target) return;

      cleanupRef.current?.();

      const due = target.homework_due_date ?? target.update_date;
      if (due === today || due === tomorrow || target.update_date === today) {
        setTab("tomorrow");
      } else if (due >= today) {
        setTab("upcoming");
      } else {
        setTab("past");
      }
      setSubjectId("all");
      setHighlightedId(target.id);

      const cancelScroll = scrollToFocusedElement(`hw-${target.id}`);
      const clearTimer = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
      }, 2600);

      cleanupRef.current = () => {
        cancelScroll();
        window.clearTimeout(clearTimer);
      };
    },
    [withHomework, today, tomorrow]
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const filtered = useMemo(() => {
    return withHomework.filter((u) => {
      if (subjectId !== "all" && u.subject_id !== subjectId) return false;
      const due = u.homework_due_date ?? u.update_date;
      if (tab === "tomorrow") return due === today || due === tomorrow || u.update_date === today;
      if (tab === "upcoming") return due >= today;
      return due < today;
    });
  }, [withHomework, subjectId, tab, today, tomorrow]);

  return (
    <div className="space-y-5">
      <DeepLinkFocus param="hw" onTarget={handleFocusTarget} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex max-w-full flex-wrap rounded-lg border p-1"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          {(
            [
              ["tomorrow", "Tomorrow / Today"],
              ["upcoming", "All Upcoming"],
              ["past", "Past Archive"],
            ] as const
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(key)}
                className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: active ? "var(--surface)" : "transparent",
                  color: active ? "var(--accent)" : "var(--fg-muted)",
                  boxShadow: active ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="sm:w-56">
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
                        ? `Due ${formatDayHeading(due, today)} (${formatShortDate(due)})`
                        : `Due ${formatDayHeading(due, today)}, ${due.slice(0, 4)}`}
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

