"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Circle, Clock, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { UpdateNote } from "@/components/ui/update-note";
import { DeepLinkFocus, scrollToFocusedElement } from "@/components/student/deep-link-focus";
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
  const [subjectId, setSubjectId] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [manualToggle, setManualToggle] = useState<Record<string, boolean>>({});
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  const handleFocusTarget = useCallback(
    (targetId: string) => {
      const target = topics.find((t) => t.id === targetId);
      if (!target) return;

      cleanupRef.current?.();
      const unitKey = `${target.subject_id}::${target.unit_number}::${target.unit_title.trim().toLowerCase()}`;
      setStatusTab("all");
      setSubjectId("all");
      setSearchQuery("");
      setManualToggle((prev) => ({ ...prev, [unitKey]: true }));
      setHighlightedId(target.id);

      const cancelScroll = scrollToFocusedElement(`syllabus-${target.id}`);
      const clearTimer = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
      }, 2600);

      cleanupRef.current = () => {
        cancelScroll();
        window.clearTimeout(clearTimer);
      };
    },
    [topics]
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const handleSelectSubjectTile = (id: string) => {
    const next = subjectId === id ? "all" : id;
    setSubjectId(next);
    setManualToggle({});
    if (next !== "all") {
      requestAnimationFrame(() => {
        const prefersReduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        detailsRef.current?.scrollIntoView({
          behavior: prefersReduced ? "auto" : "smooth",
          block: "start",
        });
      });
    }
  };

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
    const map = new Map<string, { total: number; completed: number; ongoing: number }>();
    for (const t of topics) {
      const key = `${t.subject_id}::${t.unit_number}::${t.unit_title.trim().toLowerCase()}`;
      const entry = map.get(key) ?? { total: 0, completed: 0, ongoing: 0 };
      entry.total += 1;
      if (t.status === "completed") entry.completed += 1;
      if (t.status === "ongoing") entry.ongoing += 1;
      map.set(key, entry);
    }
    return map;
  }, [topics]);

  const filteredSubjects = useMemo(() => {
    if (subjectId === "all") return subjects;
    return subjects.filter((s) => s.id === subjectId);
  }, [subjects, subjectId]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const forceAllOpen = normalizedQuery.length > 0;

  const visibleSubjectGroups = useMemo(() => {
    return filteredSubjects
      .map((subject) => {
        const list = topics
          .filter(
            (t) =>
              t.subject_id === subject.id &&
              (statusTab === "all" || t.status === statusTab) &&
              (!normalizedQuery ||
                `${t.topic_title} ${t.unit_title} ${t.notes ?? ""}`
                  .toLowerCase()
                  .includes(normalizedQuery))
          )
          .sort(
            (a, b) =>
              a.unit_number - b.unit_number ||
              a.sort_order - b.sort_order
          );
        return { subject, list };
      })
      .filter((group) => group.list.length > 0);
  }, [filteredSubjects, topics, statusTab, normalizedQuery]);

  return (
    <div className="space-y-6">
      <DeepLinkFocus param="item" onTarget={handleFocusTarget} />
      {/* Progress overview strip */}
      {subjects.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((subject) => {
            const st = statsBySubject.get(subject.id) ?? {
              total: 0,
              completed: 0,
              ongoing: 0,
              upcoming: 0,
            };
            const hasUnits = st.total > 0;
            const pct = hasUnits ? Math.round((st.completed / st.total) * 100) : 0;
            const active = subjectId === subject.id;
            return (
              <button
                key={subject.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectSubjectTile(subject.id)}
                className="surface-card p-4 text-left transition-colors hover:bg-[var(--surface-muted)]"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  backgroundColor: active ? "var(--accent-soft)" : undefined,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{subject.short_name}</span>
                  <span
                    className="font-mono text-xs font-semibold"
                    style={{ color: hasUnits ? "var(--accent)" : "var(--fg-muted)" }}
                  >
                    {hasUnits ? `${pct}%` : "—"}
                  </span>
                </div>
                <p
                  className="mt-0.5 font-mono text-[11px]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  {hasUnits
                    ? `${st.completed}/${st.total} done · ${st.ongoing} ongoing`
                    : "Syllabus units coming soon"}
                </p>
                <progress
                  value={pct}
                  max={100}
                  className="mt-3 h-2 w-full overflow-hidden rounded-full"
                />
              </button>
            );
          })}
        </section>
      )}

      {/* Filter tabs, search & details scroll anchor */}
      <div ref={detailsRef} className="scroll-mt-32 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="inline-flex flex-wrap rounded-lg border p-1"
            style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
          >
            {(
              [
                ["all", "All Topics"],
                ["ongoing", "Ongoing"],
                ["completed", "Completed"],
                ["upcoming", "Upcoming"],
              ] as const
            ).map(([key, label]) => {
              const active = statusTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatusTab(key);
                    setManualToggle({});
                  }}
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

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-52">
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

            {subjectId !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setSubjectId("all");
                  setManualToggle({});
                }}
                className="btn-secondary shrink-0 px-2.5 py-2 text-xs"
              >
                <X className="h-3.5 w-3.5" />
                All
              </button>
            )}
          </div>
        </div>
      </div>

      {filteredSubjects.length === 0 || topics.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No syllabus topics posted yet.</p>
        </div>
      ) : visibleSubjectGroups.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No syllabus topics match your current filters.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Try clearing your search or switching back to All Topics.
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusTab("all");
              setSubjectId("all");
              setSearchQuery("");
              setManualToggle({});
            }}
            className="btn-secondary mt-3 text-xs"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div key={`${statusTab}-${subjectId}`} className="page-enter space-y-5">
          {visibleSubjectGroups.map(({ subject, list }) => {

            const subjStats = statsBySubject.get(subject.id) ?? {
              total: 0,
              completed: 0,
              ongoing: 0,
              upcoming: 0,
            };
            const subjPct =
              subjStats.total > 0
                ? Math.round((subjStats.completed / subjStats.total) * 100)
                : 0;

            const units = new Map<string, { num: number; title: string; items: SyllabusTopic[] }>();
            for (const item of list) {
              const key = `${subject.id}::${item.unit_number}::${item.unit_title.trim().toLowerCase()}`;
              const existing = units.get(key);
              if (existing) existing.items.push(item);
              else units.set(key, { num: item.unit_number, title: item.unit_title.trim(), items: [item] });
            }
            const unitEntries = Array.from(units.entries());

            return (
              <section key={subject.id} className="surface-card overflow-hidden">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5"
                  style={{
                    backgroundColor: "var(--surface-muted)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div>
                    <h2 className="text-base font-semibold">{subject.name}</h2>
                    {subject.code && (
                      <p
                        className="font-mono text-[11px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {subject.code}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className="font-mono text-[11px]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {subjStats.completed}/{subjStats.total} done
                    </span>
                    <Badge tone="accent" className="font-mono">
                      {subjPct}%
                    </Badge>
                  </div>
                </div>

                <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                  {unitEntries.map(([unitKey, unit]) => {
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
                      : unit.items.length > 0 && doneCount === unit.items.length;
                    const isOpen =
                      manualToggle[unitKey] !== undefined
                        ? manualToggle[unitKey]
                        : forceAllOpen;

                    return (
                      <div key={unitKey}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setManualToggle((prev) => ({
                              ...prev,
                              [unitKey]: !isOpen,
                            }))
                          }
                          className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span
                              className="font-mono text-[11px] font-semibold uppercase"
                              style={{ color: "var(--accent)" }}
                            >
                              Unit {unit.num}
                            </span>
                            <span className="break-words [overflow-wrap:anywhere] text-sm font-semibold">
                              {unit.title}
                            </span>
                            {isUnitCompleted ? (
                              <Badge tone="success">Completed</Badge>
                            ) : (
                              (fullUnitStats ? fullUnitStats.ongoing : ongoingCount) > 0 && (
                                <Badge tone="warn">Ongoing</Badge>
                              )
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            <span
                              className="font-mono text-[11px]"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {fullUnitStats ? fullUnitStats.completed : doneCount}/
                              {fullUnitStats ? fullUnitStats.total : unit.items.length}
                            </span>
                            <ChevronDown
                              className="h-4 w-4 transition-transform duration-200"
                              style={{
                                color: "var(--fg-muted)",
                                transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                              }}
                            />
                          </div>
                        </button>

                        {isOpen && (
                          <ul className="space-y-2 px-5 pb-4">
                            {unit.items.map((topic) => (
                              <li
                                key={topic.id}
                                id={`syllabus-${topic.id}`}
                                className="flex scroll-mt-24 flex-wrap items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 transition-shadow duration-500"
                                style={
                                  highlightedId === topic.id
                                    ? {
                                        borderColor: "var(--accent)",
                                        boxShadow:
                                          "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                                      }
                                    : { borderColor: "var(--border)" }
                                }
                              >
                                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                  {topic.status === "completed" ? (
                                    <CheckCircle2
                                      className="mt-0.5 h-4 w-4 shrink-0"
                                      style={{ color: "var(--status-success)" }}
                                    />
                                  ) : topic.status === "ongoing" ? (
                                    <Clock
                                      className="mt-0.5 h-4 w-4 shrink-0"
                                      style={{ color: "var(--status-warn)" }}
                                    />
                                  ) : (
                                    <Circle
                                      className="mt-0.5 h-4 w-4 shrink-0"
                                      style={{ color: "var(--fg-muted)" }}
                                    />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="break-words [overflow-wrap:anywhere] text-sm font-medium">
                                      {topic.topic_title}
                                    </p>
                                    {topic.notes && (
                                      <p
                                        className="mt-0.5 break-words [overflow-wrap:anywhere] text-xs"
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
                                >
                                  {SYLLABUS_STATUS_LABELS[topic.status]}
                                </Badge>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
