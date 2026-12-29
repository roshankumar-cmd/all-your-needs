"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ModalDialog } from "@/components/ui/dialog";
import { PdfUploader } from "@/components/admin/pdf-uploader";
import { saveContentAction } from "@/lib/actions/admin";
import {
  ENTITY_LABELS,
  EXAM_TYPE_LABELS,
  OPPORTUNITY_TYPE_LABELS,
} from "@/lib/constants";
import { toISTDateInput, toISTDateTimeInput } from "@/lib/utils";
import type {
  AcademicSession,
  AdminRole,
  Branch,
  ContentEntityType,
  PendingEdit,
  PendingFileMeta,
  Semester,
  Subject,
} from "@/types/database";

const SUPPORTS_FILES: Record<ContentEntityType, boolean> = {
  daily_updates: false,
  class_notes: true,
  assignments: true,
  syllabus_topics: false,
  important_questions: true,
  exams: true,
  opportunities: true,
  announcements: true,
};

export function DraftEditModal({
  edit,
  role,
  userId,
  branches,
  semesters,
  sessions,
  subjects,
  allowedScope,
  onClose,
  onSaved,
}: {
  edit: PendingEdit | null;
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
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const router = useRouter();
  const isMain = role === "main_admin";
  const selectableBranches = allowedScope?.branchIds
    ? branches.filter((b) => allowedScope.branchIds!.includes(b.id))
    : branches;
  const selectableSemesters = allowedScope?.semesterIds
    ? semesters.filter((s) => allowedScope.semesterIds!.includes(s.id))
    : semesters;
  const selectableSubjects = allowedScope?.subjectIds
    ? subjects.filter((s) => allowedScope.subjectIds!.includes(s.id))
    : subjects;
  const selectableBranchIds = selectableBranches.map((b) => b.id);

  const [formState, setFormState] = useState<Record<string, any>>({});
  const [uploadedFiles, setUploadedFiles] = useState<PendingFileMeta[]>([]);
  const [removedDocumentIds, setRemovedDocumentIds] = useState<string[]>([]);
  const [summaryNote, setSummaryNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!edit) return;
    const p = (edit.payload ?? {}) as Record<string, any>;
    const existingBranchIds: string[] =
      Array.isArray(edit.branch_ids) && edit.branch_ids.length > 0
        ? edit.branch_ids
        : Array.isArray(p.branch_ids) && p.branch_ids.length > 0
          ? p.branch_ids
          : edit.branch_id
            ? [edit.branch_id]
            : selectableBranchIds;
    const extLinksText = Array.isArray(p.external_links)
      ? p.external_links
          .map((l: { label?: string; url?: string }) => `${l.label ?? ""} | ${l.url ?? ""}`)
          .join("\n")
      : "";

    setFormState({
      ...p,
      session_id: edit.session_id,
      semester_id: edit.semester_id ?? "",
      branch_id: edit.branch_id ?? "",
      branch_ids: existingBranchIds,
      subject_id: edit.subject_id ?? "",
      due_at: toISTDateInput(p.due_at as string | null | undefined),
      registration_deadline: toISTDateTimeInput(
        p.registration_deadline as string | null | undefined
      ),
      external_links_text: extLinksText,
      is_chapter_complete: Boolean(p.is_chapter_complete),
      chapter_status: (p.chapter_status as string | null | undefined) ?? "ongoing",
    });
    setUploadedFiles(Array.isArray(edit.pending_files) ? edit.pending_files : []);
    setRemovedDocumentIds(
      Array.isArray(edit.removed_document_ids) ? edit.removed_document_ids : []
    );
    setSummaryNote(edit.summary_note ?? "");
    setUploadingFiles(false);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit]);

  if (!edit) return null;

  const entityType = edit.entity_type;
  const isGlobalEntity = entityType === "opportunities" || entityType === "announcements";

  const updateField = (key: string, value: any) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const toggleFormBranch = (branchId: string) => {
    setFormState((prev) => {
      const current: string[] = Array.isArray(prev.branch_ids) ? prev.branch_ids : [];
      const next = current.includes(branchId)
        ? current.filter((id) => id !== branchId)
        : [...current, branchId];
      return { ...prev, branch_ids: next };
    });
  };

  const handleSave = async (submitMode: "draft" | "pending" | "publish") => {
    if (savingRef.current || uploadingFiles) return;
    const selectedBranches: string[] = Array.isArray(formState.branch_ids)
      ? formState.branch_ids
      : [];
    if (selectedBranches.length === 0) {
      setError("Select at least one branch.");
      return;
    }
    if (
      entityType === "class_notes" &&
      Boolean(formState.is_chapter_complete) &&
      String(formState.unit_name ?? "").trim().length < 2
    ) {
      setError("Unit / Chapter name is required for complete chapter notes.");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const payload = { ...formState };
      const isAllSelected =
        branches.length > 0 && selectedBranches.length === branches.length;
      payload.branch_ids = isAllSelected ? null : selectedBranches;
      payload.branch_id =
        !isAllSelected && selectedBranches.length === 1 ? selectedBranches[0] : null;

      if (entityType === "assignments" && typeof payload.due_at === "string") {
        const trimmedDue = payload.due_at.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDue)) {
          payload.due_at = `${trimmedDue}T23:59:59+05:30`;
        }
      }
      if (entityType === "opportunities") {
        if (typeof payload.registration_deadline === "string") {
          const trimmedDeadline = payload.registration_deadline.trim();
          if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmedDeadline)) {
            payload.registration_deadline = `${trimmedDeadline}:00+05:30`;
          }
        }
        const rawLines = String(payload.external_links_text ?? "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        payload.external_links = rawLines.map((line) => {
          const [labelPart, ...urlParts] = line.split("|");
          if (urlParts.length === 0) {
            return { label: "Resource Link", url: labelPart.trim() };
          }
          return { label: labelPart.trim(), url: urlParts.join("|").trim() };
        });
        delete payload.external_links_text;
      }

      const res = await saveContentAction({
        entityType,
        targetId: edit.target_id,
        pendingEditId: edit.id,
        submitMode,
        payload,
        uploadedFiles,
        removedDocumentIds,
        summaryNote,
      });

      if (!res.ok) {
        setError(res.message);
        return;
      }

      onSaved(res.message);
      onClose();
      router.refresh();
    } catch {
      setError("Network error while saving draft. Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={Boolean(edit)}
      preventClose={saving || uploadingFiles}
      onClose={() => {
        if (saving || uploadingFiles) return;
        onClose();
      }}
      title={`Edit ${edit.status === "rejected" ? "Rejected Submission" : "Draft"} — ${ENTITY_LABELS[entityType]}`}
      description={
        edit.status === "rejected" && edit.review_note
          ? `Admin note: ${edit.review_note}`
          : "Update fields or attachments, then save as draft or submit."
      }
      maxWidthClass="max-w-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSave(isMain ? "publish" : "pending");
        }}
        className="space-y-4"
      >
        {error && (
          <p
            role="alert"
            className="rounded-lg border px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: "var(--status-danger-bg)",
              borderColor: "color-mix(in srgb, var(--status-danger) 25%, transparent)",
              color: "var(--status-danger)",
            }}
          >
            {error}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {!isGlobalEntity && (
            <div>
              <label htmlFor="de-subject" className="mb-1 block text-xs font-medium">
                Subject *
              </label>
              <select
                id="de-subject"
                required
                value={formState.subject_id ?? ""}
                onChange={(e) => updateField("subject_id", e.target.value)}
                className="field-input"
              >
                <option value="">Select subject</option>
                {selectableSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.short_name}
                    {s.code ? ` (${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="de-semester" className="mb-1 block text-xs font-medium">
              Semester {isGlobalEntity ? "" : "*"}
            </label>
            <select
              id="de-semester"
              required={!isGlobalEntity}
              value={formState.semester_id ?? ""}
              onChange={(e) => updateField("semester_id", e.target.value)}
              className="field-input"
            >
              {isGlobalEntity && !allowedScope?.semesterIds && <option value="">All semesters</option>}
              {selectableSemesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="sm:col-span-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <legend className="text-xs font-medium">Applies To Branches *</legend>
              <button
                type="button"
                onClick={() => {
                  const current: string[] = Array.isArray(formState.branch_ids)
                    ? formState.branch_ids
                    : [];
                  updateField(
                    "branch_ids",
                    current.length === selectableBranches.length ? [] : selectableBranchIds
                  );
                }}
                className="text-[11px] font-medium hover:underline"
                style={{ color: "var(--accent)" }}
              >
                {(formState.branch_ids?.length ?? 0) === selectableBranches.length
                  ? "Clear all"
                  : "Select all"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectableBranches.map((b) => {
                const selected =
                  Array.isArray(formState.branch_ids) &&
                  formState.branch_ids.includes(b.id);
                return (
                  <label
                    key={b.id}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors"
                    style={{
                      borderColor: selected ? "var(--accent)" : "var(--border-strong)",
                      backgroundColor: selected ? "var(--accent-soft)" : "var(--surface)",
                      color: selected ? "var(--accent)" : "var(--fg)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleFormBranch(b.id)}
                      className="h-3.5 w-3.5"
                    />
                    {b.short_label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="de-session" className="mb-1 block text-xs font-medium">
              Academic Session *
            </label>
            <select
              id="de-session"
              required
              value={formState.session_id ?? ""}
              onChange={(e) => updateField("session_id", e.target.value)}
              className="field-input"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {s.is_current ? " (Current)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {entityType === "daily_updates" && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="de-update-date" className="mb-1 block text-xs font-medium">
                  Class Date *
                </label>
                <input
                  id="de-update-date"
                  type="date"
                  required
                  value={formState.update_date ?? ""}
                  onChange={(e) => updateField("update_date", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-hw-due" className="mb-1 block text-xs font-medium">
                  Homework Due Date
                </label>
                <input
                  id="de-hw-due"
                  type="date"
                  value={formState.homework_due_date ?? ""}
                  onChange={(e) => updateField("homework_due_date", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div>
              <label htmlFor="de-daily-unit-name" className="mb-1 block text-xs font-medium">
                Unit Name (optional)
              </label>
              <input
                id="de-daily-unit-name"
                type="text"
                maxLength={180}
                placeholder="e.g. Matrices & Linear Algebra"
                value={formState.unit_name ?? ""}
                onChange={(e) => updateField("unit_name", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-overview" className="mb-1 block text-xs font-medium">
                Today&apos;s Class Overview
              </label>
              <textarea
                id="de-overview"
                rows={3}
                value={formState.class_overview ?? ""}
                onChange={(e) => updateField("class_overview", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-hw" className="mb-1 block text-xs font-medium">
                Tomorrow&apos;s Homework
              </label>
              <textarea
                id="de-hw"
                rows={3}
                value={formState.homework_text ?? ""}
                onChange={(e) => updateField("homework_text", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-highlights" className="mb-1 block text-xs font-medium">
                Quick Highlight / Notice
              </label>
              <input
                id="de-highlights"
                type="text"
                value={formState.highlights ?? ""}
                onChange={(e) => updateField("highlights", e.target.value)}
                className="field-input"
              />
            </div>
          </>
        )}

        {entityType === "class_notes" && (
          <>
            <div
              className="rounded-xl border p-3"
              style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(formState.is_chapter_complete)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      updateField("is_chapter_complete", checked);
                      if (checked && !formState.chapter_status) {
                        updateField("chapter_status", "ongoing");
                      }
                    }}
                    className="h-4 w-4"
                  />
                  Complete Chapter Notes (compiled chapter PDF)
                </label>
                {Boolean(formState.is_chapter_complete) && (
                  <select
                    aria-label="Chapter completion status"
                    value={formState.chapter_status ?? "ongoing"}
                    onChange={(e) => updateField("chapter_status", e.target.value)}
                    className="field-input w-auto py-1 text-xs"
                  >
                    <option value="ongoing">Ongoing Chapter</option>
                    <option value="completed">Completed Chapter</option>
                  </select>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="de-title" className="mb-1 block text-xs font-medium">
                Note Title *
              </label>
              <input
                id="de-title"
                type="text"
                required
                value={formState.title ?? ""}
                onChange={(e) => updateField("title", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="de-topic-date" className="mb-1 block text-xs font-medium">
                  Lecture Date *
                </label>
                <input
                  id="de-topic-date"
                  type="date"
                  required
                  value={formState.topic_date ?? ""}
                  onChange={(e) => updateField("topic_date", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-unit-name" className="mb-1 block text-xs font-medium">
                  {Boolean(formState.is_chapter_complete) ? "Unit / Chapter Name *" : "Unit Name"}
                </label>
                <input
                  id="de-unit-name"
                  type="text"
                  required={Boolean(formState.is_chapter_complete)}
                  maxLength={180}
                  placeholder="e.g. Atomic Structure"
                  value={formState.unit_name ?? ""}
                  onChange={(e) => updateField("unit_name", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div>
              <label htmlFor="de-summary" className="mb-1 block text-xs font-medium">
                Short Summary
              </label>
              <input
                id="de-summary"
                type="text"
                value={formState.summary ?? ""}
                onChange={(e) => updateField("summary", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-content" className="mb-1 block text-xs font-medium">
                Detailed Notes
              </label>
              <textarea
                id="de-content"
                rows={4}
                value={formState.content_markdown ?? ""}
                onChange={(e) => updateField("content_markdown", e.target.value)}
                className="field-input"
              />
            </div>
          </>
        )}

        {entityType === "assignments" && (
          <>
            <div>
              <label htmlFor="de-atitle" className="mb-1 block text-xs font-medium">
                Assignment Title *
              </label>
              <input
                id="de-atitle"
                type="text"
                required
                value={formState.title ?? ""}
                onChange={(e) => updateField("title", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="de-due" className="mb-1 block text-xs font-medium">
                  Last Date
                </label>
                <input
                  id="de-due"
                  type="date"
                  value={formState.due_at ?? ""}
                  onChange={(e) => updateField("due_at", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-mode" className="mb-1 block text-xs font-medium">
                  Submission Format
                </label>
                <input
                  id="de-mode"
                  type="text"
                  value={formState.submission_mode ?? ""}
                  onChange={(e) => updateField("submission_mode", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-marks" className="mb-1 block text-xs font-medium">
                  Max Marks
                </label>
                <input
                  id="de-marks"
                  type="number"
                  step="0.5"
                  min={0}
                  value={formState.max_marks ?? ""}
                  onChange={(e) => updateField("max_marks", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div>
              <label htmlFor="de-instr" className="mb-1 block text-xs font-medium">
                Professor&apos;s Instructions
              </label>
              <textarea
                id="de-instr"
                rows={3}
                value={formState.professor_instructions ?? ""}
                onChange={(e) => updateField("professor_instructions", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-how" className="mb-1 block text-xs font-medium">
                How to Make the Assignment
              </label>
              <textarea
                id="de-how"
                rows={3}
                value={formState.how_to_make ?? ""}
                onChange={(e) => updateField("how_to_make", e.target.value)}
                className="field-input"
              />
            </div>
          </>
        )}

        {entityType === "syllabus_topics" && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="de-sy-unit" className="mb-1 block text-xs font-medium">
                  Unit No. *
                </label>
                <input
                  id="de-sy-unit"
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={formState.unit_number ?? 1}
                  onChange={(e) => updateField("unit_number", e.target.value)}
                  className="field-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="de-sy-utitle" className="mb-1 block text-xs font-medium">
                  Unit Title *
                </label>
                <input
                  id="de-sy-utitle"
                  type="text"
                  required
                  value={formState.unit_title ?? ""}
                  onChange={(e) => updateField("unit_title", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div>
              <label htmlFor="de-sy-topic" className="mb-1 block text-xs font-medium">
                Topic Title *
              </label>
              <input
                id="de-sy-topic"
                type="text"
                required
                value={formState.topic_title ?? ""}
                onChange={(e) => updateField("topic_title", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="de-sy-status" className="mb-1 block text-xs font-medium">
                  Status *
                </label>
                <select
                  id="de-sy-status"
                  value={formState.status ?? "ongoing"}
                  onChange={(e) => updateField("status", e.target.value)}
                  className="field-input"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="ongoing">Ongoing</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div>
                <label htmlFor="de-sy-order" className="mb-1 block text-xs font-medium">
                  Sort Order
                </label>
                <input
                  id="de-sy-order"
                  type="number"
                  min={0}
                  value={formState.sort_order ?? 0}
                  onChange={(e) => updateField("sort_order", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div>
              <label htmlFor="de-sy-notes" className="mb-1 block text-xs font-medium">
                Notes
              </label>
              <input
                id="de-sy-notes"
                type="text"
                value={formState.notes ?? ""}
                onChange={(e) => updateField("notes", e.target.value)}
                className="field-input"
              />
            </div>
          </>
        )}

        {entityType === "important_questions" && (
          <>
            <div>
              <label htmlFor="de-q-text" className="mb-1 block text-xs font-medium">
                Question Text *
              </label>
              <textarea
                id="de-q-text"
                rows={3}
                required
                value={formState.question_text ?? ""}
                onChange={(e) => updateField("question_text", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="de-q-chapter" className="mb-1 block text-xs font-medium">
                  Chapter Name
                </label>
                <input
                  id="de-q-chapter"
                  type="text"
                  value={formState.chapter_name ?? ""}
                  onChange={(e) => updateField("chapter_name", e.target.value)}
                  placeholder="e.g. Matrices & Determinants"
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-q-marks" className="mb-1 block text-xs font-medium">
                  Marks Weightage
                </label>
                <input
                  id="de-q-marks"
                  type="text"
                  value={formState.marks ?? ""}
                  onChange={(e) => updateField("marks", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm" style={{ borderColor: "var(--border)" }}>
              <input
                type="checkbox"
                checked={Boolean(formState.is_professor_marked)}
                onChange={(e) => updateField("is_professor_marked", e.target.checked)}
                className="h-4 w-4"
              />
              <span className="font-medium">Marked directly by professor</span>
            </label>
            <div>
              <label htmlFor="de-q-pnote" className="mb-1 block text-xs font-medium">
                Professor Note
              </label>
              <input
                id="de-q-pnote"
                type="text"
                value={formState.professor_note ?? ""}
                onChange={(e) => updateField("professor_note", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-q-hint" className="mb-1 block text-xs font-medium">
                Answer Hint / Key Points
              </label>
              <textarea
                id="de-q-hint"
                rows={2}
                value={formState.answer_hint ?? ""}
                onChange={(e) => updateField("answer_hint", e.target.value)}
                className="field-input"
              />
            </div>
          </>
        )}

        {entityType === "exams" && (
          <>
            <div>
              <label htmlFor="de-e-title" className="mb-1 block text-xs font-medium">
                Exam Title *
              </label>
              <input
                id="de-e-title"
                type="text"
                required
                value={formState.title ?? ""}
                onChange={(e) => updateField("title", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="de-e-type" className="mb-1 block text-xs font-medium">
                  Type *
                </label>
                <select
                  id="de-e-type"
                  value={formState.exam_type ?? "mid_sem"}
                  onChange={(e) => updateField("exam_type", e.target.value)}
                  className="field-input"
                >
                  {Object.entries(EXAM_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="de-e-date" className="mb-1 block text-xs font-medium">
                  Exam Date *
                </label>
                <input
                  id="de-e-date"
                  type="date"
                  required
                  value={formState.exam_date ?? ""}
                  onChange={(e) => updateField("exam_date", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="de-e-start" className="mb-1 block text-xs font-medium">
                  Start Time
                </label>
                <input
                  id="de-e-start"
                  type="text"
                  value={formState.start_time ?? ""}
                  onChange={(e) => updateField("start_time", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-e-end" className="mb-1 block text-xs font-medium">
                  End Time
                </label>
                <input
                  id="de-e-end"
                  type="text"
                  value={formState.end_time ?? ""}
                  onChange={(e) => updateField("end_time", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-e-room" className="mb-1 block text-xs font-medium">
                  Room / Venue
                </label>
                <input
                  id="de-e-room"
                  type="text"
                  value={formState.room ?? ""}
                  onChange={(e) => updateField("room", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div>
              <label htmlFor="de-e-scope" className="mb-1 block text-xs font-medium">
                Syllabus Covered
              </label>
              <textarea
                id="de-e-scope"
                rows={2}
                value={formState.syllabus_scope ?? ""}
                onChange={(e) => updateField("syllabus_scope", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-e-instr" className="mb-1 block text-xs font-medium">
                Exam Instructions
              </label>
              <textarea
                id="de-e-instr"
                rows={2}
                value={formState.instructions ?? ""}
                onChange={(e) => updateField("instructions", e.target.value)}
                className="field-input"
              />
            </div>
          </>
        )}

        {entityType === "opportunities" && (
          <>
            <div>
              <label htmlFor="de-o-title" className="mb-1 block text-xs font-medium">
                Title *
              </label>
              <input
                id="de-o-title"
                type="text"
                required
                value={formState.title ?? ""}
                onChange={(e) => updateField("title", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="de-o-type" className="mb-1 block text-xs font-medium">
                  Type *
                </label>
                <select
                  id="de-o-type"
                  value={formState.opportunity_type ?? "hackathon"}
                  onChange={(e) => updateField("opportunity_type", e.target.value)}
                  className="field-input"
                >
                  {Object.entries(OPPORTUNITY_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="de-o-mode" className="mb-1 block text-xs font-medium">
                  Mode
                </label>
                <select
                  id="de-o-mode"
                  value={formState.mode ?? "Online"}
                  onChange={(e) => updateField("mode", e.target.value)}
                  className="field-input"
                >
                  <option value="Online">Online</option>
                  <option value="Offline">Offline</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </div>
              <div>
                <label htmlFor="de-o-team" className="mb-1 block text-xs font-medium">
                  Team Size
                </label>
                <input
                  id="de-o-team"
                  type="text"
                  value={formState.team_size ?? ""}
                  onChange={(e) => updateField("team_size", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="de-o-org" className="mb-1 block text-xs font-medium">
                  Organizer
                </label>
                <input
                  id="de-o-org"
                  type="text"
                  value={formState.organizer ?? ""}
                  onChange={(e) => updateField("organizer", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-o-prize" className="mb-1 block text-xs font-medium">
                  Prize / Perks
                </label>
                <input
                  id="de-o-prize"
                  type="text"
                  value={formState.prize_pool ?? ""}
                  onChange={(e) => updateField("prize_pool", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="de-o-deadline" className="mb-1 block text-xs font-medium">
                  Registration Deadline
                </label>
                <input
                  id="de-o-deadline"
                  type="datetime-local"
                  value={formState.registration_deadline ?? ""}
                  onChange={(e) => updateField("registration_deadline", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-o-start" className="mb-1 block text-xs font-medium">
                  Event Start Date
                </label>
                <input
                  id="de-o-start"
                  type="date"
                  value={formState.event_start_date ?? ""}
                  onChange={(e) => updateField("event_start_date", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-o-end" className="mb-1 block text-xs font-medium">
                  Event End Date
                </label>
                <input
                  id="de-o-end"
                  type="date"
                  value={formState.event_end_date ?? ""}
                  onChange={(e) => updateField("event_end_date", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <div>
              <label htmlFor="de-o-loc" className="mb-1 block text-xs font-medium">
                Location / Venue
              </label>
              <input
                id="de-o-loc"
                type="text"
                value={formState.location ?? ""}
                onChange={(e) => updateField("location", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-o-url" className="mb-1 block text-xs font-medium">
                Primary Registration / Apply Link
              </label>
              <input
                id="de-o-url"
                type="url"
                value={formState.registration_url ?? ""}
                onChange={(e) => updateField("registration_url", e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="de-o-links" className="mb-1 block text-xs font-medium">
                Extra Links (one per line: Label | https://...)
              </label>
              <textarea
                id="de-o-links"
                rows={3}
                value={formState.external_links_text ?? ""}
                onChange={(e) => updateField("external_links_text", e.target.value)}
                className="field-input font-mono text-xs"
              />
            </div>
            <div>
              <label htmlFor="de-o-details" className="mb-1 block text-xs font-medium">
                Details, Tracks &amp; Eligibility
              </label>
              <textarea
                id="de-o-details"
                rows={3}
                value={formState.details ?? ""}
                onChange={(e) => updateField("details", e.target.value)}
                className="field-input"
              />
            </div>
          </>
        )}

        {entityType === "announcements" && (
          <>
            <div>
              <label htmlFor="de-a-title" className="mb-1 block text-xs font-medium">
                Announcement Headline *
              </label>
              <input
                id="de-a-title"
                type="text"
                required
                value={formState.title ?? ""}
                onChange={(e) => updateField("title", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="de-a-priority" className="mb-1 block text-xs font-medium">
                  Priority *
                </label>
                <select
                  id="de-a-priority"
                  value={formState.priority ?? "important"}
                  onChange={(e) => updateField("priority", e.target.value)}
                  className="field-input"
                >
                  <option value="normal">Notice</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label htmlFor="de-a-date" className="mb-1 block text-xs font-medium">
                  Date *
                </label>
                <input
                  id="de-a-date"
                  type="date"
                  required
                  value={formState.announcement_date ?? ""}
                  onChange={(e) => updateField("announcement_date", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-a-exp" className="mb-1 block text-xs font-medium">
                  Hide After (optional)
                </label>
                <input
                  id="de-a-exp"
                  type="date"
                  value={formState.expires_on ?? ""}
                  onChange={(e) => updateField("expires_on", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm" style={{ borderColor: "var(--border)" }}>
              <input
                type="checkbox"
                checked={Boolean(formState.is_pinned)}
                onChange={(e) => updateField("is_pinned", e.target.checked)}
                className="h-4 w-4"
              />
              <span className="font-medium">Pin to top</span>
            </label>
            <div>
              <label htmlFor="de-a-body" className="mb-1 block text-xs font-medium">
                Message *
              </label>
              <textarea
                id="de-a-body"
                rows={4}
                required
                value={formState.body ?? ""}
                onChange={(e) => updateField("body", e.target.value)}
                className="field-input"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="de-a-clabel" className="mb-1 block text-xs font-medium">
                  Link Button Label
                </label>
                <input
                  id="de-a-clabel"
                  type="text"
                  value={formState.action_label ?? ""}
                  onChange={(e) => updateField("action_label", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="de-a-curl" className="mb-1 block text-xs font-medium">
                  Link URL
                </label>
                <input
                  id="de-a-curl"
                  type="url"
                  value={formState.action_url ?? ""}
                  onChange={(e) => updateField("action_url", e.target.value)}
                  className="field-input"
                />
              </div>
            </div>
          </>
        )}

        {SUPPORTS_FILES[entityType] && (
          <div className="space-y-2.5">
            {removedDocumentIds.length > 0 && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
                  color: "var(--status-warn)",
                }}
              >
                <span>
                  {removedDocumentIds.length} existing live attachment
                  {removedDocumentIds.length === 1 ? "" : "s"} queued for removal on approval.
                </span>
                <button
                  type="button"
                  onClick={() => setRemovedDocumentIds([])}
                  className="rounded border px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--surface)]"
                  style={{ borderColor: "currentColor" }}
                >
                  Keep all existing
                </button>
              </div>
            )}
            <PdfUploader
              key={edit.id}
              userId={userId}
              bucket="pending-docs"
              uploadedFiles={uploadedFiles}
              onChange={setUploadedFiles}
              onUploadingChange={setUploadingFiles}
            />
          </div>
        )}

        <div>
          <label htmlFor="de-summary-note" className="mb-1 block text-xs font-medium">
            Short note about this update (optional)
          </label>
          <input
            id="de-summary-note"
            type="text"
            value={summaryNote}
            onChange={(e) => setSummaryNote(e.target.value)}
            className="field-input"
          />
        </div>

        <div
          className="flex flex-wrap items-center justify-end gap-2 border-t pt-4"
          style={{ borderColor: "var(--border)" }}
        >
          <button
            type="button"
            disabled={saving || uploadingFiles}
            onClick={() => {
              if (saving || uploadingFiles) return;
              onClose();
            }}
            className="btn-secondary"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || uploadingFiles}
            onClick={() => handleSave("draft")}
            className="btn-secondary"
          >
            Save Draft
          </button>
          <button type="submit" disabled={saving || uploadingFiles} className="btn-primary">
            {(saving || uploadingFiles) && <Loader2 className="h-4 w-4 animate-spin" />}
            {isMain
              ? "Publish Live"
              : edit.status === "rejected"
                ? "Resubmit for Approval"
                : "Submit for Approval"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
