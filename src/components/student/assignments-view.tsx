"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ClipboardList, Clock, FileCheck2, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { LocalCheck } from "@/components/ui/local-check";
import { UpdateNote } from "@/components/ui/update-note";
import { formatShortDate, getDueMeta } from "@/lib/utils";
import type { Assignment, Subject } from "@/types/database";

export function AssignmentsView({
  assignments,
  subjects,
}: {
  assignments: Assignment[];
  subjects: Subject[];
  basePath?: string;
}) {
  const [subjectId, setSubjectId] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"active" | "all" | "closed">("all");
  const [expandedPanels, setExpandedPanels] = useState<Record<string, boolean>>({});

  const togglePanel = (key: string) => {
    setExpandedPanels((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filtered = useMemo(() => {
    return assignments.filter((a) => {
      if (subjectId !== "all" && a.subject_id !== subjectId) return false;
      const meta = getDueMeta(a.due_at);
      if (statusFilter === "active") return meta.tone !== "closed";
      if (statusFilter === "closed") return meta.tone === "closed";
      return true;
    });
  }, [assignments, subjectId, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex rounded-lg border p-1"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          {(
            [
              ["all", "All"],
              ["active", "To Submit"],
              ["closed", "Past Due"],
            ] as const
          ).map(([key, label]) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(key)}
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
          <label htmlFor="assign-subject" className="visually-hidden">
            Filter assignments by subject
          </label>
          <select
            id="assign-subject"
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
          <p className="text-sm font-medium">No assignments found.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            New assignments posted by admins will appear here with deadlines and step-by-step guides.
          </p>
        </div>
      ) : (
        <div key={`${statusFilter}-${subjectId}`} className="page-enter grid gap-5">
          {filtered.map((a) => {
            const due = getDueMeta(a.due_at);
            const dueTone =
              due.tone === "urgent"
                ? "danger"
                : due.tone === "soon"
                  ? "warn"
                  : due.tone === "closed"
                    ? "neutral"
                    : "accent";

            return (
              <article key={a.id} className="surface-card p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{a.subject?.short_name ?? "Subject"}</Badge>
                      <Badge tone={dueTone}>
                        <Clock className="h-3 w-3" />
                        {due.label}
                      </Badge>
                      {a.submission_mode && (
                        <Badge tone="neutral">{a.submission_mode}</Badge>
                      )}
                      {a.max_marks !== null && a.max_marks !== undefined && (
                        <Badge tone="neutral" className="font-mono">
                          {a.max_marks} marks
                        </Badge>
                      )}
                    </div>
                    <h2 className="mt-2.5 text-lg font-semibold tracking-tight">
                      {a.title}
                    </h2>
                    <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
                      Last date:{" "}
                      <span className="font-mono font-medium" style={{ color: "var(--fg)" }}>
                        {formatShortDate(a.due_at)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid items-start gap-3 md:grid-cols-2">
                  {(() => {
                    const instructionsKey = `${a.id}:instructions`;
                    const instructionsOpen = Boolean(expandedPanels[instructionsKey]);
                    const guideKey = `${a.id}:guide`;
                    const guideOpen = Boolean(expandedPanels[guideKey]);
                    return (
                      <>
                        <div
                          className="overflow-hidden rounded-xl border"
                          style={{
                            backgroundColor: "var(--surface-muted)",
                            borderColor: "var(--border)",
                          }}
                        >
                          <button
                            type="button"
                            aria-expanded={instructionsOpen}
                            onClick={() => togglePanel(instructionsKey)}
                            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--surface)]"
                          >
                            <span
                              className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              <Info className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                              Professor&apos;s Instructions
                            </span>
                            <ChevronDown
                              className="h-4 w-4 shrink-0 transition-transform duration-200"
                              style={{
                                color: "var(--fg-muted)",
                                transform: instructionsOpen ? "rotate(180deg)" : "rotate(0deg)",
                              }}
                            />
                          </button>
                          {instructionsOpen && (
                            <div
                              className="border-t px-4 py-3"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <p className="whitespace-pre-wrap text-sm leading-relaxed">
                                {a.professor_instructions || "No specific instructions provided yet."}
                              </p>
                            </div>
                          )}
                        </div>

                        <div
                          className="overflow-hidden rounded-xl border"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            borderColor: "var(--accent-border)",
                          }}
                        >
                          <button
                            type="button"
                            aria-expanded={guideOpen}
                            onClick={() => togglePanel(guideKey)}
                            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:opacity-90"
                          >
                            <span
                              className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase"
                              style={{ color: "var(--accent)" }}
                            >
                              <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                              How to Make It
                            </span>
                            <ChevronDown
                              className="h-4 w-4 shrink-0 transition-transform duration-200"
                              style={{
                                color: "var(--accent)",
                                transform: guideOpen ? "rotate(180deg)" : "rotate(0deg)",
                              }}
                            />
                          </button>
                          {guideOpen && (
                            <div
                              className="border-t px-4 py-3"
                              style={{ borderColor: "var(--accent-border)" }}
                            >
                              <p className="whitespace-pre-wrap text-sm leading-relaxed">
                                {a.how_to_make || "Step-by-step preparation guide has not been added yet."}
                              </p>
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>

                <UpdateNote note={a.update_note} />

                <AttachmentList documents={a.documents} />

                <div
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3"
                  style={{ borderColor: "var(--border)" }}
                >
                  <LocalCheck
                    storageKey={`ayn:assign:${a.id}`}
                    label="Mark assignment completed / submitted"
                  />
                  <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: "var(--fg-muted)" }}>
                    <FileCheck2 className="h-3.5 w-3.5" />
                    Private to this browser
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

