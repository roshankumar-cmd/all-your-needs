"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Megaphone, Pin, Search, SlidersHorizontal, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import { ANNOUNCEMENT_PRIORITY_LABELS } from "@/lib/constants";
import { formatShortDate, getTodayISO } from "@/lib/utils";
import type { Announcement, AnnouncementPriority } from "@/types/database";

export function AnnouncementsView({
  announcements,
}: {
  announcements: Announcement[];
}) {
  const [priorityFilter, setPriorityFilter] = useState<"all" | AnnouncementPriority>("all");
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const today = getTodayISO();

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const focusAnnouncement = useCallback(
    (targetId: string) => {
      const target = announcements.find((item) => item.id === targetId);
      if (!target) return;

      setPriorityFilter("all");
      setQuery("");
      setFiltersOpen(false);
      setHighlightedId(target.id);

      cleanupRef.current?.();
      cleanupRef.current = scrollToFocusedElement(`announcement-${target.id}`);

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
        highlightTimerRef.current = null;
      }, 2600);
    },
    [announcements]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return announcements.filter((item) => {
      if (item.expires_on && item.expires_on < today) return false;
      if (priorityFilter !== "all" && item.priority !== priorityFilter) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.body.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [announcements, priorityFilter, query, today]);

  const hasActiveSearch = Boolean(query.trim());

  return (
    <div className="space-y-4 sm:space-y-5">
      <DeepLinkFocus param="item" onTarget={focusAnnouncement} />

      {/* Mobile compact row: priority tabs + Filter button */}
      <div className="flex items-center gap-2 sm:hidden">
        <div
          className="inline-flex min-w-0 flex-1 rounded-lg border p-1"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          {(
            [
              ["all", "All"],
              ["important", "Important"],
              ["urgent", "Urgent"],
            ] as const
          ).map(([key, label]) => {
            const active = priorityFilter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setPriorityFilter(key)}
                className="flex-1 truncate rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors"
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

        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="ann-filter-panel"
          onClick={() => setFiltersOpen((v) => !v)}
          className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
          style={{
            backgroundColor:
              filtersOpen || hasActiveSearch ? "var(--accent-soft)" : "var(--surface-muted)",
            borderColor:
              filtersOpen || hasActiveSearch ? "var(--accent-border)" : "var(--border)",
            color:
              filtersOpen || hasActiveSearch ? "var(--accent)" : "var(--fg-muted)",
          }}
        >
          {filtersOpen ? (
            <X className="h-3.5 w-3.5" />
          ) : (
            <SlidersHorizontal className="h-3.5 w-3.5" />
          )}
          <span>Filter</span>
          {hasActiveSearch && (
            <span
              className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              1
            </span>
          )}
        </button>
      </div>

      <search
        id="ann-filter-panel"
        className={`surface-card gap-3 p-3.5 sm:grid sm:grid-cols-2 sm:p-4 ${
          filtersOpen ? "grid" : "hidden"
        }`}
      >
        <div className="relative">
          <label htmlFor="ann-search" className="visually-hidden">
            Search announcements
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--fg-muted)" }}
          />
          <input
            id="ann-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search announcements..."
            className="field-input field-input-search"
          />
        </div>

        <div
          className="hidden min-h-[42px] rounded-lg border p-1 sm:inline-flex"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          {(
            [
              ["all", "All"],
              ["important", "Important"],
              ["urgent", "Urgent"],
            ] as const
          ).map(([key, label]) => {
            const active = priorityFilter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setPriorityFilter(key)}
                className="flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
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

        {hasActiveSearch && (
          <div className="flex justify-end sm:hidden">
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs font-medium underline-offset-2 hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Clear filter
            </button>
          </div>
        )}
      </search>

      {filtered.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No announcements posted right now.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Important notices, schedule changes, and college circulars will appear here.
          </p>
        </div>
      ) : (
        <div key={priorityFilter} className="page-enter grid gap-4">
          {filtered.map((item) => {
            const priorityTone =
              item.priority === "urgent"
                ? "danger"
                : item.priority === "important"
                  ? "warn"
                  : "accent";

            return (
              <article
                key={item.id}
                id={`announcement-${item.id}`}
                className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-5 transition-shadow duration-500 sm:p-6"
                style={
                  highlightedId === item.id
                    ? {
                        borderColor: "var(--accent)",
                        boxShadow:
                          "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                      }
                    : {
                        borderColor:
                          item.priority === "urgent"
                            ? "color-mix(in srgb, var(--status-danger) 40%, var(--border))"
                            : item.is_pinned
                              ? "var(--accent-border)"
                              : "var(--border)",
                      }
                }
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={priorityTone}>
                    <Megaphone className="h-3 w-3" />
                    {ANNOUNCEMENT_PRIORITY_LABELS[item.priority]}
                  </Badge>
                  {item.is_pinned && (
                    <Badge tone="neutral">
                      <Pin className="h-3 w-3" />
                      Pinned
                    </Badge>
                  )}
                  <Badge tone="neutral" className="font-mono">
                    {formatShortDate(item.announcement_date)}
                  </Badge>
                  {(!item.branch_ids || item.branch_ids.length === 0) &&
                    !item.branch_id &&
                    !item.semester_id && (
                      <Badge tone="neutral">All branches &amp; sems</Badge>
                    )}
                </div>

                <h2 className="mt-2.5 text-lg font-semibold tracking-tight">
                  {item.title}
                </h2>

                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">
                  {item.body}
                </p>

                <UpdateNote note={item.update_note} />

                <AttachmentList documents={item.documents} />

                {item.action_url && (
                  <div className="mt-4 border-t pt-3.5" style={{ borderColor: "var(--border)" }}>
                    <a
                      href={item.action_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary text-xs"
                    >
                      {item.action_label || "Open Link"}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
