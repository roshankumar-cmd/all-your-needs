"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import {
  canAdminManageBranches,
  requireAdmin,
  requireMainAdmin,
} from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  announcementSchema,
  assignmentSchema,
  classNoteSchema,
  dailyUpdateSchema,
  examSchema,
  importantQuestionSchema,
  opportunitySchema,
  pendingFileMetaSchema,
  syllabusTopicSchema,
} from "@/lib/validators/content";
import type { ContentEntityType, PendingFileMeta } from "@/types/database";

const VALID_ENTITY_TYPES: ContentEntityType[] = [
  "daily_updates",
  "class_notes",
  "assignments",
  "syllabus_topics",
  "important_questions",
  "exams",
  "opportunities",
  "announcements",
];

function revalidateContentEntity(entityType: ContentEntityType) {
  revalidateTag(`content:${entityType}`);
  revalidatePath("/[branch]/[sem]", "layout");
  revalidatePath("/admin", "layout");
}

function revalidateStructure() {
  revalidateTag("structure");
  for (const entityType of VALID_ENTITY_TYPES) {
    revalidateTag(`content:${entityType}`);
  }
  revalidatePath("/", "layout");
}

function validatePayloadByType(entityType: ContentEntityType, raw: Record<string, unknown>) {
  switch (entityType) {
    case "daily_updates":
      return dailyUpdateSchema.parse(raw);
    case "class_notes":
      return classNoteSchema.parse(raw);
    case "assignments":
      return assignmentSchema.parse(raw);
    case "syllabus_topics":
      return syllabusTopicSchema.parse(raw);
    case "important_questions":
      return importantQuestionSchema.parse(raw);
    case "exams":
      return examSchema.parse(raw);
    case "opportunities":
      return opportunitySchema.parse(raw);
    case "announcements":
      return announcementSchema.parse(raw);
  }
}

async function promotePendingFiles(
  entityType: ContentEntityType,
  entityId: string,
  files: PendingFileMeta[],
  uploadedBy: string
) {
  if (!files.length) return;
  const adminClient = createAdminSupabaseClient();

  for (const file of files) {
    if (file.bucket === "public-docs") {
      await adminClient.from("documents").insert({
        entity_type: entityType,
        entity_id: entityId,
        bucket: "public-docs",
        storage_path: file.storage_path,
        file_name: file.file_name,
        mime_type: file.mime_type,
        size_bytes: file.size_bytes,
        uploaded_by: uploadedBy,
      });
      continue;
    }

    const safeFileName = file.storage_path.split("/").pop() ?? `file-${Date.now()}`;
    const destPath = `${entityType}/${entityId}/${Date.now()}-${safeFileName}`;

    const { data: blob, error: downloadErr } = await adminClient.storage
      .from(file.bucket)
      .download(file.storage_path);
    if (downloadErr || !blob) {
      throw new Error(`Could not read uploaded file "${file.file_name}": ${downloadErr?.message}`);
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const { error: uploadErr } = await adminClient.storage
      .from("public-docs")
      .upload(destPath, buffer, {
        contentType: file.mime_type,
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(`Could not publish file "${file.file_name}": ${uploadErr.message}`);
    }

    await adminClient.from("documents").insert({
      entity_type: entityType,
      entity_id: entityId,
      bucket: "public-docs",
      storage_path: destPath,
      file_name: file.file_name,
      mime_type: file.mime_type,
      size_bytes: file.size_bytes,
      uploaded_by: uploadedBy,
    });

    // Clean up private staging copy after confirmed public insert
    await adminClient.storage.from(file.bucket).remove([file.storage_path]);
  }
}

async function removeLiveDocuments(documentIds: string[]) {
  if (!documentIds.length) return;
  const adminClient = createAdminSupabaseClient();
  const { data: docs } = await adminClient
    .from("documents")
    .select("id, bucket, storage_path")
    .in("id", documentIds);

  if (docs && docs.length > 0) {
    const byBucket = new Map<string, string[]>();
    for (const d of docs) {
      const list = byBucket.get(d.bucket) ?? [];
      list.push(d.storage_path);
      byBucket.set(d.bucket, list);
    }
    for (const [bucket, paths] of byBucket.entries()) {
      await adminClient.storage.from(bucket).remove(paths);
    }
    await adminClient.from("documents").delete().in("id", documentIds);
  }
}

async function cleanupCascadeDocuments(
  scopeColumn: "session_id" | "subject_id",
  scopeId: string
): Promise<number> {
  if (!isServiceRoleConfigured()) return 0;
  const adminClient = createAdminSupabaseClient();

  const tables: ContentEntityType[] =
    scopeColumn === "session_id"
      ? VALID_ENTITY_TYPES
      : [
          "daily_updates",
          "class_notes",
          "assignments",
          "syllabus_topics",
          "important_questions",
          "exams",
        ];

  let removedCount = 0;

  // 1. Delete live documents & public-docs files linked to child content rows
  const docIdSet = new Set<string>();
  const rowsByTable = await Promise.all(
    tables.map(async (table) => {
      const { data } = await adminClient
        .from(table)
        .select("id")
        .eq(scopeColumn, scopeId);
      return { table, ids: (data ?? []).map((r) => r.id as string) };
    })
  );

  for (const { table, ids } of rowsByTable) {
    if (ids.length === 0) continue;
    const { data: docs } = await adminClient
      .from("documents")
      .select("id")
      .eq("entity_type", table)
      .in("entity_id", ids);
    for (const d of docs ?? []) {
      docIdSet.add(d.id as string);
    }
  }

  if (docIdSet.size > 0) {
    await removeLiveDocuments(Array.from(docIdSet));
    removedCount += docIdSet.size;
  }

  // 2. Delete pending-docs staging files referenced by pending_edits in this scope
  const { data: edits } = await adminClient
    .from("pending_edits")
    .select("pending_files")
    .eq(scopeColumn, scopeId);

  const pendingPaths: string[] = [];
  for (const edit of edits ?? []) {
    const files = Array.isArray(edit.pending_files)
      ? (edit.pending_files as PendingFileMeta[])
      : [];
    for (const f of files) {
      if (f.bucket === "pending-docs" && f.storage_path) {
        pendingPaths.push(f.storage_path);
      }
    }
  }
  if (pendingPaths.length > 0) {
    await adminClient.storage.from("pending-docs").remove(pendingPaths);
    removedCount += pendingPaths.length;
  }

  return removedCount;
}

async function splitActiveAndOrphanDocuments(
  adminClient: ReturnType<typeof createAdminSupabaseClient>,
  liveDocs: { id: string; entity_type: string; entity_id: string; bucket: string; storage_path: string }[]
) {
  const existingIdsByType = new Map<string, Set<string>>();

  await Promise.all(
    VALID_ENTITY_TYPES.map(async (table) => {
      const { data } = await adminClient.from(table).select("id");
      existingIdsByType.set(
        table,
        new Set((data ?? []).map((r) => r.id as string))
      );
    })
  );

  const activeDocs: typeof liveDocs = [];
  const orphanedDocs: typeof liveDocs = [];

  for (const doc of liveDocs) {
    const validIds = existingIdsByType.get(doc.entity_type);
    if (validIds && validIds.has(doc.entity_id)) {
      activeDocs.push(doc);
    } else {
      orphanedDocs.push(doc);
    }
  }

  return { activeDocs, orphanedDocs };
}

export async function saveContentAction(input: {
  entityType: ContentEntityType;
  targetId?: string | null;
  pendingEditId?: string | null;
  submitMode: "draft" | "pending" | "publish";
  payload: Record<string, unknown>;
  uploadedFiles: PendingFileMeta[];
  removedDocumentIds?: string[];
  summaryNote?: string;
}): Promise<{ ok: boolean; message: string; id?: string }> {
  try {
    if (!VALID_ENTITY_TYPES.includes(input.entityType)) {
      return { ok: false, message: "Invalid content section." };
    }

    const admin = await requireAdmin();
    const parsed = validatePayloadByType(input.entityType, input.payload) as Record<string, any>;
    const validFiles = z.array(pendingFileMetaSchema).parse(input.uploadedFiles ?? []);
    const removedIds = input.removedDocumentIds ?? [];

    // Normalize multi-branch selection: keep branch_id synced when exactly 1 branch
    const normalizedBranchIds: string[] | null =
      Array.isArray(parsed.branch_ids) && parsed.branch_ids.length > 0
        ? Array.from(new Set(parsed.branch_ids as string[]))
        : parsed.branch_id
          ? [parsed.branch_id as string]
          : null;
    parsed.branch_ids = normalizedBranchIds;
    parsed.branch_id =
      normalizedBranchIds && normalizedBranchIds.length === 1
        ? normalizedBranchIds[0]
        : null;

    const allowed = canAdminManageBranches(
      admin,
      input.entityType,
      normalizedBranchIds,
      parsed.semester_id ?? null,
      parsed.subject_id ?? null
    );
    if (!allowed) {
      return {
        ok: false,
        message: "You do not have permission for this branch / semester / subject / section.",
      };
    }

    const supabase = await createServerSupabaseClient();

    // Main Admin publishes directly to live tables
    const trimmedSummaryNote = input.summaryNote?.trim() || null;

    if (admin.profile.role === "main_admin" && input.submitMode === "publish") {
      if (validFiles.some((f) => f.bucket === "pending-docs") && !isServiceRoleConfigured()) {
        return {
          ok: false,
          message: "Set SUPABASE_SERVICE_ROLE_KEY in .env.local to promote uploaded PDFs.",
        };
      }

      let liveId = input.targetId ?? null;
      let wasUpdated = false;
      if (liveId) {
        const { data: updated, error } = await supabase
          .from(input.entityType)
          .update({
            ...parsed,
            update_note: trimmedSummaryNote,
            approved_by: admin.userId,
          })
          .eq("id", liveId)
          .select("id")
          .maybeSingle();
        if (error) return { ok: false, message: error.message };
        if (updated) {
          wasUpdated = true;
        } else {
          // Original live item was deleted while this draft existed; publish as a new live row.
          liveId = null;
        }
      }
      if (!liveId) {
        const { data, error } = await supabase
          .from(input.entityType)
          .insert({
            ...parsed,
            update_note: trimmedSummaryNote,
            published_by: admin.userId,
            approved_by: admin.userId,
          })
          .select("id")
          .single();
        if (error || !data) return { ok: false, message: error?.message ?? "Save failed." };
        liveId = data.id;
      }

      if (removedIds.length > 0 && isServiceRoleConfigured()) {
        await removeLiveDocuments(removedIds);
      }

      if (validFiles.length > 0 && liveId) {
        if (isServiceRoleConfigured()) {
          await promotePendingFiles(input.entityType, liveId, validFiles, admin.userId);
        } else {
          // Direct public-docs upload fallback when already in public-docs
          for (const file of validFiles) {
            if (file.bucket === "public-docs") {
              await supabase.from("documents").insert({
                entity_type: input.entityType,
                entity_id: liveId,
                bucket: "public-docs",
                storage_path: file.storage_path,
                file_name: file.file_name,
                mime_type: file.mime_type,
                size_bytes: file.size_bytes,
                uploaded_by: admin.userId,
              });
            }
          }
        }
      }

      if (input.pendingEditId) {
        await supabase
          .from("pending_edits")
          .update({
            status: "approved",
            reviewed_by: admin.userId,
            reviewed_at: new Date().toISOString(),
            review_note: input.summaryNote?.trim() || "Published directly from draft.",
          })
          .eq("id", input.pendingEditId);
      }

      await supabase.from("audit_logs").insert({
        actor_id: admin.userId,
        actor_email: admin.email,
        action: wasUpdated ? "update" : "publish",
        entity_type: input.entityType,
        entity_id: liveId,
        metadata: { summary: input.summaryNote ?? null },
      });

      revalidateContentEntity(input.entityType);
      return {
        ok: true,
        message: wasUpdated ? "Updated and published live." : "Published live to students.",
        id: liveId ?? undefined,
      };
    }

    // Sub-Admin (or Main Admin saving a draft) routes through pending_edits
    const targetStatus = input.submitMode === "draft" ? "draft" : "pending";
    const row = {
      entity_type: input.entityType,
      target_id: input.targetId ?? null,
      action: input.targetId ? "update" : "create",
      session_id: parsed.session_id,
      semester_id: parsed.semester_id ?? null,
      branch_id: parsed.branch_id ?? null,
      branch_ids: parsed.branch_ids ?? null,
      subject_id: parsed.subject_id ?? null,
      payload: parsed,
      pending_files: validFiles,
      removed_document_ids: removedIds,
      summary_note: input.summaryNote?.trim() || null,
      status: targetStatus,
      submitted_by: admin.userId,
      submitted_at: targetStatus === "pending" ? new Date().toISOString() : null,
      reviewed_by: null,
      reviewed_at: null,
    };

    if (input.pendingEditId) {
      const { error } = await supabase
        .from("pending_edits")
        .update(row)
        .eq("id", input.pendingEditId);
      if (error) return { ok: false, message: error.message };
      revalidatePath("/admin", "layout");
      return {
        ok: true,
        message:
          targetStatus === "draft"
            ? "Draft updated."
            : "Submitted for Main Admin approval.",
        id: input.pendingEditId,
      };
    }

    const { data, error } = await supabase
      .from("pending_edits")
      .insert(row)
      .select("id")
      .single();
    if (error) return { ok: false, message: error.message };

    revalidatePath("/admin", "layout");
    return {
      ok: true,
      message:
        targetStatus === "draft"
          ? "Saved to your drafts."
          : "Submitted for Main Admin approval. Live site remains unchanged until approved.",
      id: data?.id,
    };
  } catch (err: any) {
    if (err?.issues?.[0]?.message) {
      return { ok: false, message: err.issues[0].message };
    }
    return { ok: false, message: err?.message ?? "Unexpected error saving entry." };
  }
}

export async function deleteOrRequestDeleteAction(input: {
  entityType: ContentEntityType;
  targetId: string;
  sessionId: string;
  semesterId: string | null;
  branchId: string | null;
  branchIds?: string[] | null;
  subjectId: string | null;
  label: string;
}): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  const normalizedBranchIds =
    input.branchIds && input.branchIds.length > 0
      ? input.branchIds
      : input.branchId
        ? [input.branchId]
        : null;
  if (
    !canAdminManageBranches(
      admin,
      input.entityType,
      normalizedBranchIds,
      input.semesterId,
      input.subjectId
    )
  ) {
    return { ok: false, message: "You do not have permission for this item." };
  }

  const supabase = await createServerSupabaseClient();

  if (admin.profile.role === "main_admin") {
    const { data: docs } = await supabase
      .from("documents")
      .select("id")
      .eq("entity_type", input.entityType)
      .eq("entity_id", input.targetId);

    if (docs && docs.length > 0 && isServiceRoleConfigured()) {
      await removeLiveDocuments(docs.map((d) => d.id));
    }

    const { error } = await supabase
      .from(input.entityType)
      .delete()
      .eq("id", input.targetId);
    if (error) return { ok: false, message: error.message };

    await supabase.from("audit_logs").insert({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "delete",
      entity_type: input.entityType,
      entity_id: input.targetId,
      metadata: { label: input.label },
    });

    revalidateContentEntity(input.entityType);
    return { ok: true, message: "Deleted from live portal." };
  }

  // Sub-admin submits a delete request for approval
  const { error } = await supabase.from("pending_edits").insert({
    entity_type: input.entityType,
    target_id: input.targetId,
    action: "delete",
    session_id: input.sessionId,
    semester_id: input.semesterId,
    branch_id: input.branchId,
    subject_id: input.subjectId,
    payload: { _delete_label: input.label },
    pending_files: [],
    removed_document_ids: [],
    summary_note: `Delete request: ${input.label}`,
    status: "pending",
    submitted_by: admin.userId,
    submitted_at: new Date().toISOString(),
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin", "layout");
  return { ok: true, message: "Delete request sent for Main Admin approval." };
}

export async function approvePendingEditAction(
  pendingEditId: string,
  reviewNote?: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const admin = await requireMainAdmin();
    if (!isServiceRoleConfigured()) {
      return {
        ok: false,
        message: "SUPABASE_SERVICE_ROLE_KEY is required in .env.local to approve and promote PDFs.",
      };
    }

    const adminClient = createAdminSupabaseClient();
    const { data: edit, error: fetchErr } = await adminClient
      .from("pending_edits")
      .select("*")
      .eq("id", pendingEditId)
      .single();

    if (fetchErr || !edit) {
      return { ok: false, message: "Pending submission not found." };
    }
    if (edit.status !== "pending") {
      return { ok: false, message: `Submission is already ${edit.status}.` };
    }

    const entityType = edit.entity_type as ContentEntityType;
    let liveId: string | null = edit.target_id;

    if (edit.action === "delete" && liveId) {
      const { data: docs } = await adminClient
        .from("documents")
        .select("id")
        .eq("entity_type", entityType)
        .eq("entity_id", liveId);
      if (docs && docs.length > 0) {
        await removeLiveDocuments(docs.map((d) => d.id));
      }
      const { error } = await adminClient.from(entityType).delete().eq("id", liveId);
      if (error) return { ok: false, message: error.message };
    } else if (edit.action === "update" && liveId) {
      const parsed = validatePayloadByType(entityType, edit.payload as Record<string, unknown>);
      const approvedNote =
        typeof edit.summary_note === "string" && edit.summary_note.trim()
          ? edit.summary_note.trim()
          : null;
      const { data: updated, error } = await adminClient
        .from(entityType)
        .update({
          ...(parsed as Record<string, unknown>),
          update_note: approvedNote,
          approved_by: admin.userId,
        })
        .eq("id", liveId)
        .select("id")
        .maybeSingle();
      if (error) return { ok: false, message: error.message };
      if (!updated) {
        // Original live row was deleted before approval; insert as a new live entry.
        const { data: inserted, error: insertErr } = await adminClient
          .from(entityType)
          .insert({
            ...(parsed as Record<string, unknown>),
            update_note: approvedNote,
            published_by: edit.submitted_by,
            approved_by: admin.userId,
          })
          .select("id")
          .single();
        if (insertErr || !inserted) {
          return { ok: false, message: insertErr?.message ?? "Insert failed." };
        }
        liveId = inserted.id;
      }
    } else if (edit.action === "create") {
      const parsed = validatePayloadByType(entityType, edit.payload as Record<string, unknown>);
      const approvedNote =
        typeof edit.summary_note === "string" && edit.summary_note.trim()
          ? edit.summary_note.trim()
          : null;
      const { data: inserted, error } = await adminClient
        .from(entityType)
        .insert({
          ...(parsed as Record<string, unknown>),
          update_note: approvedNote,
          published_by: edit.submitted_by,
          approved_by: admin.userId,
        })
        .select("id")
        .single();
      if (error || !inserted) return { ok: false, message: error?.message ?? "Insert failed." };
      liveId = inserted.id;
    }

    if (edit.action !== "delete" && liveId) {
      const removedIds = Array.isArray(edit.removed_document_ids)
        ? (edit.removed_document_ids as string[])
        : [];
      if (removedIds.length > 0) {
        await removeLiveDocuments(removedIds);
      }

      const files = Array.isArray(edit.pending_files)
        ? (edit.pending_files as PendingFileMeta[])
        : [];
      if (files.length > 0) {
        await promotePendingFiles(entityType, liveId, files, edit.submitted_by);
      }
    }

    await adminClient
      .from("pending_edits")
      .update({
        status: "approved",
        reviewed_by: admin.userId,
        reviewed_at: new Date().toISOString(),
        review_note: reviewNote?.trim() || null,
      })
      .eq("id", pendingEditId);

    await adminClient.from("audit_logs").insert({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "approve",
      entity_type: entityType,
      entity_id: liveId,
      metadata: {
        pending_edit_id: pendingEditId,
        edit_action: edit.action,
        submitted_by: edit.submitted_by,
        review_note: reviewNote?.trim() || null,
      },
    });

    revalidateContentEntity(entityType);
    return { ok: true, message: "Approved and published to the student portal." };
  } catch (err: any) {
    return { ok: false, message: err?.message ?? "Approval failed." };
  }
}

export async function rejectPendingEditAction(
  pendingEditId: string,
  reviewNote: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase
    .from("pending_edits")
    .update({
      status: "rejected",
      reviewed_by: admin.userId,
      reviewed_at: new Date().toISOString(),
      review_note: reviewNote.trim() || "Please revise and resubmit.",
    })
    .eq("id", pendingEditId);

  if (error) return { ok: false, message: error.message };

  await supabase.from("audit_logs").insert({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "reject",
    entity_type: "pending_edits",
    entity_id: pendingEditId,
    metadata: { review_note: reviewNote.trim() || null },
  });

  revalidatePath("/admin", "layout");
  return { ok: true, message: "Returned to sub-admin with your note." };
}

export async function deleteDraftAction(
  pendingEditId: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("pending_edits")
    .select("status, pending_files")
    .eq("id", pendingEditId)
    .eq("submitted_by", admin.userId)
    .in("status", ["draft", "approved", "rejected"])
    .maybeSingle();

  if (!existing) {
    return {
      ok: false,
      message: "Only your drafts and reviewed (approved or rejected) submissions can be deleted.",
    };
  }

  const { error } = await supabase
    .from("pending_edits")
    .delete()
    .eq("id", pendingEditId)
    .eq("submitted_by", admin.userId)
    .in("status", ["draft", "approved", "rejected"]);

  if (error) return { ok: false, message: error.message };

  // Clean up any leftover staging files in pending-docs (live public-docs are untouched)
  const pendingFiles = Array.isArray(existing.pending_files)
    ? (existing.pending_files as PendingFileMeta[])
    : [];
  const stagingPaths = pendingFiles
    .filter((f) => f.bucket === "pending-docs" && Boolean(f.storage_path))
    .map((f) => f.storage_path);
  if (stagingPaths.length > 0 && isServiceRoleConfigured()) {
    const adminClient = createAdminSupabaseClient();
    await adminClient.storage.from("pending-docs").remove(stagingPaths);
  }

  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message:
      existing.status === "draft"
        ? "Draft deleted."
        : "Submission removed from your history.",
  };
}

export async function clearReviewedSubmissionsAction(
  mode: "approved" | "all_reviewed" = "approved"
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  const supabase = await createServerSupabaseClient();
  const statuses = mode === "approved" ? ["approved"] : ["approved", "rejected"];

  const { data: rows, error: fetchError } = await supabase
    .from("pending_edits")
    .select("id, pending_files")
    .eq("submitted_by", admin.userId)
    .in("status", statuses);

  if (fetchError) return { ok: false, message: fetchError.message };
  if (!rows || rows.length === 0) {
    return { ok: true, message: "Nothing to clear." };
  }

  const { error } = await supabase
    .from("pending_edits")
    .delete()
    .eq("submitted_by", admin.userId)
    .in("status", statuses);

  if (error) return { ok: false, message: error.message };

  const stagingPaths: string[] = [];
  for (const row of rows) {
    const files = Array.isArray(row.pending_files)
      ? (row.pending_files as PendingFileMeta[])
      : [];
    for (const f of files) {
      if (f.bucket === "pending-docs" && f.storage_path) {
        stagingPaths.push(f.storage_path);
      }
    }
  }
  if (stagingPaths.length > 0 && isServiceRoleConfigured()) {
    const adminClient = createAdminSupabaseClient();
    await adminClient.storage.from("pending-docs").remove(stagingPaths);
  }

  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: `Cleared ${rows.length} ${mode === "approved" ? "approved" : "reviewed"} submission${rows.length === 1 ? "" : "s"}.`,
  };
}

export async function submitDraftAction(
  pendingEditId: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase
    .from("pending_edits")
    .update({
      status: "pending",
      submitted_at: new Date().toISOString(),
      reviewed_by: null,
      reviewed_at: null,
    })
    .eq("id", pendingEditId)
    .eq("submitted_by", admin.userId)
    .in("status", ["draft", "rejected"]);

  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Submitted for Main Admin approval." };
}

// ----------------------------------------------------------------------------
// Structure Management (Main Admin only)
// ----------------------------------------------------------------------------

function normalizeSubjectCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return null;
  if (["NO_DATA", "NO DATA", "N/A", "NA", "TBD", "NONE", "-"].includes(trimmed)) {
    return null;
  }
  return trimmed;
}

export async function createSubjectAction(input: {
  id?: string | null;
  code?: string | null;
  name: string;
  short_name: string;
  credits?: number | null;
  branchIds: string[];
  semesterId: string;
  sessionId: string;
  professor_name?: string;
}): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const schema = z.object({
    id: z.string().uuid().optional().nullable(),
    code: z.string().max(24).optional().nullable(),
    name: z.string().trim().min(2, "Subject name is required.").max(160),
    short_name: z.string().trim().min(2, "Short label is required.").max(40),
    credits: z.number().min(0).max(20).nullable().optional(),
    branchIds: z.array(z.string().uuid()).min(1, "Select at least one branch."),
    semesterId: z.string().uuid(),
    sessionId: z.string().uuid(),
    professor_name: z.string().max(120).optional(),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid subject." };
  }

  const normalizedCode = normalizeSubjectCode(parsed.data.code);
  const supabase = await createServerSupabaseClient();

  let subjectId = parsed.data.id ?? null;

  if (subjectId) {
    // Explicit edit of an existing subject
    const { error: updErr } = await supabase
      .from("subjects")
      .update({
        code: normalizedCode,
        name: parsed.data.name,
        short_name: parsed.data.short_name,
        credits: parsed.data.credits ?? null,
      })
      .eq("id", subjectId);

    if (updErr) {
      if (updErr.code === "23505") {
        return {
          ok: false,
          message: `Subject code "${normalizedCode}" is already used by another subject.`,
        };
      }
      return { ok: false, message: updErr.message };
    }

    // Sync branch offerings for this (semester, session)
    await supabase
      .from("subject_offerings")
      .delete()
      .eq("subject_id", subjectId)
      .eq("semester_id", parsed.data.semesterId)
      .eq("session_id", parsed.data.sessionId)
      .not("branch_id", "in", `(${parsed.data.branchIds.join(",")})`);
  } else {
    // Always INSERT new subjects so existing rows are never silently overwritten
    const { data: inserted, error: insErr } = await supabase
      .from("subjects")
      .insert({
        code: normalizedCode,
        name: parsed.data.name,
        short_name: parsed.data.short_name,
        credits: parsed.data.credits ?? null,
      })
      .select("id")
      .single();

    if (insErr || !inserted) {
      if (insErr?.code === "23505") {
        return {
          ok: false,
          message: `A subject with code "${normalizedCode}" already exists. Use a different code or leave Code blank.`,
        };
      }
      return { ok: false, message: insErr?.message ?? "Could not save subject." };
    }
    subjectId = inserted.id;
  }

  const offerings = parsed.data.branchIds.map((branchId) => ({
    subject_id: subjectId!,
    branch_id: branchId,
    semester_id: parsed.data.semesterId,
    session_id: parsed.data.sessionId,
    professor_name: parsed.data.professor_name?.trim() || null,
    is_active: true,
  }));

  const { error: offErr } = await supabase
    .from("subject_offerings")
    .upsert(offerings, { onConflict: "subject_id,branch_id,semester_id,session_id" });

  if (offErr) return { ok: false, message: offErr.message };

  await supabase.from("audit_logs").insert({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: parsed.data.id ? "subject_update" : "subject_create",
    entity_type: "subjects",
    entity_id: subjectId,
    metadata: { code: normalizedCode, branch_count: parsed.data.branchIds.length },
  });

  revalidateStructure();
  return {
    ok: true,
    message: `${parsed.data.id ? "Updated" : "Saved"} ${parsed.data.short_name} and linked to ${parsed.data.branchIds.length} branch(es).`,
  };
}

export async function toggleSemesterActiveAction(
  semesterId: string,
  isActive: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("semesters")
    .update({ is_active: isActive })
    .eq("id", semesterId);
  if (error) return { ok: false, message: error.message };
  revalidateStructure();
  return { ok: true, message: isActive ? "Semester activated." : "Semester marked coming soon." };
}

export async function createSessionAction(
  label: string,
  makeCurrent: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  const clean = label.trim();
  if (!clean) return { ok: false, message: "Enter a session label (e.g. 2027-28)." };
  const supabase = await createServerSupabaseClient();
  if (makeCurrent) {
    await supabase.from("academic_sessions").update({ is_current: false }).eq("is_current", true);
  }
  const { error } = await supabase
    .from("academic_sessions")
    .insert({ label: clean, is_current: makeCurrent });
  if (error) return { ok: false, message: error.message };
  revalidateStructure();
  return { ok: true, message: `Session ${clean} added.` };
}

export async function setCurrentSessionAction(
  sessionId: string,
  label: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const supabase = await createServerSupabaseClient();

  await supabase
    .from("academic_sessions")
    .update({ is_current: false })
    .eq("is_current", true);

  const { error } = await supabase
    .from("academic_sessions")
    .update({ is_current: true })
    .eq("id", sessionId);
  if (error) return { ok: false, message: error.message };

  await supabase.from("audit_logs").insert({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "session_set_current",
    entity_type: "academic_sessions",
    entity_id: sessionId,
    metadata: { label },
  });

  revalidateStructure();
  return { ok: true, message: `Session ${label} is now current.` };
}

export async function deleteSessionAction(
  sessionId: string,
  label: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const supabase = await createServerSupabaseClient();

  const { data: allSessions, error: listErr } = await supabase
    .from("academic_sessions")
    .select("id, is_current");
  if (listErr) return { ok: false, message: listErr.message };

  if ((allSessions ?? []).length <= 1) {
    return {
      ok: false,
      message: "You must keep at least one academic session.",
    };
  }

  const target = (allSessions ?? []).find((s) => s.id === sessionId);
  if (!target) {
    return { ok: false, message: "Session not found." };
  }
  if (target.is_current) {
    return {
      ok: false,
      message: "Switch another session to Current before deleting this one.",
    };
  }

  const removedFiles = await cleanupCascadeDocuments("session_id", sessionId);

  const { error } = await supabase
    .from("academic_sessions")
    .delete()
    .eq("id", sessionId);
  if (error) return { ok: false, message: error.message };

  await supabase.from("audit_logs").insert({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "session_delete",
    entity_type: "academic_sessions",
    entity_id: sessionId,
    metadata: { label, removed_files: removedFiles },
  });

  revalidateStructure();
  return {
    ok: true,
    message:
      removedFiles > 0
        ? `Deleted session ${label} and cleaned up ${removedFiles} linked file(s).`
        : `Deleted session ${label}.`,
  };
}

export async function deleteSubjectAction(
  subjectId: string,
  subjectLabel: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const supabase = await createServerSupabaseClient();

  const removedFiles = await cleanupCascadeDocuments("subject_id", subjectId);

  const { error } = await supabase.from("subjects").delete().eq("id", subjectId);
  if (error) return { ok: false, message: error.message };

  await supabase.from("audit_logs").insert({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "subject_delete",
    entity_type: "subjects",
    entity_id: subjectId,
    metadata: { label: subjectLabel, removed_files: removedFiles },
  });

  revalidateStructure();
  return {
    ok: true,
    message:
      removedFiles > 0
        ? `Deleted subject "${subjectLabel}" and cleaned up ${removedFiles} linked file(s).`
        : `Deleted subject "${subjectLabel}" and its linked items.`,
  };
}

// ----------------------------------------------------------------------------
// Team & Flexible Scope Assignment (Main Admin only)
// ----------------------------------------------------------------------------

export async function createSubAdminAction(input: {
  email: string;
  fullName: string;
  tempPassword: string;
  hasAllAccess: boolean;
}): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "Set SUPABASE_SERVICE_ROLE_KEY in .env.local to create sub-admin accounts.",
    };
  }

  const schema = z.object({
    email: z.string().email(),
    fullName: z.string().trim().min(2).max(100),
    tempPassword: z.string().min(8, "Password must be at least 8 characters."),
    hasAllAccess: z.boolean(),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid details." };
  }

  const adminClient = createAdminSupabaseClient();
  const { data: created, error: authErr } = await adminClient.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.tempPassword,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.fullName },
  });

  if (authErr || !created.user) {
    return { ok: false, message: authErr?.message ?? "Failed to create auth account." };
  }

  const { error: profErr } = await adminClient.from("admin_profiles").insert({
    user_id: created.user.id,
    email: parsed.data.email.toLowerCase(),
    full_name: parsed.data.fullName,
    role: "sub_admin",
    has_all_access: parsed.data.hasAllAccess,
    is_active: true,
    created_by: mainAdmin.userId,
  });

  if (profErr) return { ok: false, message: profErr.message };

  await adminClient.from("audit_logs").insert({
    actor_id: mainAdmin.userId,
    actor_email: mainAdmin.email,
    action: "sub_admin_create",
    entity_type: "admin_profiles",
    entity_id: created.user.id,
    metadata: { email: parsed.data.email, has_all_access: parsed.data.hasAllAccess },
  });

  revalidatePath("/admin/team");
  return {
    ok: true,
    message: `Created sub-admin ${parsed.data.fullName}. Assign specific scopes below if needed.`,
  };
}

export async function updateSubAdminFlagsAction(input: {
  userId: string;
  hasAllAccess: boolean;
  isActive: boolean;
}): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();
  if (input.userId === mainAdmin.userId && !input.isActive) {
    return { ok: false, message: "You cannot deactivate your own Main Admin account." };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("admin_profiles")
    .update({
      has_all_access: input.hasAllAccess,
      is_active: input.isActive,
    })
    .eq("user_id", input.userId);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/team");
  return { ok: true, message: "Permissions updated." };
}

export async function addAdminScopeAction(input: {
  userId: string;
  branchId: string | null;
  semesterId: string | null;
  subjectId: string | null;
  can_manage_daily: boolean;
  can_manage_notes: boolean;
  can_manage_assignments: boolean;
  can_manage_syllabus: boolean;
  can_manage_questions: boolean;
  can_manage_exams: boolean;
  can_manage_opportunities: boolean;
  can_manage_announcements: boolean;
}): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!input.branchId && !input.semesterId && !input.subjectId) {
    return {
      ok: false,
      message: "Pick at least one Branch, Semester, or Subject — or toggle All Access instead.",
    };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("admin_scopes").insert({
    user_id: input.userId,
    branch_id: input.branchId || null,
    semester_id: input.semesterId || null,
    subject_id: input.subjectId || null,
    can_manage_daily: input.can_manage_daily,
    can_manage_notes: input.can_manage_notes,
    can_manage_assignments: input.can_manage_assignments,
    can_manage_syllabus: input.can_manage_syllabus,
    can_manage_questions: input.can_manage_questions,
    can_manage_exams: input.can_manage_exams,
    can_manage_opportunities: input.can_manage_opportunities,
    can_manage_announcements: input.can_manage_announcements,
  });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/team");
  return { ok: true, message: "Scope rule assigned." };
}

export async function removeAdminScopeAction(scopeId: string): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("admin_scopes").delete().eq("id", scopeId);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/team");
  return { ok: true, message: "Scope removed." };
}

export async function deleteSubAdminAction(input: {
  userId: string;
  email: string;
  fullName: string;
}): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();
  if (input.userId === mainAdmin.userId) {
    return { ok: false, message: "You cannot remove your own Main Admin account." };
  }
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "SUPABASE_SERVICE_ROLE_KEY is required in .env.local to remove sub-admin accounts.",
    };
  }

  const adminClient = createAdminSupabaseClient();
  const { data: target, error: fetchErr } = await adminClient
    .from("admin_profiles")
    .select("user_id, role")
    .eq("user_id", input.userId)
    .maybeSingle();

  if (fetchErr || !target) {
    return { ok: false, message: "Sub-admin profile not found." };
  }
  if (target.role === "main_admin") {
    return { ok: false, message: "Cannot remove a Main Admin account." };
  }

  // 1. Deactivate immediately so any live JWT loses all RLS access at once
  await adminClient
    .from("admin_profiles")
    .update({ is_active: false })
    .eq("user_id", input.userId);

  // 2. Remove scopes & profile, then delete Auth account
  await adminClient.from("admin_scopes").delete().eq("user_id", input.userId);
  await adminClient.from("admin_profiles").delete().eq("user_id", input.userId);

  const { error: delAuthErr } = await adminClient.auth.admin.deleteUser(input.userId);
  if (delAuthErr) {
    return {
      ok: false,
      message: `Profile removed, but Auth deletion failed: ${delAuthErr.message}`,
    };
  }

  await adminClient.from("audit_logs").insert({
    actor_id: mainAdmin.userId,
    actor_email: mainAdmin.email,
    action: "sub_admin_delete",
    entity_type: "admin_profiles",
    entity_id: input.userId,
    metadata: { email: input.email, full_name: input.fullName },
  });

  revalidatePath("/admin/team");
  return {
    ok: true,
    message: `Removed sub-admin ${input.fullName} (${input.email}). Their live published posts remain intact.`,
  };
}

export async function signOutAction() {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
}

// ----------------------------------------------------------------------------
// Syllabus Power Tools (1-Click Status Toggle & Bulk-Add)
// ----------------------------------------------------------------------------

export async function quickUpdateSyllabusStatusAction(input: {
  topicId: string;
  status: "upcoming" | "ongoing" | "completed";
}): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  const parsedStatus = z.enum(["upcoming", "ongoing", "completed"]).safeParse(input.status);
  if (!parsedStatus.success) {
    return { ok: false, message: "Invalid syllabus status." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: topic, error: fetchErr } = await supabase
    .from("syllabus_topics")
    .select("*")
    .eq("id", input.topicId)
    .single();

  if (fetchErr || !topic) {
    return { ok: false, message: "Syllabus topic not found." };
  }

  const branchIds =
    Array.isArray(topic.branch_ids) && topic.branch_ids.length > 0
      ? topic.branch_ids
      : topic.branch_id
        ? [topic.branch_id]
        : null;

  if (
    !canAdminManageBranches(
      admin,
      "syllabus_topics",
      branchIds,
      topic.semester_id,
      topic.subject_id
    )
  ) {
    return { ok: false, message: "You do not have permission for this syllabus topic." };
  }

  if (admin.profile.role === "main_admin") {
    const { error } = await supabase
      .from("syllabus_topics")
      .update({ status: parsedStatus.data, approved_by: admin.userId })
      .eq("id", input.topicId);
    if (error) return { ok: false, message: error.message };

    await supabase.from("audit_logs").insert({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "syllabus_status",
      entity_type: "syllabus_topics",
      entity_id: input.topicId,
      metadata: { status: parsedStatus.data, topic: topic.topic_title },
    });

    revalidateContentEntity("syllabus_topics");
    return { ok: true, message: `"${topic.topic_title}" marked ${parsedStatus.data}.` };
  }

  const { error } = await supabase.from("pending_edits").insert({
    entity_type: "syllabus_topics",
    target_id: topic.id,
    action: "update",
    session_id: topic.session_id,
    semester_id: topic.semester_id,
    branch_id: topic.branch_id,
    branch_ids: topic.branch_ids,
    subject_id: topic.subject_id,
    payload: {
      session_id: topic.session_id,
      semester_id: topic.semester_id,
      branch_id: topic.branch_id,
      branch_ids: topic.branch_ids,
      subject_id: topic.subject_id,
      unit_number: topic.unit_number,
      unit_title: topic.unit_title,
      topic_title: topic.topic_title,
      notes: topic.notes,
      status: parsedStatus.data,
      sort_order: topic.sort_order,
    },
    pending_files: [],
    removed_document_ids: [],
    summary_note: `Mark "${topic.topic_title}" as ${parsedStatus.data}`,
    status: "pending",
    submitted_by: admin.userId,
    submitted_at: new Date().toISOString(),
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: `Status change to "${parsedStatus.data}" submitted for Main Admin approval.`,
  };
}

export async function bulkCreateSyllabusTopicsAction(input: {
  session_id: string;
  semester_id: string;
  branch_ids: string[] | null;
  subject_id: string;
  unit_number: number;
  unit_title: string;
  status: "upcoming" | "ongoing" | "completed";
  topics_text: string;
}): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  const schema = z.object({
    session_id: z.string().uuid("Select an academic session."),
    semester_id: z.string().uuid("Select a semester."),
    branch_ids: z.array(z.string().uuid()).nullable(),
    subject_id: z.string().uuid("Select a subject."),
    unit_number: z.coerce.number().int().min(1).max(20),
    unit_title: z.string().trim().min(2, "Unit title is required.").max(180),
    status: z.enum(["upcoming", "ongoing", "completed"]),
    topics_text: z.string().min(1, "Paste at least one topic."),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const lines = parsed.data.topics_text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return { ok: false, message: "Paste at least one topic (one per line)." };
  }
  if (lines.length > 60) {
    return { ok: false, message: "Maximum 60 topics per bulk batch." };
  }

  const normalizedBranchIds =
    parsed.data.branch_ids && parsed.data.branch_ids.length > 0
      ? Array.from(new Set(parsed.data.branch_ids))
      : null;
  const singleBranchId =
    normalizedBranchIds && normalizedBranchIds.length === 1
      ? normalizedBranchIds[0]
      : null;

  if (
    !canAdminManageBranches(
      admin,
      "syllabus_topics",
      normalizedBranchIds,
      parsed.data.semester_id,
      parsed.data.subject_id
    )
  ) {
    return {
      ok: false,
      message: "You do not have permission for this branch / semester / subject.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("syllabus_topics")
    .select("sort_order")
    .eq("session_id", parsed.data.session_id)
    .eq("semester_id", parsed.data.semester_id)
    .eq("subject_id", parsed.data.subject_id)
    .eq("unit_number", parsed.data.unit_number)
    .order("sort_order", { ascending: false })
    .limit(1);

  const startOrder = (existing?.[0]?.sort_order ?? 0) + 1;

  if (admin.profile.role === "main_admin") {
    const rows = lines.map((topicTitle, idx) => ({
      session_id: parsed.data.session_id,
      semester_id: parsed.data.semester_id,
      branch_id: singleBranchId,
      branch_ids: normalizedBranchIds,
      subject_id: parsed.data.subject_id,
      unit_number: parsed.data.unit_number,
      unit_title: parsed.data.unit_title,
      topic_title: topicTitle.slice(0, 240),
      status: parsed.data.status,
      sort_order: startOrder + idx,
      published_by: admin.userId,
      approved_by: admin.userId,
    }));

    const { error } = await supabase.from("syllabus_topics").insert(rows);
    if (error) return { ok: false, message: error.message };

    await supabase.from("audit_logs").insert({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "syllabus_bulk_add",
      entity_type: "syllabus_topics",
      metadata: { unit_number: parsed.data.unit_number, count: rows.length },
    });

    revalidateContentEntity("syllabus_topics");
    return {
      ok: true,
      message: `Added ${rows.length} syllabus topic(s) to Unit ${parsed.data.unit_number}.`,
    };
  }

  const pendingRows = lines.map((topicTitle, idx) => ({
    entity_type: "syllabus_topics",
    action: "create",
    target_id: null,
    session_id: parsed.data.session_id,
    semester_id: parsed.data.semester_id,
    branch_id: singleBranchId,
    branch_ids: normalizedBranchIds,
    subject_id: parsed.data.subject_id,
    payload: {
      session_id: parsed.data.session_id,
      semester_id: parsed.data.semester_id,
      branch_id: singleBranchId,
      branch_ids: normalizedBranchIds,
      subject_id: parsed.data.subject_id,
      unit_number: parsed.data.unit_number,
      unit_title: parsed.data.unit_title,
      topic_title: topicTitle.slice(0, 240),
      status: parsed.data.status,
      sort_order: startOrder + idx,
    },
    pending_files: [],
    removed_document_ids: [],
    summary_note: `Unit ${parsed.data.unit_number}: ${topicTitle.slice(0, 120)}`,
    status: "pending",
    submitted_by: admin.userId,
    submitted_at: new Date().toISOString(),
  }));

  const { error } = await supabase.from("pending_edits").insert(pendingRows);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: `Submitted ${pendingRows.length} syllabus topic(s) for Main Admin approval.`,
  };
}

// ----------------------------------------------------------------------------
// Custom Tile Reordering (Main Admin only)
// ----------------------------------------------------------------------------

const REORDERABLE_ENTITY_TYPES = new Set<ContentEntityType>([
  "daily_updates",
  "class_notes",
  "assignments",
  "important_questions",
  "exams",
  "opportunities",
  "announcements",
]);

export async function reorderContentItemsAction(input: {
  entityType: ContentEntityType;
  orderedIds: string[];
}): Promise<{ ok: boolean; message: string }> {
  try {
    await requireMainAdmin();

    if (!REORDERABLE_ENTITY_TYPES.has(input.entityType)) {
      return { ok: false, message: "Reordering is not supported for this section." };
    }

    const parsed = z
      .object({
        orderedIds: z.array(z.string().uuid()).min(1).max(200),
      })
      .safeParse({ orderedIds: input.orderedIds });

    if (!parsed.success) {
      return { ok: false, message: "Invalid item order payload." };
    }

    const uniqueIds = Array.from(new Set(parsed.data.orderedIds));
    const supabase = await createServerSupabaseClient();

    const results = await Promise.all(
      uniqueIds.map((id, index) =>
        supabase
          .from(input.entityType)
          .update({ sort_order: index })
          .eq("id", id)
      )
    );

    const firstError = results.find((r) => r.error)?.error;
    if (firstError) {
      return { ok: false, message: firstError.message };
    }

    revalidateContentEntity(input.entityType);
    return { ok: true, message: "Order updated." };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not save order.",
    };
  }
}

// ----------------------------------------------------------------------------
// Storage Hygiene (Main Admin only)
// ----------------------------------------------------------------------------

export interface StorageObjectSummary {
  bucket: "pending-docs" | "public-docs";
  path: string;
  size_bytes: number;
  created_at: string | null;
  reason: "rejected_or_approved" | "orphaned_record" | "unreferenced";
}

export interface StorageHygieneReport {
  ok: boolean;
  message?: string;
  totalUsedBytes: number;
  pendingBucketBytes: number;
  pendingBucketCount: number;
  publicBucketBytes: number;
  publicBucketCount: number;
  staleObjects: StorageObjectSummary[];
}

async function listAllBucketFiles(
  adminClient: ReturnType<typeof createAdminSupabaseClient>,
  bucket: "pending-docs" | "public-docs",
  prefix = ""
): Promise<{ path: string; size_bytes: number; created_at: string | null }[]> {
  const results: { path: string; size_bytes: number; created_at: string | null }[] = [];
  const { data, error } = await adminClient.storage.from(bucket).list(prefix, {
    limit: 500,
    sortBy: { column: "name", order: "asc" },
  });
  if (error || !data) return results;

  for (const item of data) {
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
    // Folders in Supabase Storage have id === null
    if (item.id === null) {
      const nested = await listAllBucketFiles(adminClient, bucket, fullPath);
      results.push(...nested);
    } else {
      const size = Number((item.metadata as { size?: number } | null)?.size ?? 0);
      results.push({
        path: fullPath,
        size_bytes: Number.isFinite(size) ? size : 0,
        created_at: item.created_at ?? null,
      });
    }
  }
  return results;
}

export async function scanStorageHygieneAction(): Promise<StorageHygieneReport> {
  await requireMainAdmin();
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "SUPABASE_SERVICE_ROLE_KEY is required in .env.local to inspect storage buckets.",
      totalUsedBytes: 0,
      pendingBucketBytes: 0,
      pendingBucketCount: 0,
      publicBucketBytes: 0,
      publicBucketCount: 0,
      staleObjects: [],
    };
  }

  const adminClient = createAdminSupabaseClient();
  const [
    pendingFiles,
    publicFiles,
    { data: liveDocs },
    { data: allEdits },
    { data: teamRows },
    { data: siteRows },
  ] = await Promise.all([
    listAllBucketFiles(adminClient, "pending-docs"),
    listAllBucketFiles(adminClient, "public-docs"),
    adminClient
      .from("documents")
      .select("id, entity_type, entity_id, bucket, storage_path"),
    adminClient.from("pending_edits").select("status, pending_files"),
    adminClient.from("team_members").select("photo_path"),
    adminClient.from("site_settings").select("support_qr_path"),
  ]);

  const { activeDocs, orphanedDocs } = await splitActiveAndOrphanDocuments(
    adminClient,
    liveDocs ?? []
  );

  const orphanedPublicPaths = new Set(
    orphanedDocs
      .filter((d) => d.bucket === "public-docs")
      .map((d) => d.storage_path)
  );

  const activePublicPaths = new Set([
    ...activeDocs
      .filter((d) => d.bucket === "public-docs")
      .map((d) => d.storage_path),
    ...(teamRows ?? [])
      .map((t) => t.photo_path)
      .filter((p): p is string => Boolean(p)),
    ...(siteRows ?? [])
      .map((s) => s.support_qr_path)
      .filter((p): p is string => Boolean(p)),
  ]);
  const activePendingPaths = new Set<string>();
  const finishedPendingPaths = new Set<string>();

  for (const edit of allEdits ?? []) {
    const files = Array.isArray(edit.pending_files) ? (edit.pending_files as PendingFileMeta[]) : [];
    for (const f of files) {
      if (f.bucket !== "pending-docs") continue;
      if (edit.status === "draft" || edit.status === "pending") {
        activePendingPaths.add(f.storage_path);
      } else {
        finishedPendingPaths.add(f.storage_path);
      }
    }
  }

  const staleObjects: StorageObjectSummary[] = [];

  for (const obj of pendingFiles) {
    if (!activePendingPaths.has(obj.path)) {
      staleObjects.push({
        bucket: "pending-docs",
        path: obj.path,
        size_bytes: obj.size_bytes,
        created_at: obj.created_at,
        reason: finishedPendingPaths.has(obj.path)
          ? "rejected_or_approved"
          : "unreferenced",
      });
    }
  }

  for (const obj of publicFiles) {
    if (!activePublicPaths.has(obj.path)) {
      staleObjects.push({
        bucket: "public-docs",
        path: obj.path,
        size_bytes: obj.size_bytes,
        created_at: obj.created_at,
        reason: orphanedPublicPaths.has(obj.path)
          ? "orphaned_record"
          : "unreferenced",
      });
    }
  }

  const pendingBucketBytes = pendingFiles.reduce((sum, f) => sum + f.size_bytes, 0);
  const publicBucketBytes = publicFiles.reduce((sum, f) => sum + f.size_bytes, 0);

  return {
    ok: true,
    totalUsedBytes: pendingBucketBytes + publicBucketBytes,
    pendingBucketBytes,
    pendingBucketCount: pendingFiles.length,
    publicBucketBytes,
    publicBucketCount: publicFiles.length,
    staleObjects,
  };
}

export async function cleanupOrphanStorageAction(
  targets: { bucket: "pending-docs" | "public-docs"; path: string }[]
): Promise<{ ok: boolean; message: string; removedCount: number }> {
  const admin = await requireMainAdmin();
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "SUPABASE_SERVICE_ROLE_KEY is required.",
      removedCount: 0,
    };
  }
  if (!targets.length) {
    return { ok: true, message: "No stale files selected.", removedCount: 0 };
  }

  const adminClient = createAdminSupabaseClient();
  const byBucket = new Map<"pending-docs" | "public-docs", string[]>();
  for (const t of targets) {
    if (t.path.includes("..") || t.path.startsWith("/")) continue;
    const list = byBucket.get(t.bucket) ?? [];
    list.push(t.path);
    byBucket.set(t.bucket, list);
  }

  let removedCount = 0;
  for (const [bucket, paths] of byBucket.entries()) {
    const { data, error } = await adminClient.storage.from(bucket).remove(paths);
    if (error) {
      return { ok: false, message: error.message, removedCount };
    }
    removedCount += data?.length ?? paths.length;
  }

  // Remove any dangling documents rows whose parent was deleted
  const { data: allDocs } = await adminClient
    .from("documents")
    .select("id, entity_type, entity_id, bucket, storage_path");
  if (allDocs && allDocs.length > 0) {
    const { orphanedDocs } = await splitActiveAndOrphanDocuments(
      adminClient,
      allDocs
    );
    if (orphanedDocs.length > 0) {
      await adminClient
        .from("documents")
        .delete()
        .in(
          "id",
          orphanedDocs.map((d) => d.id)
        );
    }
  }

  await adminClient.from("audit_logs").insert({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "storage_cleanup",
    entity_type: "storage",
    metadata: { removed_count: removedCount },
  });

  revalidatePath("/admin/storage");
  return {
    ok: true,
    message: `Removed ${removedCount} stale file(s) from Supabase Storage.`,
    removedCount,
  };
}

