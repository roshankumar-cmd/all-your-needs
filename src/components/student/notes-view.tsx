"use client";

import { useMemo, useState } from "react";
import { Calendar, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import { formatDayHeading, formatShortDate, getTodayISO } from "@/lib/utils";
import type { ClassNote, Subject } from "@/types/database";

export function NotesView({
  notes,
  subjects,
}: {
  notes: ClassNote[];
  subjects: Subject[];
  basePath?: string;
}) {
  const [subjectId, setSubjectId] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [query, setQuery] = useState("");
  const today = getTodayISO();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (subjectId !== "all" && n.subject_id !== subjectId) return false;
      if (dateFilter && n.topic_date !== dateFilter) return false;
      if (
        q &&
        !n.title.toLowerCase().includes(q) &&
        !(n.summary ?? "").toLowerCase().includes(q) &&
        !(n.content_markdown ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [notes, subjectId, dateFilter, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, ClassNote[]>();
    for (const note of filtered) {
      const list = map.get(note.topic_date) ?? [];
      list.push(note);
      map.set(note.topic_date, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  return (
    <div className="space-y-6">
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
            placeholder="Search lecture title or topic..."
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

        <div className="flex items-center gap-2">
          <label htmlFor="notes-date" className="visually-hidden">
            Filter by archive date
          </label>
          <input
            id="notes-date"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="field-input"
          />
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
      </search>

      {grouped.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No class notes match your filters.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Try clearing the date archive or switching to All subjects.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map(([date, list]) => (
            <section key={date} className="space-y-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4" style={{ color: "var(--accent)" }} />
                <h2 className="text-sm font-semibold tracking-tight">
                  {formatDayHeading(date)}
                </h2>
                <span className="font-mono text-xs" style={{ color: "var(--fg-muted)" }}>
                  {formatShortDate(date)}
                </span>
                {date === today && <Badge tone="accent">Today</Badge>}
              </div>

              <div className="grid gap-4">
                {list.map((note) => (
                  <article key={note.id} className="surface-card p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="accent">{note.subject?.short_name ?? "Subject"}</Badge>
                          {note.unit_number && (
                            <Badge tone="neutral">Unit {note.unit_number}</Badge>
                          )}
                          <Badge tone="neutral">
                            {note.branch_ids && note.branch_ids.length > 0
                              ? "Selected batch"
                              : note.branch_id
                                ? "Branch specific"
                                : "Shared"}
                          </Badge>
                        </div>
                        <h3 className="mt-2 text-base font-semibold tracking-tight">
                          {note.title}
                        </h3>
                        {note.summary && (
                          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
                            {note.summary}
                          </p>
                        )}
                      </div>
                    </div>

                    {note.content_markdown && (
                      <div
                        className="mt-3 whitespace-pre-wrap rounded-lg border px-4 py-3 text-sm leading-relaxed"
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
      )}
    </div>
  );
}

