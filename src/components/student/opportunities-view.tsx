"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Clock,
  ExternalLink,
  MapPin,
  Search,
  SlidersHorizontal,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import { OPPORTUNITY_TYPE_LABELS } from "@/lib/constants";
import { formatShortDate, getDueMeta } from "@/lib/utils";
import type { Opportunity, OpportunityType } from "@/types/database";

export function OpportunitiesView({
  opportunities,
}: {
  opportunities: Opportunity[];
  basePath?: string;
}) {
  const [typeFilter, setTypeFilter] = useState<"all" | OpportunityType>("all");
  const [statusFilter, setStatusFilter] = useState<"open" | "all">("open");
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const focusOpportunity = useCallback(
    (targetId: string) => {
      const target = opportunities.find((item) => item.id === targetId);
      if (!target) return;

      setTypeFilter("all");
      setStatusFilter("all");
      setQuery("");
      setFiltersOpen(false);
      setHighlightedId(target.id);

      cleanupRef.current?.();
      cleanupRef.current = scrollToFocusedElement(`opportunity-${target.id}`);

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
        highlightTimerRef.current = null;
      }, 2600);
    },
    [opportunities]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return opportunities.filter((item) => {
      if (typeFilter !== "all" && item.opportunity_type !== typeFilter) return false;
      if (statusFilter === "open" && item.registration_deadline) {
        if (getDueMeta(item.registration_deadline).tone === "closed") return false;
      }
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !(item.organizer ?? "").toLowerCase().includes(q) &&
        !(item.details ?? "").toLowerCase().includes(q) &&
        !(item.location ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [opportunities, typeFilter, statusFilter, query]);

  const activeFilterCount = (query.trim() ? 1 : 0) + (typeFilter !== "all" ? 1 : 0);

  const clearAllFilters = () => {
    setQuery("");
    setTypeFilter("all");
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <DeepLinkFocus param="item" onTarget={focusOpportunity} />

      {/* Mobile compact row: status switcher + Filter button */}
      <div className="flex items-center gap-2 sm:hidden">
        <div
          className="inline-flex min-w-0 flex-1 rounded-lg border p-1"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          {(
            [
              ["open", "Open / Upcoming"],
              ["all", "Show All"],
            ] as const
          ).map(([key, label]) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(key)}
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
          aria-controls="opp-filter-panel"
          onClick={() => setFiltersOpen((v) => !v)}
          className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
          style={{
            backgroundColor:
              filtersOpen || activeFilterCount > 0 ? "var(--accent-soft)" : "var(--surface-muted)",
            borderColor:
              filtersOpen || activeFilterCount > 0 ? "var(--accent-border)" : "var(--border)",
            color:
              filtersOpen || activeFilterCount > 0 ? "var(--accent)" : "var(--fg-muted)",
          }}
        >
          {filtersOpen ? (
            <X className="h-3.5 w-3.5" />
          ) : (
            <SlidersHorizontal className="h-3.5 w-3.5" />
          )}
          <span>Filter</span>
          {activeFilterCount > 0 && (
            <span
              className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold"
              style={{ backgroundColor: "var(--accent)", color: "#ffffff" }}
            >
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      <search
        id="opp-filter-panel"
        className={`surface-card gap-3 p-3.5 sm:grid sm:grid-cols-3 sm:p-4 ${
          filtersOpen ? "grid" : "hidden"
        }`}
      >
        <div className="relative">
          <label htmlFor="opp-search" className="visually-hidden">
            Search hackathons and opportunities
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--fg-muted)" }}
          />
          <input
            id="opp-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search hackathons, organizers..."
            className="field-input field-input-search"
          />
        </div>

        <div>
          <label htmlFor="opp-type" className="visually-hidden">
            Filter by opportunity type
          </label>
          <select
            id="opp-type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "all" | OpportunityType)}
            className="field-input"
          >
            <option value="all">All types</option>
            {Object.entries(OPPORTUNITY_TYPE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div
          className="hidden min-h-[42px] rounded-lg border p-1 sm:inline-flex"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          {(
            [
              ["open", "Open / Upcoming"],
              ["all", "Show All"],
            ] as const
          ).map(([key, label]) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(key)}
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

        {activeFilterCount > 0 && (
          <div className="flex justify-end sm:hidden">
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs font-medium underline-offset-2 hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Clear all filters
            </button>
          </div>
        )}
      </search>

      {filtered.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No opportunities match your filters.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Try switching to &ldquo;Show All&rdquo; or check back soon for upcoming hackathons and events.
          </p>
        </div>
      ) : (
        <div key={`${typeFilter}-${statusFilter}`} className="page-enter grid gap-5">
          {filtered.map((item) => {
            const deadlineMeta = item.registration_deadline
              ? getDueMeta(item.registration_deadline)
              : null;
            const deadlineTone = !deadlineMeta
              ? "neutral"
              : deadlineMeta.tone === "urgent"
                ? "danger"
                : deadlineMeta.tone === "soon"
                  ? "warn"
                  : deadlineMeta.tone === "closed"
                    ? "neutral"
                    : "accent";

            const eventRange =
              item.event_start_date && item.event_end_date && item.event_end_date !== item.event_start_date
                ? `${formatShortDate(item.event_start_date)} – ${formatShortDate(item.event_end_date)}`
                : item.event_start_date
                  ? formatShortDate(item.event_start_date)
                  : null;

            return (
              <article
                key={item.id}
                id={`opportunity-${item.id}`}
                className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-5 transition-shadow duration-500 sm:p-6"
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
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">
                        {OPPORTUNITY_TYPE_LABELS[item.opportunity_type]}
                      </Badge>
                      {item.mode && <Badge tone="neutral">{item.mode}</Badge>}
                      {deadlineMeta && (
                        <Badge tone={deadlineTone}>
                          <Clock className="h-3 w-3" />
                          {deadlineMeta.tone === "closed"
                            ? "Registration closed"
                            : `Register: ${deadlineMeta.label}`}
                        </Badge>
                      )}
                      {(!item.branch_ids || item.branch_ids.length === 0) &&
                        !item.branch_id &&
                        !item.semester_id && (
                          <Badge tone="neutral">All branches &amp; sems</Badge>
                        )}
                    </div>
                    <h2 className="mt-2.5 text-lg font-semibold tracking-tight">
                      {item.title}
                    </h2>
                    {item.organizer && (
                      <p className="mt-0.5 text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
                        by {item.organizer}
                      </p>
                    )}
                  </div>
                </div>

                {/* Metadata strip */}
                <div
                  className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs"
                  style={{ color: "var(--fg-muted)" }}
                >
                  {eventRange && (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                      <span className="font-mono font-medium" style={{ color: "var(--fg)" }}>
                        {eventRange}
                      </span>
                    </span>
                  )}
                  {item.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                      {item.location}
                    </span>
                  )}
                  {item.team_size && (
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                      {item.team_size}
                    </span>
                  )}
                  {item.prize_pool && (
                    <span className="inline-flex items-center gap-1.5">
                      <Trophy className="h-3.5 w-3.5" style={{ color: "var(--status-warn)" }} />
                      <span className="font-medium" style={{ color: "var(--fg)" }}>
                        {item.prize_pool}
                      </span>
                    </span>
                  )}
                </div>

                {item.details && (
                  <p
                    className="mt-4 whitespace-pre-wrap rounded-xl border p-4 text-sm leading-relaxed"
                    style={{
                      backgroundColor: "var(--surface-muted)",
                      borderColor: "var(--border)",
                    }}
                  >
                    {item.details}
                  </p>
                )}

                <UpdateNote note={item.update_note} />

                <AttachmentList documents={item.documents} />

                {(item.registration_url || (item.external_links && item.external_links.length > 0)) && (
                  <div
                    className="mt-4 flex flex-wrap items-center gap-2.5 border-t pt-4"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {item.registration_url && (
                      <a
                        href={item.registration_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary text-xs"
                      >
                        Register / Apply
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {item.external_links?.map((link, idx) => (
                      <a
                        key={`${link.url}-${idx}`}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary text-xs"
                      >
                        {link.label}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ))}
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
