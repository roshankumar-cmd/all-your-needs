"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { ModalDialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import type { SearchIndexItem } from "@/components/student/student-shell";

export function GlobalSearchModal({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: SearchIndexItem[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");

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
            placeholder="Search notes, assignments, exams, hackathons..."
            className="field-input field-input-search"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
      </search>

      <div className="mt-4 divide-y" style={{ borderColor: "var(--border)" }}>
        {results.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: "var(--fg-muted)" }}>
            No matches found for &ldquo;{query}&rdquo;.
          </p>
        ) : (
          results.map((item) => (
            <button
              key={`${item.category}-${item.id}`}
              type="button"
              onClick={() => handleSelect(item.href)}
              className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[var(--surface-muted)] px-2 rounded-lg"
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

