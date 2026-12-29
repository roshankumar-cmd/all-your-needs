"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Eye, FileText, Image as ImageIcon, Loader2, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ModalDialog } from "@/components/ui/dialog";
import { approvePendingEditAction, rejectPendingEditAction } from "@/lib/actions/admin";
import { ENTITY_LABELS, isImageMimeType } from "@/lib/constants";
import { formatFileSize, formatShortDate } from "@/lib/utils";
import type { Branch, PendingEdit, PendingFileMeta, Semester, Subject } from "@/types/database";

function formatScopeSummary(
  record: Record<string, unknown>,
  branches: Branch[],
  semesters: Semester[],
  subjects: Subject[]
): string {
  const parts: string[] = [];

  const rawBranchIds = Array.isArray(record.branch_ids)
    ? (record.branch_ids as string[])
    : typeof record.branch_id === "string" && record.branch_id
      ? [record.branch_id]
      : [];
  const branchText =
    rawBranchIds.length > 0
      ? rawBranchIds
          .map((id) => branches.find((b) => b.id === id)?.short_label ?? id.slice(0, 8))
          .join(" · ")
      : "All branches";
  parts.push(branchText);

  if (typeof record.semester_id === "string" && record.semester_id) {
    const sem = semesters.find((s) => s.id === record.semester_id);
    parts.push(sem?.label ?? record.semester_id.slice(0, 8));
  } else {
    parts.push("All semesters");
  }

  if (typeof record.subject_id === "string" && record.subject_id) {
    const subj = subjects.find((s) => s.id === record.subject_id);
    parts.push(subj?.short_name ?? record.subject_id.slice(0, 8));
  }

  return parts.join(" / ");
}

function hasScopeChange(
  live: Record<string, unknown> | null,
  proposed: Record<string, unknown>
): boolean {
  if (!live) return false;
  const normArr = (v: unknown, single: unknown) => {
    if (Array.isArray(v) && v.length > 0) return [...new Set(v as string[])].sort().join(",");
    if (typeof single === "string" && single) return single;
    return "";
  };
  const liveBranches = normArr(live.branch_ids, live.branch_id);
  const propBranches = normArr(proposed.branch_ids, proposed.branch_id);
  if (liveBranches !== propBranches) return true;
  if ((live.semester_id ?? null) !== (proposed.semester_id ?? null)) return true;
  if ((live.subject_id ?? null) !== (proposed.subject_id ?? null)) return true;
  if ((live.session_id ?? null) !== (proposed.session_id ?? null)) return true;
  return false;
}

export function ApprovalsQueue({
  edits,
  liveMap,
  branches = [],
  semesters = [],
  subjects = [],
}: {
  edits: PendingEdit[];
  liveMap: Record<string, Record<string, unknown>>;
  branches?: Branch[];
  semesters?: Semester[];
  subjects?: Subject[];
}) {
  const router = useRouter();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyById, setBusyById] = useState<Record<string, "approve" | "reject">>({});
  const inFlightRef = useRef<Set<string>>(new Set());
  const [previewPdf, setPreviewPdf] = useState<PendingFileMeta | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const clearBusy = (editId: string) => {
    inFlightRef.current.delete(editId);
    setBusyById((prev) => {
      if (!(editId in prev)) return prev;
      const next = { ...prev };
      delete next[editId];
      return next;
    });
  };

  const handleApprove = async (edit: PendingEdit) => {
    if (inFlightRef.current.has(edit.id)) return;
    if (
      edit.action === "delete" &&
      !window.confirm(
        "Approve permanent deletion of this live record and its attachments? This cannot be undone."
      )
    ) {
      return;
    }
    inFlightRef.current.add(edit.id);
    setBusyById((prev) => ({ ...prev, [edit.id]: "approve" }));
    setFeedback(null);
    try {
      const res = await approvePendingEditAction(edit.id, notes[edit.id]);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      router.refresh();
    } catch {
      setFeedback({ tone: "danger", text: "Network error while approving. Please try again." });
    } finally {
      clearBusy(edit.id);
    }
  };

  const handleReject = async (edit: PendingEdit) => {
    if (inFlightRef.current.has(edit.id)) return;
    inFlightRef.current.add(edit.id);
    setBusyById((prev) => ({ ...prev, [edit.id]: "reject" }));
    setFeedback(null);
    try {
      const res = await rejectPendingEditAction(edit.id, notes[edit.id] ?? "");
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      router.refresh();
    } catch {
      setFeedback({ tone: "danger", text: "Network error while rejecting. Please try again." });
    } finally {
      clearBusy(edit.id);
    }
  };

  if (edits.length === 0) {
    return (
      <div className="surface-card px-6 py-12 text-center">
        <p className="text-sm font-medium">Approval queue is clear.</p>
        <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
          Any new submissions or edits from sub-admins will appear here for review.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role={feedback.tone === "danger" ? "alert" : "status"}
          className="rounded-lg border px-4 py-2.5 text-sm font-medium"
          style={{
            backgroundColor:
              feedback.tone === "success" ? "var(--status-success-bg)" : "var(--status-danger-bg)",
            borderColor:
              feedback.tone === "success"
                ? "color-mix(in srgb, var(--status-success) 25%, transparent)"
                : "color-mix(in srgb, var(--status-danger) 25%, transparent)",
            color:
              feedback.tone === "success" ? "var(--status-success)" : "var(--status-danger)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {edits.map((edit) => {
        const currentLive = edit.target_id ? liveMap[edit.target_id] ?? null : null;
        const payload = edit.payload ?? {};
        const pendingFiles = edit.pending_files ?? [];
        const hiddenKeys = new Set([
          "session_id",
          "semester_id",
          "branch_id",
          "branch_ids",
          "subject_id",
        ]);
        const displayKeys = Object.keys(payload).filter((k) => !hiddenKeys.has(k));
        const liveDeleteKeys = currentLive
          ? Object.keys(currentLive).filter(
              (k) =>
                !hiddenKeys.has(k) &&
                k !== "id" &&
                k !== "created_at" &&
                k !== "updated_at" &&
                k !== "published_by" &&
                k !== "approved_by" &&
                k !== "sort_order"
            )
          : [];
        const scopeChanged = edit.action === "update" && hasScopeChange(currentLive, payload);
        const branchLabel =
          Array.isArray(edit.branch_ids) && edit.branch_ids.length > 0
            ? edit.branch_ids
                .map((id) => branches.find((b) => b.id === id)?.short_label)
                .filter(Boolean)
                .join(" · ") || "Selected branches"
            : edit.branch?.short_label ?? "All branches";

        return (
          <article key={edit.id} className="surface-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={edit.action === "delete" ? "danger" : edit.action === "update" ? "warn" : "accent"}>
                    {edit.action.toUpperCase()}
                  </Badge>
                  {edit.status === "processing" && (
                    <Badge tone="warn">PROCESSING (RETRY AFTER 5M IF STALLED)</Badge>
                  )}
                  <Badge tone="neutral">{ENTITY_LABELS[edit.entity_type]}</Badge>
                  {edit.subject?.short_name && (
                    <Badge tone="neutral">{edit.subject.short_name}</Badge>
                  )}
                  <Badge tone="neutral">{branchLabel}</Badge>
                  {edit.semester?.label && <Badge tone="neutral">{edit.semester.label}</Badge>}
                </div>
                <p className="mt-2 text-xs" style={{ color: "var(--fg-muted)" }}>
                  Submitted by{" "}
                  <strong style={{ color: "var(--fg)" }}>
                    {edit.submitter?.full_name ?? "Sub-Admin"}
                  </strong>{" "}
                  ({edit.submitter?.email ?? ""}) · {formatShortDate(edit.submitted_at ?? edit.created_at)}
                </p>
                {edit.summary_note && (
                  <p className="mt-1 text-sm font-medium">{edit.summary_note}</p>
                )}
              </div>
            </div>

            {scopeChanged && currentLive && (
              <div
                className="mt-3 rounded-lg border px-3.5 py-2.5 text-xs"
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
                  color: "var(--status-warn)",
                }}
              >
                <p className="font-semibold">Scope change detected:</p>
                <p className="mt-0.5">
                  <strong>Current:</strong> {formatScopeSummary(currentLive, branches, semesters, subjects)}
                  {" → "}
                  <strong>Proposed:</strong> {formatScopeSummary(payload, branches, semesters, subjects)}
                </p>
              </div>
            )}

            {edit.action === "delete" ? (
              <div
                className="mt-4 space-y-2.5 rounded-lg border p-3.5 text-sm"
                style={{
                  backgroundColor: "var(--status-danger-bg)",
                  borderColor: "color-mix(in srgb, var(--status-danger) 25%, transparent)",
                  color: "var(--status-danger)",
                }}
              >
                <p>
                  Sub-admin requests deleting the live record:{" "}
                  <strong>
                    {String(
                      currentLive?.title ??
                        currentLive?.topic_title ??
                        currentLive?.question_text ??
                        payload._delete_label ??
                        edit.target_id
                    )}
                  </strong>
                </p>
                {currentLive ? (
                  <div
                    className="rounded-md border p-3 text-xs"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                      color: "var(--fg)",
                    }}
                  >
                    <p className="mb-1.5 font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
                      Live Record Details · {formatScopeSummary(currentLive, branches, semesters, subjects)}
                    </p>
                    <dl className="space-y-1">
                      {liveDeleteKeys.map((key) => (
                        <div key={key}>
                          <dt className="font-mono text-[10px] uppercase" style={{ color: "var(--fg-muted)" }}>
                            {key.replace(/_/g, " ")}
                          </dt>
                          <dd className="whitespace-pre-wrap break-words">
                            {typeof currentLive[key] === "object" && currentLive[key] !== null
                              ? JSON.stringify(currentLive[key])
                              : String(currentLive[key] ?? "—")}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : (
                  <p className="text-xs opacity-85">
                    Note: The live record could not be found (it may already have been deleted).
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {currentLive && (
                  <div
                    className="rounded-lg border p-3.5 text-xs"
                    style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
                  >
                    <p className="mb-2 font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
                      Currently Live
                    </p>
                    <dl className="space-y-1.5">
                      {displayKeys.map((key) => (
                        <div key={key}>
                          <dt className="font-mono text-[10px] uppercase" style={{ color: "var(--fg-muted)" }}>
                            {key.replace(/_/g, " ")}
                          </dt>
                          <dd className="whitespace-pre-wrap break-words">
                            {typeof currentLive[key] === "object" && currentLive[key] !== null
                              ? JSON.stringify(currentLive[key])
                              : String(currentLive[key] ?? "—")}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                <div
                  className={`rounded-lg border p-3.5 text-xs ${currentLive ? "" : "lg:col-span-2"}`}
                  style={{ backgroundColor: "var(--accent-soft)", borderColor: "var(--accent-border)" }}
                >
                  <p className="mb-2 font-semibold tracking-wider uppercase" style={{ color: "var(--accent)" }}>
                    Proposed Content
                  </p>
                  <dl className="space-y-1.5">
                    {displayKeys.map((key) => (
                      <div key={key}>
                        <dt className="font-mono text-[10px] uppercase" style={{ color: "var(--fg-muted)" }}>
                          {key.replace(/_/g, " ")}
                        </dt>
                        <dd className="whitespace-pre-wrap break-words">
                          {typeof payload[key] === "object" && payload[key] !== null
                            ? JSON.stringify(payload[key])
                            : String(payload[key] ?? "—")}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            )}

            {pendingFiles.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {pendingFiles.map((file) => (
                  <button
                    key={file.storage_path}
                    type="button"
                    onClick={() => setPreviewPdf(file)}
                    className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-[var(--surface-muted)]"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {isImageMimeType(file.mime_type) ? (
                      <ImageIcon className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                    ) : (
                      <FileText className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                    )}
                    <span>{file.file_name}</span>
                    <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                      {formatFileSize(file.size_bytes)}
                    </span>
                    <Eye className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                  </button>
                ))}
              </div>
            )}

            {edit.removed_document_ids?.length > 0 && (
              <p className="mt-3 text-xs font-medium" style={{ color: "var(--status-danger)" }}>
                Will remove {edit.removed_document_ids.length} existing live PDF(s) upon approval.
              </p>
            )}

            <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center" style={{ borderColor: "var(--border)" }}>
              <input
                type="text"
                value={notes[edit.id] ?? ""}
                onChange={(e) => setNotes((prev) => ({ ...prev, [edit.id]: e.target.value }))}
                placeholder="Optional review note (shown to sub-admin if rejected)"
                aria-label="Review note"
                className="field-input flex-1 text-sm"
              />
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyById[edit.id]) || edit.status === "processing"}
                  title={
                    edit.status === "processing"
                      ? "Cannot reject while processing — retry approval if stalled (>5 min)."
                      : undefined
                  }
                  onClick={() => handleReject(edit)}
                  className="btn-danger"
                >
                  {busyById[edit.id] === "reject" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <X className="h-4 w-4" />
                  )}
                  Reject
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyById[edit.id])}
                  onClick={() => handleApprove(edit)}
                  className={edit.action === "delete" ? "btn-danger" : "btn-primary"}
                >
                  {busyById[edit.id] === "approve" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : edit.action === "delete" ? (
                    <Trash2 className="h-4 w-4" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {edit.action === "delete" ? "Approve & Delete" : "Approve & Publish"}
                </button>
              </div>
            </div>
          </article>
        );
      })}

      <ModalDialog
        open={Boolean(previewPdf)}
        onClose={() => setPreviewPdf(null)}
        title={previewPdf?.file_name ?? "Pending Attachment Preview"}
        description="Private preview — accessible only to admins until approved."
        maxWidthClass="max-w-4xl"
      >
        {previewPdf &&
          (isImageMimeType(previewPdf.mime_type) ? (
            <div
              className="flex justify-center rounded-lg border p-2"
              style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/admin/pending-pdf?path=${encodeURIComponent(previewPdf.storage_path)}`}
                alt={previewPdf.file_name}
                className="max-h-[70vh] w-auto rounded object-contain"
              />
            </div>
          ) : (
            <iframe
              src={`/api/admin/pending-pdf?path=${encodeURIComponent(previewPdf.storage_path)}`}
              title={previewPdf.file_name}
              className="h-[68vh] w-full rounded-lg border"
              style={{ borderColor: "var(--border)" }}
            />
          ))}
      </ModalDialog>
    </div>
  );
}

