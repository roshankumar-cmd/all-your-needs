"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpenCheck, Calendar, CheckCircle2, Clock, Download, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import { DeepLinkFocus, scrollToFocusedElement } from "@/components/student/deep-link-focus";
import { isImageMimeType } from "@/lib/constants";
import { useIstClock } from "@/lib/use-ist-clock";
import { buildDownloadUrl, formatDayHeading, formatFileSize, formatShortDate } from "@/lib/utils";
import { isSafeHttpUrl } from "@/lib/validators/content";
import type { ChapterNoteStatus, ClassNote, Subject } from "@/types/database";

export function NotesView({
  notes,
  subjects,
  unitTitleByKey,
  renderedAt,
}: {
  notes: ClassNote[];
  subjects: Subject[];
  unitTitleByKey?: Record<string, string>;
  basePath?: string;
  renderedAt?: string;
}) {
  const getUnitLabel = (note: ClassNote) => {
    const explicit = note.unit_name?.trim();
    if (explicit) return explicit;
    if (!note.unit_number) return null;
    return unitTitleByKey?.[`${note.subject_id}:${note.unit_number}`] || `Unit ${note.unit_number}`;
  };
  const [activeTab, setActiveTab] = useState<"daily" | "chapters">("daily");
  const [subjectId, setSubjectId] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [dateFocused, setDateFocused] = useState(false);
  const [chapterStatusFilter, setChapterStatusFilter] = useState<"all" | ChapterNoteStatus>("all");
  const [query, setQuery] = useState("");
  const [highlightedNoteId, setHighlightedNoteId] = useState<string | null>(null);
  const { today } = useIstClock(renderedAt);

  const cleanupRef = useRef<(() => void) | null>(null);

  const handleFocusTarget = useCallback(
    (targetId: string) => {
      const target = notes.find((n) => n.id === targetId);
      if (!target) return;

      cleanupRef.current?.();

      setActiveTab(target.is_chapter_complete ? "chapters" : "daily");
      setSubjectId("all");
      setDateFilter("");
      setChapterStatusFilter("all");
      setQuery("");
      setHighlightedNoteId(target.id);

      const cancelScroll = scrollToFocusedElement(`note-${target.id}`);
      const clearTimer = window.setTimeout(() => {
        setHighlightedNoteId((prev) => (prev === target.id ? null : prev));
      }, 2600);

      cleanupRef.current = () => {
        cancelScroll();
        window.clearTimeout(clearTimer);
      };
    },
    [notes]
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const dailyNotes = useMemo(
    () => notes.filter((n) => !n.is_chapter_complete),
    [notes]
  );

  const chapterNotes = useMemo(
    () => notes.filter((n) => Boolean(n.is_chapter_complete)),
    [notes]
  );

  const filteredDaily = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dailyNotes.filter((n) => {
      if (subjectId !== "all" && n.subject_id !== subjectId) return false;
      if (dateFilter && n.topic_date !== dateFilter) return false;
      if (
        q &&
        !n.title.toLowerCase().includes(q) &&
        !(n.unit_name ?? "").toLowerCase().includes(q) &&
        !(n.summary ?? "").toLowerCase().includes(q) &&
        !(n.content_markdown ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [dailyNotes, subjectId, dateFilter, query]);

  const groupedDaily = useMemo(() => {
    const map = new Map<string, ClassNote[]>();
    for (const note of filteredDaily) {
      const list = map.get(note.topic_date) ?? [];
      list.push(note);
      map.set(note.topic_date, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredDaily]);

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chapterNotes.filter((n) => {
      if (subjectId !== "all" && n.subject_id !== subjectId) return false;
      const status: ChapterNoteStatus =
        n.chapter_status === "completed" ? "completed" : "ongoing";
      if (chapterStatusFilter !== "all" && status !== chapterStatusFilter) return false;
      if (
        q &&
        !n.title.toLowerCase().includes(q) &&
        !(n.unit_name ?? "").toLowerCase().includes(q) &&
        !(n.summary ?? "").toLowerCase().includes(q) &&
        !(n.subject?.short_name ?? "").toLowerCase().includes(q) &&
        !(n.content_markdown ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [chapterNotes, subjectId, chapterStatusFilter, query]);

  return (
    <div className="space-y-5">
      {/* Top mode switcher: Daily Lectures vs Complete Chapter Notes */}
      <DeepLinkFocus param="note" onTarget={handleFocusTarget} />
      <div className="flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Notes view mode"
          className="grid w-full grid-cols-2 gap-1 rounded-lg border p-1 sm:inline-flex sm:w-auto"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          <button
            id="notes-tab-daily"
            type="button"
            role="tab"
            aria-selected={activeTab === "daily"}
            aria-controls={activeTab === "daily" ? "notes-panel-daily" : undefined}
            tabIndex={activeTab === "daily" ? 0 : -1}
            onClick={() => setActiveTab("daily")}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "End") {
                e.preventDefault();
                setActiveTab("chapters");
                document.getElementById("notes-tab-chapters")?.focus();
              }
            }}
            className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:py-1.5"
            style={{
              backgroundColor: activeTab === "daily" ? "var(--surface)" : "transparent",
              color: activeTab === "daily" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: activeTab === "daily" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">Daily Notes</span>
            <span className="hidden sm:inline">Daily Lectures</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  activeTab === "daily" ? "var(--accent-soft)" : "var(--surface)",
                color: activeTab === "daily" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {dailyNotes.length}
            </span>
          </button>

          <button
            id="notes-tab-chapters"
            type="button"
            role="tab"
            aria-selected={activeTab === "chapters"}
            aria-controls={activeTab === "chapters" ? "notes-panel-chapters" : undefined}
            tabIndex={activeTab === "chapters" ? 0 : -1}
            onClick={() => setActiveTab("chapters")}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "Home") {
                e.preventDefault();
                setActiveTab("daily");
                document.getElementById("notes-tab-daily")?.focus();
              }
            }}
            className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:py-1.5"
            style={{
              backgroundColor: activeTab === "chapters" ? "var(--surface)" : "transparent",
              color: activeTab === "chapters" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: activeTab === "chapters" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">Complete Notes</span>
            <span className="hidden sm:inline">Complete Chapter Notes</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  activeTab === "chapters" ? "var(--accent-soft)" : "var(--surface)",
                color: activeTab === "chapters" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {chapterNotes.length}
            </span>
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <search className="surface-card grid gap-3 p-4 sm:grid-cols-3">
        <div className="relative">
          <label htmlFor="notes-search" className="visually-hidden">
            Search notes
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--fg-muted)" }}
          />
          <input
            id="notes-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              activeTab === "chapters"
                ? "Search chapter or subject..."
                : "Search lecture title or topic..."
            }
            className="field-input field-input-search"
          />
        </div>

        <div>
          <label htmlFor="notes-subject" className="visually-hidden">
            Filter by subject
          </label>
          <select
            id="notes-subject"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="field-input"
          >
            <option value="all">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.short_name}
                {s.code ? ` (${s.code})` : ""}
              </option>
            ))}
          </select>
        </div>

        {activeTab === "daily" ? (
          <div className="flex items-center gap-2">
            <label htmlFor="notes-date" className="visually-hidden">
              Filter by archive date
            </label>
            <div className="relative flex-1">
              <input
                id="notes-date"
                type="date"
                aria-label="Filter by archive date"
                title="Filter by archive date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                onFocus={() => setDateFocused(true)}
                onBlur={() => setDateFocused(false)}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    // Ignore browsers that disallow programmatic showPicker
                  }
                }}
                className={`field-input ${dateFilter || dateFocused ? "" : "field-input-date-empty"}`}
              />
              {!dateFilter && !dateFocused && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[15px]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  Date
                </span>
              )}
            </div>
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter("")}
                className="btn-secondary shrink-0 px-2.5 text-xs"
              >
                Clear
              </button>
            )}
          </div>
        ) : (
          <div>
            <label htmlFor="chapter-status" className="visually-hidden">
              Filter by chapter status
            </label>
            <select
              id="chapter-status"
              value={chapterStatusFilter}
              onChange={(e) =>
                setChapterStatusFilter(e.target.value as "all" | ChapterNoteStatus)
              }
              className="field-input"
            >
              <option value="all">All chapters (Ongoing &amp; Completed)</option>
              <option value="ongoing">Ongoing (Till Date)</option>
              <option value="completed">Completed Chapters</option>
            </select>
          </div>
        )}
      </search>

      <div
        id={activeTab === "daily" ? "notes-panel-daily" : "notes-panel-chapters"}
        role="tabpanel"
        aria-labelledby={activeTab === "daily" ? "notes-tab-daily" : "notes-tab-chapters"}
      >
      {activeTab === "daily" ? (
        groupedDaily.length === 0 ? (
          <div className="surface-card px-6 py-12 text-center">
            <p className="text-sm font-medium">No daily class notes match your filters.</p>
            <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
              Try clearing the date archive, switching to All subjects, or check Complete Chapter Notes.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {groupedDaily.map(([date, list]) => (
              <section key={date} className="space-y-3">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" style={{ color: "var(--accent)" }} />
                  <h2 className="text-sm font-semibold tracking-tight">
                    {formatDayHeading(date, today)}
                  </h2>
                  <span className="font-mono text-xs" style={{ color: "var(--fg-muted)" }}>
                    {date === today ? formatShortDate(date) : date.slice(0, 4)}
                  </span>
                  {date === today && <Badge tone="accent">Today</Badge>}
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-4">
                  {list.map((note) => (
                    <article
                      key={note.id}
                      id={`note-${note.id}`}
                      className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-4 transition-shadow duration-500 sm:p-5"
                      style={
                        highlightedNoteId === note.id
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
                            <Badge tone="accent">{note.subject?.short_name ?? "Subject"}</Badge>
                            {getUnitLabel(note) && (
                              <Badge tone="neutral" className="max-w-full truncate">
                                {getUnitLabel(note)}
                              </Badge>
                            )}
                          </div>
                          <h3 className="mt-2 break-words [overflow-wrap:anywhere] text-base font-semibold tracking-tight">
                            {note.title}
                          </h3>
                          {note.summary && (
                            <p
                              className="mt-1 break-words [overflow-wrap:anywhere] text-sm"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {note.summary}
                            </p>
                          )}
                        </div>
                      </div>

                      {note.content_markdown && (
                        <div
                          className="mt-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-lg border px-4 py-3 text-sm leading-relaxed"
                          style={{
                            backgroundColor: "var(--surface-muted)",
                            borderColor: "var(--border)",
                          }}
                        >
                          {note.content_markdown}
                        </div>
                      )}

                      <UpdateNote note={note.update_note} />

                      <AttachmentList documents={note.documents} />
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : filteredChapters.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No complete chapter notes uploaded yet.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Compiled chapter PDFs (for ongoing and completed units) will appear here for one-click download.
          </p>
        </div>
      ) : (
        <div className="page-enter grid min-w-0 grid-cols-1 gap-4">
          {filteredChapters.map((note) => {
            const isCompleted = note.chapter_status === "completed";
            const primaryPdf = (note.documents ?? []).find(
              (d) =>
                !isImageMimeType(d.mime_type) &&
                Boolean(d.public_url && isSafeHttpUrl(d.public_url))
            );

            return (
              <article
                key={note.id}
                id={`note-${note.id}`}
                className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-4 transition-shadow duration-500 sm:p-5"
                style={
                  highlightedNoteId === note.id
                    ? {
                        borderColor: "var(--accent)",
                        boxShadow:
                          "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                      }
                    : undefined
                }
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{note.subject?.short_name ?? "Subject"}</Badge>
                      {getUnitLabel(note) && (
                        <Badge tone="neutral" className="max-w-full truncate">
                          {getUnitLabel(note)}
                        </Badge>
                      )}
                      {isCompleted ? (
                        <Badge tone="success">
                          <CheckCircle2 className="h-3 w-3" />
                          Completed
                        </Badge>
                      ) : (
                        <Badge tone="warn">
                          <Clock className="h-3 w-3" />
                          Ongoing · Till Date
                        </Badge>
                      )}
                    </div>

                    <h2 className="mt-2.5 break-words [overflow-wrap:anywhere] text-lg font-semibold tracking-tight">
                      {note.title}
                    </h2>

                    <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
                      Updated till:{" "}
                      <span className="font-mono font-medium" style={{ color: "var(--fg)" }}>
                        {formatShortDate(note.topic_date)}
                      </span>
                    </p>

                    {note.summary && (
                      <p
                        className="mt-2 break-words [overflow-wrap:anywhere] text-sm"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {note.summary}
                      </p>
                    )}
                  </div>

                  {(() => {
                    const downloadHref = primaryPdf?.public_url
                      ? buildDownloadUrl(primaryPdf.public_url, primaryPdf.file_name)
                      : null;
                    if (!primaryPdf || !downloadHref) return null;
                    return (
                      <a
                        href={downloadHref}
                        download={primaryPdf.file_name}
                        className="btn-primary shrink-0 self-start text-xs"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download PDF ({formatFileSize(primaryPdf.size_bytes)})
                      </a>
                    );
                  })()}
                </div>

                {note.content_markdown && (
                  <div
                    className="mt-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-lg border px-4 py-3 text-sm leading-relaxed"
                    style={{
                      backgroundColor: "var(--surface-muted)",
                      borderColor: "var(--border)",
                    }}
                  >
                    {note.content_markdown}
                  </div>
                )}

                <UpdateNote note={note.update_note} />

                <AttachmentList documents={note.documents} />
              </article>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
}
