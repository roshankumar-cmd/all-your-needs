"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Calendar, ClipboardList, Paperclip } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import { UpdateNote } from "@/components/ui/update-note";
import { formatDayHeading, formatShortDate, getTodayISO } from "@/lib/utils";
import type { DailyUpdate } from "@/types/database";

const INITIAL_DAYS = 7;

export interface AttachedNoteRef {
  id: string;
  fileCount: number;
}

export function DailyOverviewFeed({
  updates,
  attachedNoteByKey,
  basePath,
  emptyBranchLabel,
}: {
  updates: DailyUpdate[];
  attachedNoteByKey: Record<string, AttachedNoteRef>;
  basePath: string;
  emptyBranchLabel: string;
}) {
  const [visibleDays, setVisibleDays] = useState(INITIAL_DAYS);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const scrollCleanupRef = useRef<(() => void) | null>(null);
  const today = getTodayISO();

  const groupedByDate = useMemo(() => {
    const map = new Map<string, DailyUpdate[]>();
    for (const item of updates) {
      const list = map.get(item.update_date) ?? [];
      list.push(item);
      map.set(item.update_date, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [updates]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      scrollCleanupRef.current?.();
    };
  }, []);

  const focusDailyUpdate = useCallback(
    (id: string) => {
      const groupIdx = groupedByDate.findIndex(([, list]) =>
        list.some((item) => item.id === id)
      );
      if (groupIdx === -1) return;
      if (groupIdx + 1 > visibleDays) {
        setVisibleDays(groupIdx + 1);
      }
      setHighlightedId(id);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId(null);
      }, 3500);
      scrollCleanupRef.current?.();
      scrollCleanupRef.current = scrollToFocusedElement(`daily-${id}`);
    },
    [groupedByDate, visibleDays]
  );

  if (groupedByDate.length === 0) {
    return (
      <div
        className="surface-card px-5 py-10 text-center text-sm"
        style={{ color: "var(--fg-muted)" }}
      >
        No class overview has been posted yet for {emptyBranchLabel}.
      </div>
    );
  }

  const visibleGroups = groupedByDate.slice(0, visibleDays);
  const remainingDays = groupedByDate.length - visibleGroups.length;

  return (
    <div className="space-y-8">
      <DeepLinkFocus param="item" onTarget={focusDailyUpdate} />
      {visibleGroups.map(([date, list]) => (
        <section key={date} className="min-w-0 space-y-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
            <h2 className="text-sm font-semibold tracking-tight">
              {formatDayHeading(date)}
            </h2>
            <span className="font-mono text-xs" style={{ color: "var(--fg-muted)" }}>
              {date === today ? formatShortDate(date) : date.slice(0, 4)}
            </span>
            {date === today && <Badge tone="accent">Today</Badge>}
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-3">
            {list.map((item) => {
              const attachedNote =
                attachedNoteByKey[`${item.subject_id}:${item.update_date}`] ?? null;
              const fileCount = attachedNote?.fileCount ?? 0;
              const hasHomework = Boolean(item.homework_text && item.homework_text.trim());
              const isHighlighted = highlightedId === item.id;

              return (
                <article
                  key={item.id}
                  id={`daily-${item.id}`}
                  className="surface-card min-w-0 overflow-hidden p-4 transition-shadow sm:p-5"
                  style={
                    isHighlighted
                      ? {
                          borderColor: "var(--accent)",
                          boxShadow:
                            "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                        }
                      : undefined
                  }
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="accent">{item.subject?.short_name ?? "Subject"}</Badge>
                    {item.unit_name?.trim() && (
                      <Badge tone="neutral" className="max-w-full truncate">
                        {item.unit_name.trim()}
                      </Badge>
                    )}
                  </div>

                  {item.class_overview && (
                    <p className="mt-2.5 break-words text-sm leading-relaxed">
                      {item.class_overview}
                    </p>
                  )}

                  {item.highlights && (
                    <p
                      className="mt-2.5 rounded-lg border px-3 py-1.5 text-xs"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        borderColor: "var(--accent-border)",
                        color: "var(--accent)",
                      }}
                    >
                      {item.highlights}
                    </p>
                  )}

                  <UpdateNote note={item.update_note} compact />

                  {(attachedNote || hasHomework) && (
                    <div
                      className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3"
                      style={{ borderColor: "var(--border)" }}
                    >
                      {attachedNote && (
                        <Link
                          href={`${basePath}/notes?note=${attachedNote.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)]"
                          style={{
                            borderColor: "var(--accent-border)",
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent)",
                          }}
                        >
                          <Paperclip className="h-3.5 w-3.5 shrink-0" />
                          <span>{fileCount > 1 ? `Notes (${fileCount})` : "View note"}</span>
                          <ArrowRight className="h-3 w-3 shrink-0" />
                        </Link>
                      )}
                      {hasHomework && (
                        <Link
                          href={`${basePath}/homework?hw=${item.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)]"
                          style={{
                            borderColor: "var(--accent-border)",
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent)",
                          }}
                        >
                          <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                          <span>View homework</span>
                          <ArrowRight className="h-3 w-3 shrink-0" />
                        </Link>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}

      {remainingDays > 0 && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setVisibleDays((prev) => prev + INITIAL_DAYS)}
            className="btn-secondary px-4 py-2 text-xs"
          >
            Show older days ({remainingDays} more {remainingDays === 1 ? "day" : "days"})
          </button>
        </div>
      )}
    </div>
  );
}
