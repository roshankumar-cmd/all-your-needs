"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ClipboardList, Clock, FileCheck2, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { LocalCheck } from "@/components/ui/local-check";
import { UpdateNote } from "@/components/ui/update-note";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import { formatShortDate, getDueMeta } from "@/lib/utils";
import type { Assignment, Subject } from "@/types/database";

function ExpandableText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = textRef.current;
    if (!el || expanded) return;

    const checkOverflow = () => {
      setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
    };

    checkOverflow();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(checkOverflow);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", checkOverflow);
    return () => window.removeEventListener("resize", checkOverflow);
  }, [text, expanded]);

  return (
    <div className="min-w-0">
      <p
        ref={textRef}
        className={`mt-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed ${
          expanded ? "" : "line-clamp-3"
        }`}
      >
        {text}
      </p>
      {(isOverflowing || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:underline"
          style={{ color: "var(--accent)" }}
        >
          {expanded ? "Show less" : "Show more"}
          <ChevronDown
            className="h-3.5 w-3.5 transition-transform duration-200"
            style={{ transform: expanded ? "rotate(180deg)" : "rotate(0deg)" }}
          />
        </button>
      )}
    </div>
  );
}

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

  const focusAssignment = useCallback(
    (targetId: string) => {
      const target = assignments.find((a) => a.id === targetId);
      if (!target) return;

      setSubjectId("all");
      setStatusFilter("all");
      setHighlightedId(target.id);

      cleanupRef.current?.();
      cleanupRef.current = scrollToFocusedElement(`assignment-${target.id}`);

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
        highlightTimerRef.current = null;
      }, 2600);
    },
    [assignments]
  );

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
      <DeepLinkFocus param="item" onTarget={focusAssignment} />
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
        <div key={`${statusFilter}-${subjectId}`} className="page-enter grid min-w-0 grid-cols-1 gap-5">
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
              <article
                key={a.id}
                id={`assignment-${a.id}`}
                className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-4 transition-shadow duration-500 sm:p-6"
                style={
                  highlightedId === a.id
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
                    <h2 className="mt-2.5 break-words [overflow-wrap:anywhere] text-lg font-semibold tracking-tight">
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

                <div className="mt-5 grid min-w-0 grid-cols-1 items-start gap-4 md:grid-cols-2">
                  <div
                    className="min-w-0 overflow-hidden rounded-xl border p-3.5 sm:p-4"
                    style={{
                      backgroundColor: "var(--surface-muted)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <h3
                      className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <Info className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                      Professor&apos;s Instructions
                    </h3>
                    <ExpandableText
                      text={a.professor_instructions || "No specific instructions provided yet."}
                    />
                  </div>

                  <div
                    className="min-w-0 overflow-hidden rounded-xl border p-3.5 sm:p-4"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                    }}
                  >
                    <h3
                      className="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase"
                      style={{ color: "var(--accent)" }}
                    >
                      <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                      How to Make It
                    </h3>
                    <ExpandableText
                      text={a.how_to_make || "Step-by-step preparation guide has not been added yet."}
                    />
                  </div>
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

