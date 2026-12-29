"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Search } from "lucide-react";
import { ModalDialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { triggerDeepLinkFocus } from "@/components/student/deep-link-focus";
import type { SearchIndexItem } from "@/components/student/student-shell";

export function GlobalSearchModal({
  open,
  onClose,
  branchCode,
  semNumber,
}: {
  open: boolean;
  onClose: () => void;
  branchCode: string;
  semNumber: number;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchIndexItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const loadedKeyRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const scopeKey = `${branchCode}:sem-${semNumber}`;

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (loadedKeyRef.current === scopeKey && retryToken === 0) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    if (loadedKeyRef.current !== scopeKey) {
      setItems([]);
    }

    fetch(
      `/api/search?branch=${encodeURIComponent(branchCode)}&sem=${encodeURIComponent(`sem-${semNumber}`)}`,
      { signal: controller.signal }
    )
      .then((res) => {
        if (!res.ok) throw new Error("Search index unavailable.");
        return res.json() as Promise<{ items?: SearchIndexItem[] }>;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        loadedKeyRef.current = scopeKey;
        setRetryToken(0);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (controller.signal.aborted) return;
        setError("Could not load search index. Try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [open, branchCode, semNumber, scopeKey, retryToken]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, scopeKey, open]);

  const safeActiveIndex = results.length > 0 ? Math.min(activeIndex, results.length - 1) : 0;
  const activeOptionId =
    results.length > 0
      ? `search-option-${results[safeActiveIndex].category}-${results[safeActiveIndex].id}`
      : undefined;

  useEffect(() => {
    if (!open || results.length === 0) return;
    optionRefs.current[safeActiveIndex]?.scrollIntoView({ block: "nearest" });
  }, [safeActiveIndex, open, results.length]);

  const handleSelect = (href: string) => {
    onClose();
    setQuery("");
    triggerDeepLinkFocus(href);
    router.push(href);
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Search your semester"
      description="Find notes, homework, assignments, syllabus topics, important questions, and exams."
      maxWidthClass="max-w-xl"
    >
      <search>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--fg-muted)" }}
          />
          <label htmlFor="global-search-input" className="visually-hidden">
            Search semester content
          </label>
          <input
            ref={inputRef}
            id="global-search-input"
            type="search"
            role="combobox"
            aria-expanded={!loading && !error && results.length > 0}
            aria-controls={!loading && !error && results.length > 0 ? "global-search-results" : undefined}
            aria-autocomplete="list"
            aria-activedescendant={!loading && !error ? activeOptionId : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              } else if (e.key === "ArrowDown" && results.length > 0) {
                e.preventDefault();
                setActiveIndex((idx) => (idx + 1) % results.length);
              } else if (e.key === "ArrowUp" && results.length > 0) {
                e.preventDefault();
                setActiveIndex((idx) => (idx - 1 + results.length) % results.length);
              } else if (e.key === "Enter" && !e.nativeEvent.isComposing && results.length > 0) {
                const chosen = results[safeActiveIndex] ?? results[0];
                if (chosen) {
                  e.preventDefault();
                  handleSelect(chosen.href);
                }
              }
            }}
            placeholder="Search notes, assignments, exams, hackathons..."
            className="field-input field-input-search"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
      </search>

      <div className="mt-4">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm" style={{ color: "var(--fg-muted)" }}>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading semester index...</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm" role="alert" style={{ color: "var(--status-danger)" }}>
              {error}
            </p>
            <button
              type="button"
              onClick={() => setRetryToken((t) => t + 1)}
              className="btn-secondary text-xs"
            >
              Try again
            </button>
          </div>
        ) : results.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>
            {query ? `No matches found for “${query}”.` : "No items indexed yet."}
          </p>
        ) : (
          <div
            id="global-search-results"
            role="listbox"
            aria-label="Search results"
            className="space-y-1"
          >
            {results.map((item, idx) => {
              const isHighlighted = idx === safeActiveIndex;
              const optionId = `search-option-${item.category}-${item.id}`;
              return (
                <button
                  key={`${item.category}-${item.id}`}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  id={optionId}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelect(item.href)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border px-2.5 py-2.5 text-left transition-colors"
                  style={{
                    borderColor: isHighlighted ? "var(--border)" : "transparent",
                    backgroundColor: isHighlighted ? "var(--surface-muted)" : "transparent",
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={item.badge === "Prof. Marked" ? "warn" : "neutral"}>
                        {item.category}
                      </Badge>
                      {item.badge && item.badge !== "Prof. Marked" && (
                        <Badge tone="accent">{item.badge}</Badge>
                      )}
                    </div>
                    <p className="mt-1 truncate text-sm font-medium">{item.title}</p>
                    <p className="truncate text-xs" style={{ color: "var(--fg-muted)" }}>
                      {item.subtitle}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0" style={{ color: "var(--fg-muted)" }} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
