"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CheckCircle2, ChevronDown, Circle, Clock, FlaskConical, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { UpdateNote } from "@/components/ui/update-note";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import { SYLLABUS_STATUS_LABELS } from "@/lib/constants";
import type { Subject, SyllabusStatus, SyllabusTopic } from "@/types/database";

export function SyllabusView({
  topics,
  subjects,
}: {
  topics: SyllabusTopic[];
  subjects: Subject[];
}) {
  const [statusTab, setStatusTab] = useState<"all" | SyllabusStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [openSubjectId, setOpenSubjectId] = useState<string | null>(null);
  const [manualUnitToggle, setManualUnitToggle] = useState<Record<string, boolean>>({});
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const mobileSearchRef = useRef<HTMLInputElement>(null);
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

  const focusTopic = useCallback(
    (targetId: string) => {
      const target = topics.find((t) => t.id === targetId);
      if (!target) return;

      const unitKey = `${target.subject_id}::${target.unit_number}::${target.unit_title}`;
      setStatusTab("all");
      setSearchQuery("");
      setOpenSubjectId(target.subject_id);
      setManualUnitToggle({ [unitKey]: true });
      setHighlightedId(target.id);

      cleanupRef.current?.();
      cleanupRef.current = scrollToFocusedElement(`topic-${target.id}`);

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
        highlightTimerRef.current = null;
      }, 2600);
    },
    [topics]
  );

  const statsBySubject = useMemo(() => {
    const map = new Map<
      string,
      { total: number; completed: number; ongoing: number; upcoming: number }
    >();
    for (const s of subjects) {
      map.set(s.id, { total: 0, completed: 0, ongoing: 0, upcoming: 0 });
    }
    for (const t of topics) {
      const entry = map.get(t.subject_id) ?? {
        total: 0,
        completed: 0,
        ongoing: 0,
        upcoming: 0,
      };
      entry.total += 1;
      entry[t.status] += 1;
      map.set(t.subject_id, entry);
    }
    return map;
  }, [topics, subjects]);

  const statsByUnit = useMemo(() => {
    const map = new Map<string, { total: number; completed: number }>();
    for (const t of topics) {
      const key = `${t.subject_id}::${t.unit_number}::${t.unit_title}`;
      const entry = map.get(key) ?? { total: 0, completed: 0 };
      entry.total += 1;
      if (t.status === "completed") entry.completed += 1;
      map.set(key, entry);
    }
    return map;
  }, [topics]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const autoExpandMatches = normalizedQuery.length > 0 || statusTab !== "all";

  const subjectCards = useMemo(() => {
    return subjects
      .map((subject) => {
        const list = topics
          .filter(
            (t) =>
              t.subject_id === subject.id &&
              (statusTab === "all" || t.status === statusTab) &&
              (!normalizedQuery ||
                `${t.topic_title} ${t.unit_title} ${subject.name} ${subject.short_name} ${t.notes ?? ""}`
                  .toLowerCase()
                  .includes(normalizedQuery))
          )
          .sort(
            (a, b) =>
              a.unit_number - b.unit_number || a.sort_order - b.sort_order
          );

        const units = new Map<
          string,
          { num: number; title: string; items: SyllabusTopic[] }
        >();
        for (const item of list) {
          const key = `${subject.id}::${item.unit_number}::${item.unit_title}`;
          const existing = units.get(key);
          if (existing) existing.items.push(item);
          else {
            units.set(key, {
              num: item.unit_number,
              title: item.unit_title,
              items: [item],
            });
          }
        }

        return {
          subject,
          stats: statsBySubject.get(subject.id) ?? {
            total: 0,
            completed: 0,
            ongoing: 0,
            upcoming: 0,
          },
          unitEntries: Array.from(units.entries()),
        };
      })
      .filter((entry) => !autoExpandMatches || entry.unitEntries.length > 0);
  }, [subjects, topics, statusTab, normalizedQuery, statsBySubject, autoExpandMatches]);

  const toggleSubject = (subjectId: string) => {
    setOpenSubjectId((prev) => (prev === subjectId ? null : subjectId));
  };

  const showMobileSearchInput = mobileSearchOpen || searchQuery.length > 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      <DeepLinkFocus param="item" onTarget={focusTopic} />

      {/* Filter tabs & search at top */}
      <div className="space-y-2.5 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:space-y-0">
        <div className="flex items-center gap-2">
          <div
            className="inline-flex min-w-0 flex-1 items-center rounded-lg border p-0.5 sm:flex-none sm:p-1"
            style={{
              backgroundColor: "var(--surface-muted)",
              borderColor: "var(--border)",
            }}
          >
            {(
              [
                ["all", "All", "All Topics"],
                ["ongoing", "Ongoing", "Ongoing"],
                ["completed", "Completed", "Completed"],
                ["upcoming", "Upcoming", "Upcoming"],
              ] as const
            ).map(([key, shortLabel, fullLabel]) => {
              const active = statusTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatusTab(key);
                    setManualUnitToggle({});
                  }}
                  className="flex-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors sm:flex-none sm:px-3 sm:py-1.5 sm:text-xs"
                  style={{
                    backgroundColor: active ? "var(--surface)" : "transparent",
                    color: active ? "var(--accent)" : "var(--fg-muted)",
                    boxShadow: active ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                  }}
                >
                  <span className="sm:hidden">{shortLabel}</span>
                  <span className="hidden sm:inline">{fullLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Mobile Search Icon Button */}
          <button
            type="button"
            aria-label={showMobileSearchInput ? "Close topic search" : "Search syllabus topics"}
            aria-expanded={showMobileSearchInput}
            onClick={() => {
              if (showMobileSearchInput) {
                setSearchQuery("");
                setMobileSearchOpen(false);
              } else {
                setMobileSearchOpen(true);
                requestAnimationFrame(() => mobileSearchRef.current?.focus());
              }
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)] sm:hidden"
            style={{
              backgroundColor: showMobileSearchInput
                ? "var(--accent-soft)"
                : "var(--surface-muted)",
              borderColor: showMobileSearchInput
                ? "var(--accent-border)"
                : "var(--border)",
              color: showMobileSearchInput ? "var(--accent)" : "var(--fg-muted)",
            }}
          >
            {showMobileSearchInput ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Expandable Search Box on Mobile */}
        {showMobileSearchInput && (
          <div className="relative sm:hidden">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--fg-muted)" }}
            />
            <input
              ref={mobileSearchRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topics…"
              aria-label="Search syllabus topics"
              className="field-input field-input-search"
            />
          </div>
        )}

        {/* Always-Visible Search Box on Tablet/Desktop */}
        <div className="relative hidden sm:block sm:w-60">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--fg-muted)" }}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search topics…"
            aria-label="Search syllabus topics"
            className="field-input field-input-search"
          />
        </div>
      </div>

      {/* Expandable Subject Tiles (Single-Open Accordion) */}
      {subjects.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No syllabus topics posted yet.</p>
        </div>
      ) : subjectCards.length === 0 ? (
        <div className="surface-card px-6 py-10 text-center">
          <p className="text-sm font-medium">No matching topics found.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Try another status filter or search term.
          </p>
        </div>
      ) : (
        <div key={statusTab} className="page-enter space-y-6">
          {(() => {
            const hasAnyOpenSubject = !autoExpandMatches && openSubjectId !== null;
            const hasAnySessionals = subjects.some((s) => s.category === "sessional");
            const theoryCards = subjectCards.filter(
              ({ subject }) => (subject.category ?? "theory") !== "sessional"
            );
            const sessionalCards = subjectCards.filter(
              ({ subject }) => subject.category === "sessional"
            );

            const renderTopicRow = (
              topic: SyllabusTopic,
              indexPrefix?: string
            ) => (
              <li
                key={topic.id}
                id={`topic-${topic.id}`}
                className="flex scroll-mt-24 items-start justify-between gap-3 rounded-lg border px-3 py-2 transition-shadow duration-500"
                style={
                  highlightedId === topic.id
                    ? {
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--surface)",
                        boxShadow:
                          "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                      }
                    : {
                        borderColor:
                          "color-mix(in srgb, var(--border) 80%, transparent)",
                        backgroundColor: "var(--surface)",
                      }
                }
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  {indexPrefix && (
                    <span
                      className="mt-0.5 shrink-0 font-mono text-[11px] font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      {indexPrefix}
                    </span>
                  )}
                  {topic.status === "completed" ? (
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--status-success)" }}
                    />
                  ) : topic.status === "ongoing" ? (
                    <Clock
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--status-warn)" }}
                    />
                  ) : (
                    <Circle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--fg-muted)" }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium leading-snug sm:text-sm">
                      {topic.topic_title}
                    </p>
                    {topic.notes && (
                      <p
                        className="mt-0.5 text-xs"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {topic.notes}
                      </p>
                    )}
                    <UpdateNote note={topic.update_note} compact />
                  </div>
                </div>
                <Badge
                  tone={
                    topic.status === "completed"
                      ? "success"
                      : topic.status === "ongoing"
                        ? "warn"
                        : "neutral"
                  }
                  className="shrink-0 px-2 py-0.5 text-[10.5px]"
                >
                  {SYLLABUS_STATUS_LABELS[topic.status]}
                </Badge>
              </li>
            );

            const renderSubjectCard = ({
              subject,
              stats,
              unitEntries,
            }: (typeof subjectCards)[number]) => {
              const isSessional = subject.category === "sessional";
              const hasUnits = stats.total > 0;
              const pct = hasUnits
                ? Math.round((stats.completed / stats.total) * 100)
                : 0;
              const isSubjectOpen =
                hasUnits &&
                (autoExpandMatches ? true : openSubjectId === subject.id);
              const isDimmed = hasAnyOpenSubject && !isSubjectOpen;
              const useFlatSessionalList = isSessional && unitEntries.length === 1;

              return (
                <section
                  key={subject.id}
                  className={`surface-card overflow-hidden transition-[opacity,border-color,box-shadow] duration-200 ${
                    isDimmed ? "opacity-70 hover:opacity-100" : "opacity-100"
                  }`}
                  style={{
                    borderColor: isSubjectOpen
                      ? "var(--accent)"
                      : "var(--border)",
                    boxShadow: isSubjectOpen
                      ? "0 12px 28px -14px rgba(0, 0, 0, 0.32), 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent)"
                      : undefined,
                  }}
                >
                  <button
                    type="button"
                    disabled={!hasUnits}
                    aria-expanded={isSubjectOpen}
                    onClick={() => toggleSubject(subject.id)}
                    className="relative w-full p-4 text-left transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-default disabled:hover:bg-transparent"
                    style={{
                      backgroundColor: isSubjectOpen
                        ? "var(--accent-soft)"
                        : undefined,
                    }}
                  >
                    {isSubjectOpen && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-[3px]"
                        style={{ backgroundColor: "var(--accent)" }}
                      />
                    )}

                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-semibold sm:text-base">
                            {subject.short_name}
                          </h2>
                          {isSessional && (
                            <span
                              className="rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium"
                              style={{
                                backgroundColor: "var(--accent-soft)",
                                borderColor: "var(--accent-border)",
                                color: "var(--accent)",
                              }}
                            >
                              Sessional
                            </span>
                          )}
                          {subject.code && (
                            <span
                              className="font-mono text-[11px]"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {subject.code}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className="font-mono text-xs font-semibold"
                          style={{
                            color: hasUnits ? "var(--accent)" : "var(--fg-muted)",
                          }}
                        >
                          {hasUnits ? `${pct}%` : "—"}
                        </span>
                        {hasUnits && (
                          <span
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full transition-all duration-200"
                            style={{
                              backgroundColor: isSubjectOpen
                                ? "var(--accent)"
                                : "var(--surface-muted)",
                              color: isSubjectOpen
                                ? "var(--accent-fg)"
                                : "var(--fg-muted)",
                            }}
                          >
                            <ChevronDown
                              className="h-3.5 w-3.5 transition-transform duration-200"
                              style={{
                                transform: isSubjectOpen
                                  ? "rotate(180deg)"
                                  : "rotate(0deg)",
                              }}
                            />
                          </span>
                        )}
                      </div>
                    </div>

                    <p
                      className="mt-1 font-mono text-[11px]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {hasUnits
                        ? `${stats.completed}/${stats.total} done · ${stats.ongoing} ongoing`
                        : isSessional
                          ? "Sessional topics coming soon"
                          : "Syllabus units coming soon"}
                    </p>

                    <progress
                      value={pct}
                      max={100}
                      className="mt-2.5 h-2 w-full overflow-hidden rounded-full"
                    />
                  </button>

                  {unitEntries.length > 0 && (
                    <div
                      aria-hidden={!isSubjectOpen}
                      className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${
                        isSubjectOpen ? "visible" : "invisible"
                      }`}
                      style={{
                        gridTemplateRows: isSubjectOpen ? "1fr" : "0fr",
                      }}
                    >
                      <div className="overflow-hidden">
                        <div
                          className="border-t p-2.5 pl-3.5 sm:p-3 sm:pl-4"
                          style={{
                            backgroundColor: "var(--bg)",
                            borderColor:
                              "color-mix(in srgb, var(--accent) 26%, var(--border))",
                          }}
                        >
                          <div
                            className="space-y-1.5 border-l-2 pl-2.5 sm:pl-3"
                            style={{
                              borderColor:
                                "color-mix(in srgb, var(--accent) 38%, var(--border))",
                            }}
                          >
                            {useFlatSessionalList ? (
                              <ul className="space-y-1.5">
                                {unitEntries[0][1].items.map((topic, idx) =>
                                  renderTopicRow(
                                    topic,
                                    String(idx + 1).padStart(2, "0")
                                  )
                                )}
                              </ul>
                            ) : (
                              unitEntries.map(([unitKey, unit]) => {
                                const doneCount = unit.items.filter(
                                  (t) => t.status === "completed"
                                ).length;
                                const ongoingCount = unit.items.filter(
                                  (t) => t.status === "ongoing"
                                ).length;
                                const fullUnitStats = statsByUnit.get(unitKey);
                                const isUnitCompleted = fullUnitStats
                                  ? fullUnitStats.total > 0 &&
                                    fullUnitStats.completed === fullUnitStats.total
                                  : unit.items.length > 0 &&
                                    doneCount === unit.items.length;
                                const isUnitOpen =
                                  isSubjectOpen &&
                                  (manualUnitToggle[unitKey] !== undefined
                                    ? manualUnitToggle[unitKey]
                                    : autoExpandMatches);
                                const unitStatusTone = isUnitCompleted
                                  ? "completed"
                                  : ongoingCount > 0
                                    ? "ongoing"
                                    : "upcoming";
                                const unitNumLabel = String(unit.num).padStart(2, "0");

                                return (
                                  <div
                                    key={unitKey}
                                    className="overflow-hidden rounded-lg border transition-colors"
                                    style={{
                                      borderColor: isUnitOpen
                                        ? "var(--accent-border)"
                                        : "color-mix(in srgb, var(--border) 75%, transparent)",
                                      backgroundColor: isUnitOpen
                                        ? "var(--surface)"
                                        : "color-mix(in srgb, var(--surface) 78%, transparent)",
                                    }}
                                  >
                                    <button
                                      type="button"
                                      tabIndex={isSubjectOpen ? 0 : -1}
                                      aria-expanded={isUnitOpen}
                                      onClick={() =>
                                        setManualUnitToggle((prev) => ({
                                          ...prev,
                                          [unitKey]: !isUnitOpen,
                                        }))
                                      }
                                      className="flex w-full items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)] sm:px-3.5"
                                    >
                                      <span className="flex min-w-0 flex-1 items-baseline gap-2">
                                        <span
                                          className="shrink-0 font-mono text-[11px] font-semibold"
                                          style={{ color: "var(--accent)" }}
                                        >
                                          {unitNumLabel}
                                        </span>
                                        <span className="text-[13px] font-medium leading-snug sm:text-sm">
                                          {unit.title}
                                        </span>
                                      </span>

                                      <span className="flex shrink-0 items-center gap-2">
                                        <span
                                          title={
                                            unitStatusTone === "completed"
                                              ? "Completed"
                                              : unitStatusTone === "ongoing"
                                                ? "Ongoing"
                                                : "Upcoming"
                                          }
                                          aria-label={
                                            unitStatusTone === "completed"
                                              ? "Unit completed"
                                              : unitStatusTone === "ongoing"
                                                ? "Unit ongoing"
                                                : "Unit upcoming"
                                          }
                                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                                          style={
                                            unitStatusTone === "completed"
                                              ? {
                                                  backgroundColor:
                                                    "var(--status-success)",
                                                }
                                              : unitStatusTone === "ongoing"
                                                ? {
                                                    backgroundColor:
                                                      "var(--status-warn)",
                                                    boxShadow:
                                                      "0 0 0 3px color-mix(in srgb, var(--status-warn) 22%, transparent)",
                                                  }
                                                : {
                                                    backgroundColor:
                                                      "var(--border-strong)",
                                                  }
                                          }
                                        />
                                        <span
                                          className="font-mono text-[11px]"
                                          style={{ color: "var(--fg-muted)" }}
                                        >
                                          {doneCount}/{unit.items.length}
                                        </span>
                                        <ChevronDown
                                          className="h-3.5 w-3.5 transition-transform duration-200"
                                          style={{
                                            color: isUnitOpen
                                              ? "var(--accent)"
                                              : "var(--fg-muted)",
                                            transform: isUnitOpen
                                              ? "rotate(180deg)"
                                              : "rotate(0deg)",
                                          }}
                                        />
                                      </span>
                                    </button>

                                    <div
                                      aria-hidden={!isUnitOpen}
                                      className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${
                                        isUnitOpen ? "visible" : "invisible"
                                      }`}
                                      style={{
                                        gridTemplateRows: isUnitOpen ? "1fr" : "0fr",
                                      }}
                                    >
                                      <div className="overflow-hidden">
                                        <ul
                                          className="space-y-1.5 border-t px-3 py-2.5 sm:px-3.5"
                                          style={{
                                            borderColor:
                                              "color-mix(in srgb, var(--border) 65%, transparent)",
                                          }}
                                        >
                                          {unit.items.map((topic) =>
                                            renderTopicRow(topic)
                                          )}
                                        </ul>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              );
            };

            return (
              <>
                {theoryCards.length > 0 && (
                  <div className="space-y-2.5 sm:space-y-3">
                    {hasAnySessionals && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <BookOpen
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                        <span
                          className="font-mono text-[11px] font-semibold uppercase tracking-wider"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Theory
                        </span>
                        <span
                          className="h-px flex-1"
                          style={{ backgroundColor: "var(--border)" }}
                        />
                        <span
                          className="rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium"
                          style={{
                            backgroundColor: "var(--surface-muted)",
                            borderColor: "var(--border)",
                            color: "var(--fg-muted)",
                          }}
                        >
                          {theoryCards.length}
                        </span>
                      </div>
                    )}
                    {theoryCards.map(renderSubjectCard)}
                  </div>
                )}

                {sessionalCards.length > 0 && (
                  <div className="space-y-2.5 sm:space-y-3">
                    <div className="flex items-center gap-2 pt-1">
                      <FlaskConical
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      <span
                        className="font-mono text-[11px] font-semibold uppercase tracking-wider"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        Sessionals
                      </span>
                      <span
                        className="h-px flex-1"
                        style={{ backgroundColor: "var(--border)" }}
                      />
                      <span
                        className="rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium"
                        style={{
                          backgroundColor: "var(--surface-muted)",
                          borderColor: "var(--border)",
                          color: "var(--fg-muted)",
                        }}
                      >
                        {sessionalCards.length}
                      </span>
                    </div>
                    {sessionalCards.map(renderSubjectCard)}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}
