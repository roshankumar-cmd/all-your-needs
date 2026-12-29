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
  const loadedKeyRef = useRef<string | null>(null);

  const scopeKey = `${branchCode}:sem-${semNumber}`;

  useEffect(() => {
    if (!open) return;
    if (loadedKeyRef.current === scopeKey) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(
      `/api/search?branch=${encodeURIComponent(branchCode)}&sem=${encodeURIComponent(`sem-${semNumber}`)}`,
      { signal: controller.signal }
    )
      .then((res) => {
        if (!res.ok) throw new Error("Search index unavailable.");
        return res.json() as Promise<{ items?: SearchIndexItem[] }>;
      })
      .then((data) => {
        setItems(Array.isArray(data.items) ? data.items : []);
        loadedKeyRef.current = scopeKey;
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Could not load search index. Try again.");
      })
      .finally(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [open, branchCode, semNumber, scopeKey]);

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
            id="global-search-input"
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Search notes, assignments, exams, hackathons..."
            className="field-input field-input-search"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
      </search>

      <div className="mt-4 space-y-1">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm" style={{ color: "var(--fg-muted)" }}>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading semester index...</span>
          </div>
        ) : error ? (
          <p className="py-8 text-center text-sm" style={{ color: "var(--status-danger)" }}>
            {error}
          </p>
        ) : results.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>
            {query ? `No matches found for “${query}”.` : "No items indexed yet."}
          </p>
        ) : (
          results.map((item) => (
            <button
              key={`${item.category}-${item.id}`}
              type="button"
              onClick={() => handleSelect(item.href)}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-transparent px-2.5 py-2.5 text-left transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-muted)]"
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
          ))
        )}
      </div>
    </ModalDialog>
  );
}
