"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DeepLinkFocus, scrollToFocusedElement } from "@/components/student/deep-link-focus";
import {
  CalendarDays,
  Clock,
  ExternalLink,
  MapPin,
  Search,
  Trophy,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import { OPPORTUNITY_TYPE_LABELS } from "@/lib/constants";
import { useIstClock } from "@/lib/use-ist-clock";
import { formatShortDate, getDueMeta } from "@/lib/utils";
import { isSafeHttpUrl } from "@/lib/validators/content";
import type { Opportunity, OpportunityType } from "@/types/database";

export function OpportunitiesView({
  opportunities,
  renderedAt,
}: {
  opportunities: Opportunity[];
  basePath?: string;
  renderedAt?: string;
}) {
  const [typeFilter, setTypeFilter] = useState<"all" | OpportunityType>("all");
  const [statusFilter, setStatusFilter] = useState<"open" | "all">("open");
  const [query, setQuery] = useState("");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const { now } = useIstClock(renderedAt);

  const handleFocusTarget = useCallback(
    (targetId: string) => {
      const target = opportunities.find((o) => o.id === targetId);
      if (!target) return;

      cleanupRef.current?.();
      setTypeFilter("all");
      setQuery("");
      if (
        target.registration_deadline &&
        getDueMeta(target.registration_deadline, now).tone === "closed"
      ) {
        setStatusFilter("all");
      }
      setHighlightedId(target.id);

      const cancelScroll = scrollToFocusedElement(`opportunity-${target.id}`);
      const clearTimer = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
      }, 2600);

      cleanupRef.current = () => {
        cancelScroll();
        window.clearTimeout(clearTimer);
      };
    },
    [opportunities, now]
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return opportunities.filter((item) => {
      if (typeFilter !== "all" && item.opportunity_type !== typeFilter) return false;
      if (statusFilter === "open" && item.registration_deadline) {
        if (getDueMeta(item.registration_deadline, now).tone === "closed") return false;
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
  }, [opportunities, typeFilter, statusFilter, query, now]);

  return (
    <div className="space-y-5">
      <DeepLinkFocus param="item" onTarget={handleFocusTarget} />
      <search className="surface-card grid gap-3 p-4 sm:grid-cols-3">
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
          className="inline-flex min-h-[42px] rounded-lg border p-1"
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
              ? getDueMeta(item.registration_deadline, now)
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

                {((item.registration_url && isSafeHttpUrl(item.registration_url)) ||
                  (item.external_links?.some((l) => isSafeHttpUrl(l.url)) ?? false)) && (
                  <div
                    className="mt-4 flex flex-wrap items-center gap-2.5 border-t pt-4"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {item.registration_url && isSafeHttpUrl(item.registration_url) && (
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
                    {item.external_links
                      ?.filter((link) => isSafeHttpUrl(link.url))
                      .map((link, idx) => (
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
