"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, FileText, Loader2, Pencil, Send, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DraftEditModal } from "@/components/admin/draft-edit-modal";
import {
  clearReviewedSubmissionsAction,
  deleteDraftAction,
  submitDraftAction,
} from "@/lib/actions/admin";
import { ENTITY_LABELS } from "@/lib/constants";
import { formatShortDate } from "@/lib/utils";
import type {
  AcademicSession,
  AdminRole,
  Branch,
  PendingEdit,
  Semester,
  Subject,
} from "@/types/database";

export function SubmissionsList({
  edits,
  totalApprovedCount,
  totalRejectedCount,
  role,
  userId,
  branches,
  semesters,
  sessions,
  subjects,
  allowedScope,
}: {
  edits: PendingEdit[];
  totalApprovedCount?: number;
  totalRejectedCount?: number;
  role: AdminRole;
  userId: string;
  branches: Branch[];
  semesters: Semester[];
  sessions: AcademicSession[];
  subjects: Subject[];
  allowedScope?: {
    branchIds: string[] | null;
    semesterIds: string[] | null;
    subjectIds: string[] | null;
  };
}) {
  const router = useRouter();
  const [busyById, setBusyById] = useState<Record<string, boolean>>({});
  const inFlightRef = useRef<Set<string>>(new Set());
  const clearingRef = useRef(false);
  const [clearingMode, setClearingMode] = useState<"approved" | "rejected" | "all_reviewed" | null>(null);
  const [editing, setEditing] = useState<PendingEdit | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const anyBusy = Object.keys(busyById).length > 0;

  if (edits.length === 0) {
    return (
      <div className="surface-card px-6 py-12 text-center">
        <p className="text-sm font-medium">No submissions yet.</p>
        <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
          Drafts, pending reviews, approved updates, and rejected items appear here.
        </p>
      </div>
    );
  }

  const approvedCount =
    totalApprovedCount ?? edits.filter((e) => e.status === "approved").length;
  const rejectedCount =
    totalRejectedCount ?? edits.filter((e) => e.status === "rejected").length;
  const reviewedCount = approvedCount + rejectedCount;

  const handleBulkClear = async (mode: "approved" | "rejected" | "all_reviewed") => {
    if (clearingRef.current || inFlightRef.current.size > 0) return;
    const label =
      mode === "approved"
        ? `${approvedCount} approved submission${approvedCount === 1 ? "" : "s"}`
        : mode === "rejected"
          ? `${rejectedCount} rejected submission${rejectedCount === 1 ? "" : "s"}`
          : `${reviewedCount} reviewed (approved & rejected) submission${reviewedCount === 1 ? "" : "s"}`;
    if (
      !confirm(
        `Remove ${label} from your history? Live published posts on the website will NOT be affected.`
      )
    ) {
      return;
    }

    clearingRef.current = true;
    setClearingMode(mode);
    setFeedback(null);
    try {
      const res = await clearReviewedSubmissionsAction(mode);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      router.refresh();
    } catch {
      setFeedback({ tone: "danger", text: "Network error while clearing submissions. Please try again." });
    } finally {
      clearingRef.current = false;
      setClearingMode(null);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role={feedback.tone === "danger" ? "alert" : "status"}
          className="rounded-lg border px-4 py-2.5 text-sm font-medium"
          style={{
            backgroundColor:
              feedback.tone === "success" ? "var(--status-success-bg)" : "var(--status-danger-bg)",
            borderColor: "var(--border)",
            color:
              feedback.tone === "success" ? "var(--status-success)" : "var(--status-danger)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {reviewedCount > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            <strong style={{ color: "var(--fg)" }}>{reviewedCount}</strong> reviewed{" "}
            {reviewedCount === 1 ? "entry" : "entries"} in history (removing only clears this list;
            live posts stay published).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {approvedCount > 0 && (
              <button
                type="button"
                disabled={clearingMode !== null || anyBusy}
                onClick={() => void handleBulkClear("approved")}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                {clearingMode === "approved" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Clear Approved ({approvedCount})
              </button>
            )}
            {rejectedCount > 0 && (
              <button
                type="button"
                disabled={clearingMode !== null || anyBusy}
                onClick={() => void handleBulkClear("rejected")}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                {clearingMode === "rejected" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Clear Rejected ({rejectedCount})
              </button>
            )}
            {rejectedCount > 0 && approvedCount > 0 && (
              <button
                type="button"
                disabled={clearingMode !== null || anyBusy}
                onClick={() => void handleBulkClear("all_reviewed")}
                className="btn-danger px-2.5 py-1 text-xs"
              >
                {clearingMode === "all_reviewed" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Clear All Reviewed ({reviewedCount})
              </button>
            )}
          </div>
        </div>
      )}

      <div className="surface-card divide-y divide-[var(--border)]" style={{ borderColor: "var(--border)" }}>
        {edits.map((edit) => {
          const tone =
            edit.status === "approved"
              ? "success"
              : edit.status === "rejected"
                ? "danger"
                : edit.status === "pending" || edit.status === "processing"
                  ? "warn"
                  : "neutral";
          const canEdit =
            (edit.status === "draft" || edit.status === "rejected") &&
            edit.action !== "delete";
          const canDelete =
            edit.status === "draft" ||
            edit.status === "approved" ||
            edit.status === "rejected";

          return (
            <div key={edit.id} className="space-y-2 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={tone}>{edit.status.toUpperCase()}</Badge>
                  <Badge tone="neutral">{edit.action}</Badge>
                  <Badge tone="neutral">{ENTITY_LABELS[edit.entity_type]}</Badge>
                  {edit.subject?.short_name && (
                    <Badge tone="accent">{edit.subject.short_name}</Badge>
                  )}
                  <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                    {formatShortDate(edit.updated_at)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canEdit && (
                    <button
                      type="button"
                      disabled={Boolean(busyById[edit.id]) || clearingMode !== null}
                      onClick={() => {
                        setFeedback(null);
                        setEditing(edit);
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}
                  {(edit.status === "draft" || edit.status === "rejected") && (
                    <button
                      type="button"
                      disabled={Boolean(busyById[edit.id]) || clearingMode !== null}
                      onClick={async () => {
                        if (inFlightRef.current.has(edit.id) || clearingRef.current) return;
                        inFlightRef.current.add(edit.id);
                        setBusyById((prev) => ({ ...prev, [edit.id]: true }));
                        setFeedback(null);
                        try {
                          const res = await submitDraftAction(edit.id);
                          setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                          router.refresh();
                        } catch {
                          setFeedback({ tone: "danger", text: "Network error while submitting. Please try again." });
                        } finally {
                          inFlightRef.current.delete(edit.id);
                          setBusyById((prev) => {
                            const next = { ...prev };
                            delete next[edit.id];
                            return next;
                          });
                        }
                      }}
                      className="btn-primary px-2.5 py-1 text-xs"
                    >
                      {busyById[edit.id] ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      {edit.status === "rejected" ? "Resubmit" : "Submit"}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      disabled={Boolean(busyById[edit.id]) || clearingMode !== null}
                      onClick={async () => {
                        if (inFlightRef.current.has(edit.id) || clearingRef.current) return;
                        if (
                          !window.confirm(
                            edit.status === "draft"
                              ? "Delete this draft permanently?"
                              : "Remove this entry from your submission history? Live published posts will not be affected."
                          )
                        ) {
                          return;
                        }
                        inFlightRef.current.add(edit.id);
                        setBusyById((prev) => ({ ...prev, [edit.id]: true }));
                        setFeedback(null);
                        try {
                          const res = await deleteDraftAction(edit.id);
                          setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                          router.refresh();
                        } catch {
                          setFeedback({ tone: "danger", text: "Network error while deleting. Please try again." });
                        } finally {
                          inFlightRef.current.delete(edit.id);
                          setBusyById((prev) => {
                            const next = { ...prev };
                            delete next[edit.id];
                            return next;
                          });
                        }
                      }}
                      className="btn-danger px-2.5 py-1 text-xs"
                    >
                      {busyById[edit.id] ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Delete
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm font-medium">
                {edit.summary_note ||
                  String(edit.payload?.title ?? edit.payload?.topic_title ?? edit.payload?.question_text ?? "Update")}
              </p>

              {Array.isArray(edit.pending_files) && edit.pending_files.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {edit.pending_files.map((file) => {
                    const canPreview =
                      file.bucket === "pending-docs" && edit.status !== "approved";
                    return canPreview ? (
                      <a
                        key={file.storage_path}
                        href={`/api/admin/pending-pdf?path=${encodeURIComponent(file.storage_path)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--surface-muted)]"
                        style={{ borderColor: "var(--border)", color: "var(--accent)" }}
                      >
                        <Eye className="h-3 w-3 shrink-0" />
                        <span className="max-w-[200px] truncate">{file.file_name}</span>
                      </a>
                    ) : (
                      <span
                        key={file.storage_path}
                        className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]"
                        style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
                      >
                        <FileText className="h-3 w-3 shrink-0" />
                        <span className="max-w-[200px] truncate">{file.file_name}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {edit.review_note && (
                <p
                  className="rounded-lg border px-3 py-2 text-xs"
                  style={{
                    backgroundColor:
                      edit.status === "rejected" ? "var(--status-danger-bg)" : "var(--surface-muted)",
                    borderColor: "var(--border)",
                    color: edit.status === "rejected" ? "var(--status-danger)" : "var(--fg-muted)",
                  }}
                >
                  <strong>Main Admin note:</strong> {edit.review_note}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <DraftEditModal
        edit={editing}
        role={role}
        userId={userId}
        branches={branches}
        semesters={semesters}
        sessions={sessions}
        subjects={subjects}
        allowedScope={allowedScope}
        onClose={() => setEditing(null)}
        onSaved={(message) => setFeedback({ tone: "success", text: message })}
      />
    </div>
  );
}
