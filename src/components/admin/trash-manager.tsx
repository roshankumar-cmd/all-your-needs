"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  FileText,
  Loader2,
  Paperclip,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ModalDialog } from "@/components/ui/dialog";
import {
  emptyTrashAction,
  permanentlyDeleteItemAction,
  restoreDeletedItemAction,
} from "@/lib/actions/admin";
import type { ContentEntityType, DeletedItem } from "@/types/database";

const ENTITY_LABELS: Record<ContentEntityType, string> = {
  daily_updates: "Today's Class",
  class_notes: "Class Notes",
  assignments: "Assignments",
  syllabus_topics: "Syllabus",
  important_questions: "Important Qs / PYQs",
  exams: "Examinations",
  opportunities: "Opportunities",
  announcements: "Announcements",
};

type TrashFilter = "all" | "documents" | ContentEntityType;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDeletedDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function TrashManager({
  initialItems,
  branchLabels,
  semesterLabels,
  subjectLabels,
  migrationMissing = false,
}: {
  initialItems: DeletedItem[];
  branchLabels: Record<string, string>;
  semesterLabels: Record<string, string>;
  subjectLabels: Record<string, string>;
  migrationMissing?: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<DeletedItem[]>(initialItems);
  const [filter, setFilter] = useState<TrashFilter>("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<DeletedItem | null>(null);
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const lockRef = useRef(false);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "documents") {
        if (item.item_kind !== "document") return false;
      } else if (filter !== "all") {
        if (item.entity_type !== filter) return false;
      }
      if (!q) return true;
      const haystack = [
        item.title,
        item.subtitle ?? "",
        ENTITY_LABELS[item.entity_type] ?? "",
        item.deleted_by_email ?? "",
        item.subject_id ? (subjectLabels[item.subject_id] ?? "") : "",
        ...(item.documents_data ?? []).map((d) => d.file_name),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, filter, query, subjectLabels]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: items.length, documents: 0 };
    for (const item of items) {
      if (item.item_kind === "document") map.documents += 1;
      map[item.entity_type] = (map[item.entity_type] ?? 0) + 1;
    }
    return map;
  }, [items]);

  const handleRestore = async (item: DeletedItem) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await restoreDeletedItemAction(item.id);
      if (res.ok) {
        setItems((prev) => prev.filter((x) => x.id !== item.id));
        setFeedback({ type: "ok", text: res.message });
        router.refresh();
      } else {
        setFeedback({ type: "err", text: res.message });
      }
    } catch {
      setFeedback({ type: "err", text: "Unexpected error while recovering item." });
    } finally {
      lockRef.current = false;
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async () => {
    if (!confirmDeleteItem || lockRef.current) return;
    const target = confirmDeleteItem;
    lockRef.current = true;
    setBusyId(target.id);
    setFeedback(null);
    try {
      const res = await permanentlyDeleteItemAction(target.id);
      if (res.ok) {
        setItems((prev) => prev.filter((x) => x.id !== target.id));
        setConfirmDeleteItem(null);
        setFeedback({ type: "ok", text: res.message });
        router.refresh();
      } else {
        setConfirmDeleteItem(null);
        setFeedback({ type: "err", text: res.message });
      }
    } catch {
      setConfirmDeleteItem(null);
      setFeedback({ type: "err", text: "Unexpected error while permanently deleting item." });
    } finally {
      lockRef.current = false;
      setBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (lockRef.current) return;
    lockRef.current = true;
    setEmptying(true);
    setFeedback(null);
    try {
      const res = await emptyTrashAction();
      if (res.ok) {
        setItems([]);
        setConfirmEmptyOpen(false);
        setFeedback({ type: "ok", text: res.message });
        router.refresh();
      } else {
        setConfirmEmptyOpen(false);
        setFeedback({ type: "err", text: res.message });
      }
    } catch {
      setConfirmEmptyOpen(false);
      setFeedback({ type: "err", text: "Unexpected error while emptying Recently Deleted." });
    } finally {
      lockRef.current = false;
      setEmptying(false);
    }
  };

  if (migrationMissing) {
    return (
      <div
        role="alert"
        className="surface-card flex items-start gap-3 p-5 text-sm"
        style={{
          borderColor: "color-mix(in srgb, var(--status-warn) 35%, var(--border))",
          backgroundColor: "var(--status-warn-bg)",
          color: "var(--status-warn)",
        }}
      >
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="space-y-1">
          <p className="font-semibold">Database setup required for Recently Deleted</p>
          <p className="text-xs leading-relaxed">
            Run <code className="font-mono font-semibold">supabase/migrations/026_recently_deleted_items.sql</code>{" "}
            in your Supabase SQL Editor once to enable the Recently Deleted archive table.
          </p>
        </div>
      </div>
    );
  }

  const filterOptions: { key: TrashFilter; label: string }[] = [
    { key: "all", label: `All (${counts.all ?? 0})` },
    { key: "documents", label: `Removed PDFs (${counts.documents ?? 0})` },
    ...(Object.keys(ENTITY_LABELS) as ContentEntityType[])
      .filter((k) => (counts[k] ?? 0) > 0)
      .map((k) => ({ key: k, label: `${ENTITY_LABELS[k]} (${counts[k]})` })),
  ];

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className="rounded-xl border px-4 py-3 text-sm"
          style={
            feedback.type === "ok"
              ? {
                  backgroundColor: "var(--status-success-bg)",
                  borderColor: "color-mix(in srgb, var(--status-success) 35%, transparent)",
                  color: "var(--status-success)",
                }
              : {
                  backgroundColor: "var(--status-danger-bg)",
                  borderColor: "color-mix(in srgb, var(--status-danger) 35%, transparent)",
                  color: "var(--status-danger)",
                }
          }
        >
          {feedback.text}
        </div>
      )}

      {/* Search + Empty Trash Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--fg-muted)" }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search deleted notes, PDFs, classes..."
            className="field-input w-full pl-9 text-sm"
          />
        </div>

        {items.length > 0 && (
          <button
            type="button"
            disabled={emptying || busyId !== null}
            onClick={() => setConfirmEmptyOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--status-danger-bg)] disabled:opacity-50"
            style={{
              borderColor: "color-mix(in srgb, var(--status-danger) 40%, var(--border))",
              color: "var(--status-danger)",
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Empty Recently Deleted ({items.length})
          </button>
        )}
      </div>

      {/* Category Filter Pills */}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {filterOptions.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className="rounded-full border px-3 py-1 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : "var(--surface)",
                  borderColor: active ? "var(--accent-border)" : "var(--border)",
                  color: active ? "var(--accent)" : "var(--fg-muted)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="surface-card p-10 text-center">
          <Trash2
            className="mx-auto h-8 w-8 opacity-50"
            style={{ color: "var(--fg-muted)" }}
          />
          <p className="mt-3 text-sm font-medium">
            {items.length === 0
              ? "Recently Deleted is empty"
              : "No deleted items match your current filter"}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            {items.length === 0
              ? "When you delete any class update, note, assignment, PDF attachment, exam, or announcement, it will appear here so you can recover it or delete it permanently."
              : "Try clearing the search box or switching back to All."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isBusy = busyId === item.id || emptying;
            const docs = Array.isArray(item.documents_data) ? item.documents_data : [];
            const branchTags =
              item.branch_ids && item.branch_ids.length > 0
                ? item.branch_ids.map((id) => branchLabels[id]).filter(Boolean)
                : item.branch_id && branchLabels[item.branch_id]
                  ? [branchLabels[item.branch_id]]
                  : [];
            const semTag = item.semester_id ? semesterLabels[item.semester_id] : null;
            const subjectTag = item.subject_id ? subjectLabels[item.subject_id] : null;

            return (
              <div
                key={item.id}
                className="surface-card flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="accent">{ENTITY_LABELS[item.entity_type]}</Badge>
                    {item.item_kind === "document" && (
                      <Badge tone="warn">
                        <FileText className="mr-1 inline h-3 w-3" />
                        PDF / File Attachment
                      </Badge>
                    )}
                    {subjectTag && <Badge tone="neutral">{subjectTag}</Badge>}
                    {branchTags.map((b) => (
                      <Badge key={b} tone="neutral">
                        {b}
                      </Badge>
                    ))}
                    {semTag && <Badge tone="neutral">{semTag}</Badge>}
                  </div>

                  <p className="text-sm font-semibold break-words">{item.title}</p>

                  {item.subtitle && (
                    <p className="text-xs break-words" style={{ color: "var(--fg-muted)" }}>
                      {item.subtitle}
                    </p>
                  )}

                  {docs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {docs.map((doc) => (
                        <span
                          key={doc.id}
                          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px]"
                          style={{
                            backgroundColor: "var(--surface-muted)",
                            borderColor: "var(--border)",
                            color: "var(--fg-muted)",
                          }}
                        >
                          <Paperclip className="h-3 w-3 shrink-0" />
                          <span className="max-w-[220px] truncate">{doc.file_name}</span>
                          {doc.size_bytes > 0 && (
                            <span className="font-mono text-[10px]">
                              ({formatBytes(doc.size_bytes)})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                    Deleted {formatDeletedDate(item.deleted_at)}
                    {item.deleted_by_email ? ` · by ${item.deleted_by_email}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-stretch">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleRestore(item)}
                    className="btn-primary flex-1 justify-center px-3 py-1.5 text-xs sm:flex-none"
                  >
                    {busyId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    Recover
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setConfirmDeleteItem(item)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--status-danger-bg)] disabled:opacity-50 sm:flex-none"
                    style={{
                      borderColor: "color-mix(in srgb, var(--status-danger) 40%, var(--border))",
                      color: "var(--status-danger)",
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete forever
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm Permanent Delete Single Item */}
      <ModalDialog
        open={Boolean(confirmDeleteItem)}
        onClose={() => {
          if (busyId === null) setConfirmDeleteItem(null);
        }}
        title="Delete permanently?"
        description="This will permanently remove the item and any attached PDFs from storage. You will not be able to recover it."
      >
        <div className="space-y-4">
          {confirmDeleteItem && (
            <div
              className="rounded-lg border p-3 text-xs"
              style={{
                backgroundColor: "var(--surface-muted)",
                borderColor: "var(--border)",
              }}
            >
              <p className="font-semibold">{confirmDeleteItem.title}</p>
              <p className="mt-0.5" style={{ color: "var(--fg-muted)" }}>
                {ENTITY_LABELS[confirmDeleteItem.entity_type]}
                {confirmDeleteItem.documents_data?.length
                  ? ` · ${confirmDeleteItem.documents_data.length} file(s) will be removed from storage`
                  : ""}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => setConfirmDeleteItem(null)}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyId !== null}
              onClick={handlePermanentDelete}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-50"
              style={{ backgroundColor: "var(--status-danger)" }}
            >
              {busyId !== null && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete forever
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Confirm Empty All Trash */}
      <ModalDialog
        open={confirmEmptyOpen}
        onClose={() => {
          if (!emptying) setConfirmEmptyOpen(false);
        }}
        title="Empty Recently Deleted?"
        description={`This will permanently delete all ${items.length} item${items.length === 1 ? "" : "s"} and their attached files from storage. This cannot be undone.`}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={emptying}
            onClick={() => setConfirmEmptyOpen(false)}
            className="btn-secondary text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={emptying}
            onClick={handleEmptyTrash}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-50"
            style={{ backgroundColor: "var(--status-danger)" }}
          >
            {emptying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Empty all ({items.length})
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
