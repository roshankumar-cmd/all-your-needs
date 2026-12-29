"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Clock, MapPin, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import { EXAM_TYPE_LABELS } from "@/lib/constants";
import { formatShortDate, getExamCountdown } from "@/lib/utils";
import type { Exam } from "@/types/database";

export function ExamsView({
  exams,
  basePath,
}: {
  exams: Exam[];
  basePath: string;
}) {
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

  const focusExam = useCallback(
    (targetId: string) => {
      const target = exams.find((exam) => exam.id === targetId);
      if (!target) return;

      setHighlightedId(target.id);
      cleanupRef.current?.();
      cleanupRef.current = scrollToFocusedElement(`exam-${target.id}`);

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
        highlightTimerRef.current = null;
      }, 2600);
    },
    [exams]
  );

  if (exams.length === 0) {
    return (
      <div className="surface-card px-6 py-12 text-center">
        <p className="text-sm font-medium">No examinations scheduled yet.</p>
        <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
          Upcoming quizzes, mid-sems, practicals, and end-sems will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <DeepLinkFocus param="item" onTarget={focusExam} />
      {exams.map((exam) => {
        const countdown = getExamCountdown(exam.exam_date);
        const tone = countdown.isPast
          ? "neutral"
          : countdown.days <= 3
            ? "danger"
            : countdown.days <= 10
              ? "warn"
              : "accent";

        return (
          <article
            key={exam.id}
            id={`exam-${exam.id}`}
            className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-5 transition-shadow duration-500 sm:p-6"
            style={
              highlightedId === exam.id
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
                  <Badge tone="accent">{exam.subject?.short_name ?? "Subject"}</Badge>
                  <Badge tone="neutral">{EXAM_TYPE_LABELS[exam.exam_type]}</Badge>
                  <Badge tone={tone}>{countdown.label}</Badge>
                </div>
                <h2 className="mt-2.5 text-lg font-semibold tracking-tight">
                  {exam.title}
                </h2>
              </div>
            </div>

            <div
              className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs"
              style={{ color: "var(--fg-muted)" }}
            >
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                <span className="font-mono font-medium" style={{ color: "var(--fg)" }}>
                  {formatShortDate(exam.exam_date)}
                </span>
              </span>
              {(exam.start_time || exam.end_time) && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                  {[exam.start_time, exam.end_time].filter(Boolean).join(" – ")}
                </span>
              )}
              {exam.room && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                  {exam.room}
                </span>
              )}
            </div>

            {exam.syllabus_scope && (
              <div
                className="mt-4 rounded-lg border px-4 py-3 text-sm"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                }}
              >
                <p className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
                  Syllabus Covered
                </p>
                <p className="mt-1 leading-relaxed">{exam.syllabus_scope}</p>
              </div>
            )}

            {exam.instructions && (
              <p className="mt-3 text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>
                <strong style={{ color: "var(--fg)" }}>Instructions:</strong>{" "}
                {exam.instructions}
              </p>
            )}

            <UpdateNote note={exam.update_note} />

            <AttachmentList documents={exam.documents} />

            <div
              className="mt-4 flex flex-wrap gap-4 border-t pt-3 text-xs font-medium"
              style={{ borderColor: "var(--border)" }}
            >
              <Link
                href={`${basePath}/questions`}
                className="inline-flex items-center gap-1 hover:underline"
                style={{ color: "var(--accent)" }}
              >
                View important questions
                <ArrowRight className="h-3 w-3" />
              </Link>
              <Link
                href={`${basePath}/syllabus`}
                className="inline-flex items-center gap-1 hover:underline"
                style={{ color: "var(--fg-muted)" }}
              >
                Check syllabus progress
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

