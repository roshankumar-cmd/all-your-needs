"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, FileText, HelpCircle, Search, SlidersHorizontal, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AttachmentList } from "@/components/ui/pdf-preview";
import { UpdateNote } from "@/components/ui/update-note";
import {
  DeepLinkFocus,
  scrollToFocusedElement,
} from "@/components/student/deep-link-focus";
import type { ImportantQuestion, Subject } from "@/types/database";

export function QuestionsView({
  questions,
  subjects,
}: {
  questions: ImportantQuestion[];
  subjects: Subject[];
  basePath?: string;
}) {
  const [activeTab, setActiveTab] = useState<"questions" | "pyqs">("questions");
  const [subjectId, setSubjectId] = useState("all");
  const [onlyProfMarked, setOnlyProfMarked] = useState(false);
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

  const focusQuestion = useCallback(
    (targetId: string) => {
      const target = questions.find((item) => item.id === targetId);
      if (!target) return;

      setActiveTab(target.is_pyq ? "pyqs" : "questions");
      setSubjectId("all");
      setOnlyProfMarked(false);
      setQuery("");
      setFiltersOpen(false);
      setHighlightedId(target.id);

      cleanupRef.current?.();
      cleanupRef.current = scrollToFocusedElement(`question-${target.id}`);

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedId((prev) => (prev === target.id ? null : prev));
        highlightTimerRef.current = null;
      }, 2600);
    },
    [questions]
  );

  const impQuestions = useMemo(
    () => questions.filter((item) => !item.is_pyq),
    [questions]
  );

  const pyqItems = useMemo(
    () => questions.filter((item) => Boolean(item.is_pyq)),
    [questions]
  );

  const activePool = activeTab === "pyqs" ? pyqItems : impQuestions;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activePool.filter((item) => {
      if (subjectId !== "all" && item.subject_id !== subjectId) return false;
      if (onlyProfMarked && !item.is_professor_marked) return false;
      if (
        q &&
        !item.question_text.toLowerCase().includes(q) &&
        !(item.answer_hint ?? "").toLowerCase().includes(q) &&
        !(item.chapter_name ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activePool, subjectId, onlyProfMarked, query]);

  const profCount = useMemo(
    () => activePool.filter((q) => q.is_professor_marked).length,
    [activePool]
  );

  const activeFilterCount =
    (query.trim() ? 1 : 0) + (subjectId !== "all" ? 1 : 0) + (onlyProfMarked ? 1 : 0);

  const clearAllFilters = () => {
    setQuery("");
    setSubjectId("all");
    setOnlyProfMarked(false);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <DeepLinkFocus param="item" onTarget={focusQuestion} />

      {/* Top mode switcher + mobile Filter toggle */}
      <div className="flex items-center gap-2 sm:justify-between sm:gap-3">
        <div
          role="tablist"
          aria-label="Important Qs and PYQs section"
          className="grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-lg border p-1 sm:inline-flex sm:w-auto sm:flex-none"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "questions"}
            onClick={() => setActiveTab("questions")}
            className="inline-flex min-w-0 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:gap-1.5 sm:px-3 sm:text-xs"
            style={{
              backgroundColor: activeTab === "questions" ? "var(--surface)" : "transparent",
              color: activeTab === "questions" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: activeTab === "questions" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">Imp. Qs</span>
            <span className="hidden sm:inline">Important Questions</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  activeTab === "questions" ? "var(--accent-soft)" : "var(--surface)",
                color: activeTab === "questions" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {impQuestions.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "pyqs"}
            onClick={() => setActiveTab("pyqs")}
            className="inline-flex min-w-0 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:gap-1.5 sm:px-3 sm:text-xs"
            style={{
              backgroundColor: activeTab === "pyqs" ? "var(--surface)" : "transparent",
              color: activeTab === "pyqs" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: activeTab === "pyqs" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">PYQs</span>
            <span className="hidden sm:inline">PYQs (Previous Year Papers)</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  activeTab === "pyqs" ? "var(--accent-soft)" : "var(--surface)",
                color: activeTab === "pyqs" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {pyqItems.length}
            </span>
          </button>
        </div>

        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="questions-filter-panel"
          onClick={() => setFiltersOpen((v) => !v)}
          className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors sm:hidden"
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
        id="questions-filter-panel"
        className={`surface-card gap-3 p-3.5 sm:grid sm:grid-cols-3 sm:p-4 ${
          filtersOpen ? "grid" : "hidden"
        }`}
      >
        <div className="relative">
          <label htmlFor="q-search" className="visually-hidden">
            {activeTab === "pyqs" ? "Search PYQs" : "Search important questions"}
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--fg-muted)" }}
          />
          <input
            id="q-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              activeTab === "pyqs"
                ? "Search PYQs by year, exam, or topic..."
                : "Search question keywords..."
            }
            className="field-input field-input-search"
          />
        </div>

        <div>
          <label htmlFor="q-subject" className="visually-hidden">
            Filter by subject
          </label>
          <select
            id="q-subject"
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

        <button
          type="button"
          aria-pressed={onlyProfMarked}
          onClick={() => setOnlyProfMarked((v) => !v)}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors"
          style={{
            borderColor: onlyProfMarked ? "var(--status-warn)" : "var(--border-strong)",
            backgroundColor: onlyProfMarked ? "var(--status-warn-bg)" : "var(--surface)",
            color: onlyProfMarked ? "var(--status-warn)" : "var(--fg)",
          }}
        >
          <Bookmark className="h-4 w-4" />
          Professor Marked ({profCount})
        </button>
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
          <p className="text-sm font-medium">
            {activeTab === "pyqs"
              ? "No PYQs match your filters yet."
              : "No important questions match your filters."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((q) => (
            <article
              key={q.id}
              id={`question-${q.id}`}
              className="surface-card min-w-0 scroll-mt-24 overflow-hidden p-5 transition-shadow duration-500"
              style={
                highlightedId === q.id
                  ? {
                      borderColor: "var(--accent)",
                      boxShadow:
                        "0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent)",
                    }
                  : undefined
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="accent">{q.subject?.short_name ?? "Subject"}</Badge>
                  {q.chapter_name ? (
                    <Badge tone="neutral">{q.chapter_name}</Badge>
                  ) : q.unit_number ? (
                    <Badge tone="neutral">Unit {q.unit_number}</Badge>
                  ) : null}
                  {q.marks && (
                    <Badge tone="neutral" className="font-mono">
                      {q.marks}
                    </Badge>
                  )}
                  {q.is_professor_marked && (
                    <Badge tone="warn">
                      <Bookmark className="h-3 w-3" />
                      Marked by Professor
                    </Badge>
                  )}
                </div>
              </div>

              <h2 className="mt-3 text-base leading-snug font-medium">
                {q.question_text}
              </h2>

              {q.professor_note && (
                <p
                  className="mt-2.5 rounded-lg border px-3 py-2 text-xs"
                  style={{
                    backgroundColor: "var(--status-warn-bg)",
                    borderColor: "color-mix(in srgb, var(--status-warn) 25%, transparent)",
                    color: "var(--status-warn)",
                  }}
                >
                  <strong>Professor note:</strong> {q.professor_note}
                </p>
              )}

              {q.answer_hint && (
                <p
                  className="mt-2.5 rounded-lg border px-3 py-2 text-xs leading-relaxed"
                  style={{
                    backgroundColor: "var(--surface-muted)",
                    borderColor: "var(--border)",
                    color: "var(--fg-muted)",
                  }}
                >
                  <strong style={{ color: "var(--fg)" }}>Hint / Key points:</strong>{" "}
                  {q.answer_hint}
                </p>
              )}

              <UpdateNote note={q.update_note} />

              <AttachmentList documents={q.documents} />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

