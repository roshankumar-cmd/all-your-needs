"use server";

import { randomUUID } from "crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";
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
  isSafeStoragePath,
  isValidUuid,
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

const ENTITY_PAGE_PATHS: Record<ContentEntityType, string[]> = {
  daily_updates: ["/[branch]/[sem]", "/[branch]/[sem]/homework"],
  class_notes: ["/[branch]/[sem]/notes", "/[branch]/[sem]"],
  assignments: ["/[branch]/[sem]/assignments", "/[branch]/[sem]"],
  syllabus_topics: ["/[branch]/[sem]/syllabus"],
  important_questions: ["/[branch]/[sem]/questions"],
  exams: ["/[branch]/[sem]/exams", "/[branch]/[sem]"],
  opportunities: ["/[branch]/[sem]/opportunities", "/[branch]/[sem]"],
  announcements: ["/[branch]/[sem]/announcements", "/[branch]/[sem]"],
};

const SUBJECT_SCOPED_ENTITIES = new Set<ContentEntityType>([
  "daily_updates",
  "class_notes",
  "assignments",
  "syllabus_topics",
  "important_questions",
  "exams",
]);

function revalidateContentEntity(entityType: ContentEntityType) {
  revalidateTag(`content:${entityType}`);
  revalidateTag("admin-badges");
  for (const pagePath of ENTITY_PAGE_PATHS[entityType]) {
    revalidatePath(pagePath, "page");
  }
  revalidatePath("/admin", "layout");
}

function revalidateStructure() {
  revalidateTag("structure");
  revalidateTag("admin-badges");
  for (const entityType of VALID_ENTITY_TYPES) {
    revalidateTag(`content:${entityType}`);
  }
  revalidatePath("/", "layout");
}

async function writeAuditLog(entry: {
  actor_id: string;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  metadata?: Record<string, unknown>;
}) {
  if (!isServiceRoleConfigured()) return;
  try {
    const adminClient = createAdminSupabaseClient();
    const { error } = await adminClient.from("audit_logs").insert({
      actor_id: entry.actor_id,
      actor_email: entry.actor_email,
      action: entry.action,
      entity_type: entry.entity_type,
      entity_id: entry.entity_id ?? null,
      metadata: entry.metadata ?? {},
    });
    if (error) {
      console.error("[writeAuditLog]", error);
    }
  } catch (err) {
    console.error("[writeAuditLog]", err);
  }
}

function isOwnedStoragePath(storagePath: string, ownerUserId: string): boolean {
  if (!isSafeStoragePath(storagePath)) return false;
  if (!isValidUuid(ownerUserId)) return false;
  return storagePath.startsWith(`${ownerUserId}/`);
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
  uploadedBy: string,
  allowDirectPublic = false,
  deferStagingCleanup = false,
  promotedDocIdsOut?: string[]
): Promise<string[]> {
  if (!files.length) return [];
  const adminClient = createAdminSupabaseClient();
  const stagingPathsToDelete: string[] = [];
  const createdDocIds: string[] = [];
  const uploadedPublicPaths: string[] = [];

  try {
    for (const rawFile of files) {
      const file = pendingFileMetaSchema.parse(rawFile);

      if (file.bucket === "public-docs") {
        if (!allowDirectPublic) {
          throw new Error("Direct public bucket references are not permitted for pending submissions.");
        }
        if (!isOwnedStoragePath(file.storage_path, uploadedBy)) {
          throw new Error(`Invalid file path for "${file.file_name}".`);
        }
        const { data: docRow, error: insertErr } = await adminClient
          .from("documents")
          .insert({
            entity_type: entityType,
            entity_id: entityId,
            bucket: "public-docs",
            storage_path: file.storage_path,
            file_name: file.file_name,
            mime_type: file.mime_type,
            size_bytes: file.size_bytes,
            uploaded_by: uploadedBy,
          })
          .select("id")
          .single();
        if (insertErr || !docRow) {
          console.error("[promotePendingFiles:publicInsert]", insertErr);
          throw new Error(`Could not attach file "${file.file_name}".`);
        }
        createdDocIds.push(docRow.id as string);
        continue;
      }

      if (!isOwnedStoragePath(file.storage_path, uploadedBy)) {
        throw new Error(`Invalid staging file path for "${file.file_name}".`);
      }

      const rawName = file.storage_path.split("/").pop() ?? `file-${randomUUID()}`;
      const safeFileName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || `file-${randomUUID()}`;
      const destPath = `${entityType}/${entityId}/${randomUUID()}-${safeFileName}`;

      const { data: blob, error: downloadErr } = await adminClient.storage
        .from("pending-docs")
        .download(file.storage_path);
      if (downloadErr || !blob) {
        console.error("[promotePendingFiles:download]", downloadErr);
        throw new Error(`Could not read uploaded file "${file.file_name}".`);
      }

      const buffer = Buffer.from(await blob.arrayBuffer());
      const { error: uploadErr } = await adminClient.storage
        .from("public-docs")
        .upload(destPath, buffer, {
          contentType: file.mime_type,
          upsert: false,
        });
      if (uploadErr) {
        console.error("[promotePendingFiles:upload]", uploadErr);
        throw new Error(`Could not publish file "${file.file_name}".`);
      }
      uploadedPublicPaths.push(destPath);

      const { data: docRow, error: insertErr } = await adminClient
        .from("documents")
        .insert({
          entity_type: entityType,
          entity_id: entityId,
          bucket: "public-docs",
          storage_path: destPath,
          file_name: file.file_name,
          mime_type: file.mime_type,
          size_bytes: file.size_bytes,
          uploaded_by: uploadedBy,
        })
        .select("id")
        .single();

      if (insertErr || !docRow) {
        console.error("[promotePendingFiles:insert]", insertErr);
        throw new Error(`Could not save attachment record for "${file.file_name}".`);
      }
      createdDocIds.push(docRow.id as string);

      // Defer staging cleanup until every file in the batch succeeds
      stagingPathsToDelete.push(file.storage_path);
    }
  } catch (err) {
    // Roll back any documents and newly uploaded public copies from this batch
    if (createdDocIds.length > 0) {
      const { error: rbDocErr } = await adminClient.from("documents").delete().in("id", createdDocIds);
      if (rbDocErr) {
        console.error("[promotePendingFiles:rollbackDocs]", rbDocErr);
      }
    }
    if (uploadedPublicPaths.length > 0) {
      for (let i = 0; i < uploadedPublicPaths.length; i += 100) {
        const { error: rbStorageErr } = await adminClient.storage
          .from("public-docs")
          .remove(uploadedPublicPaths.slice(i, i + 100));
        if (rbStorageErr) {
          console.error("[promotePendingFiles:rollbackStorage]", rbStorageErr);
        }
      }
    }
    throw err;
  }

  if (promotedDocIdsOut && createdDocIds.length > 0) {
    promotedDocIdsOut.push(...createdDocIds);
  }

  const uniqueStagingPaths = Array.from(new Set(stagingPathsToDelete));
  if (!deferStagingCleanup && uniqueStagingPaths.length > 0) {
    const safePaths = await filterUnreferencedPendingPaths(adminClient, uniqueStagingPaths);
    for (let i = 0; i < safePaths.length; i += 100) {
      const { error: rmErr } = await adminClient.storage
        .from("pending-docs")
        .remove(safePaths.slice(i, i + 100));
      if (rmErr) {
        console.error("[promotePendingFiles:cleanupStaging]", rmErr);
      }
    }
  }
  return uniqueStagingPaths;
}

async function filterUnreferencedPendingPaths(
  adminClient: ReturnType<typeof createAdminSupabaseClient>,
  candidatePaths: string[]
): Promise<string[]> {
  const uniqueCandidates = Array.from(new Set(candidatePaths.filter(isSafeStoragePath)));
  if (uniqueCandidates.length === 0) return [];
  try {
    const activeEdits = await fetchAllRows<{ pending_files: unknown }>((from, to) =>
      adminClient
        .from("pending_edits")
        .select("pending_files")
        .in("status", ["draft", "pending", "processing"])
        .order("id", { ascending: true })
        .range(from, to)
    );
    const referenced = new Set<string>();
    for (const row of activeEdits) {
      const files = Array.isArray(row.pending_files)
        ? (row.pending_files as PendingFileMeta[])
        : [];
      for (const f of files) {
        if (f.bucket === "pending-docs" && typeof f.storage_path === "string") {
          referenced.add(f.storage_path);
        }
      }
    }
    return uniqueCandidates.filter((p) => !referenced.has(p));
  } catch (err) {
    console.error("[filterUnreferencedPendingPaths]", err);
    // Fail safe: skip storage deletion when active references cannot be verified
    return [];
  }
}

async function removeLiveDocuments(
  documentIds: string[],
  scope?: { entityType: ContentEntityType; entityId: string }
) {
  const validIds = Array.from(new Set(documentIds.filter(isValidUuid)));
  if (!validIds.length) return;
  const adminClient = createAdminSupabaseClient();

  const docs: Array<{ id: string; bucket: string; storage_path: string }> = [];
  for (let i = 0; i < validIds.length; i += 200) {
    let selectQuery = adminClient
      .from("documents")
      .select("id, bucket, storage_path")
      .in("id", validIds.slice(i, i + 200));
    if (scope) {
      selectQuery = selectQuery
        .eq("entity_type", scope.entityType)
        .eq("entity_id", scope.entityId);
    }
    const { data: batchDocs, error: selectErr } = await selectQuery;
    if (selectErr) {
      console.error("[removeLiveDocuments:select]", selectErr);
      throw new Error("Could not inspect documents to remove.");
    }
    if (batchDocs && batchDocs.length > 0) {
      docs.push(...(batchDocs as Array<{ id: string; bucket: string; storage_path: string }>));
    }
  }

  if (docs.length > 0) {
    // Delete DB document rows per chunk and immediately clean that chunk's storage objects
    // so a failure in a later chunk never leaves earlier deleted rows' storage files orphaned.
    for (let i = 0; i < docs.length; i += 200) {
      const docChunk = docs.slice(i, i + 200);
      const chunkIds = docChunk
        .map((d) => d.id)
        .filter((id): id is string => typeof id === "string");
      if (!chunkIds.length) continue;

      let delQuery = adminClient.from("documents").delete().in("id", chunkIds);
      if (scope) {
        delQuery = delQuery
          .eq("entity_type", scope.entityType)
          .eq("entity_id", scope.entityId);
      }
      const { error: delErr } = await delQuery;
      if (delErr) {
        console.error("[removeLiveDocuments:delete]", delErr);
        throw new Error("Could not remove attachment records.");
      }

      const byBucket = new Map<"pending-docs" | "public-docs", string[]>();
      for (const d of docChunk) {
        if (
          (d.bucket === "public-docs" || d.bucket === "pending-docs") &&
          typeof d.storage_path === "string" &&
          isSafeStoragePath(d.storage_path)
        ) {
          const list = byBucket.get(d.bucket) ?? [];
          list.push(d.storage_path);
          byBucket.set(d.bucket, list);
        }
      }
      for (const [bucket, paths] of byBucket.entries()) {
        const uniquePaths = Array.from(new Set(paths));
        for (let j = 0; j < uniquePaths.length; j += 100) {
          const { error: rmErr } = await adminClient.storage
            .from(bucket)
            .remove(uniquePaths.slice(j, j + 100));
          if (rmErr) {
            console.error(`[removeLiveDocuments:storage:${bucket}]`, rmErr);
          }
        }
      }
    }
  }
}

async function fetchAllRows<T extends Record<string, unknown>>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const PAGE_SIZE = 1000;
  const all: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) {
      const message =
        typeof error === "object" && error !== null && "message" in error
          ? String((error as { message: unknown }).message)
          : String(error);
      throw new Error(`Database query failed during pagination: ${message}`);
    }
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return all;
}

interface CascadeCleanupTargets {
  docIds: string[];
  pendingPaths: string[];
}

async function collectCascadeCleanupTargets(
  scopeColumn: "session_id" | "subject_id",
  scopeId: string
): Promise<CascadeCleanupTargets> {
  if (!isServiceRoleConfigured() || !isValidUuid(scopeId)) {
    return { docIds: [], pendingPaths: [] };
  }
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

  // 1. Collect live documents linked to child content rows (paginated)
  const docIdSet = new Set<string>();
  const rowsByTable = await Promise.all(
    tables.map(async (table) => {
      const rows = await fetchAllRows<{ id: string }>((from, to) =>
        adminClient
          .from(table)
          .select("id")
          .eq(scopeColumn, scopeId)
          .order("id", { ascending: true })
          .range(from, to)
      );
      return { table, ids: rows.map((r) => r.id) };
    })
  );

  for (const { table, ids } of rowsByTable) {
    if (ids.length === 0) continue;
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const docs = await fetchAllRows<{ id: string }>((from, to) =>
        adminClient
          .from("documents")
          .select("id")
          .eq("entity_type", table)
          .in("entity_id", chunk)
          .order("id", { ascending: true })
          .range(from, to)
      );
      for (const d of docs) {
        docIdSet.add(d.id);
      }
    }
  }

  // 2. Collect pending-docs staging files referenced by pending_edits in this scope (paginated)
  const edits = await fetchAllRows<{ pending_files: unknown }>((from, to) =>
    adminClient
      .from("pending_edits")
      .select("pending_files")
      .eq(scopeColumn, scopeId)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const pendingPathSet = new Set<string>();
  for (const edit of edits) {
    const files = Array.isArray(edit.pending_files)
      ? (edit.pending_files as PendingFileMeta[])
      : [];
    for (const f of files) {
      if (
        f.bucket === "pending-docs" &&
        typeof f.storage_path === "string" &&
        isSafeStoragePath(f.storage_path)
      ) {
        pendingPathSet.add(f.storage_path);
      }
    }
  }

  return {
    docIds: Array.from(docIdSet),
    pendingPaths: Array.from(pendingPathSet),
  };
}

async function executeCascadeCleanup(targets: CascadeCleanupTargets): Promise<number> {
  if (!isServiceRoleConfigured()) return 0;
  const adminClient = createAdminSupabaseClient();
  let removedCount = 0;

  if (targets.docIds.length > 0) {
    try {
      await removeLiveDocuments(targets.docIds);
      removedCount += targets.docIds.length;
    } catch (err) {
      console.error("[executeCascadeCleanup:liveDocs]", err);
    }
  }

  if (targets.pendingPaths.length > 0) {
    try {
      const safePaths = await filterUnreferencedPendingPaths(adminClient, targets.pendingPaths);
      for (let i = 0; i < safePaths.length; i += 100) {
        const { error: rmErr } = await adminClient.storage
          .from("pending-docs")
          .remove(safePaths.slice(i, i + 100));
        if (rmErr) {
          console.error("[executeCascadeCleanup:pendingDocs]", rmErr);
        }
      }
      removedCount += safePaths.length;
    } catch (err) {
      console.error("[executeCascadeCleanup:pendingDocs]", err);
    }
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
      const rows = await fetchAllRows<{ id: string }>((from, to) =>
        adminClient.from(table).select("id").order("id", { ascending: true }).range(from, to)
      );
      existingIdsByType.set(table, new Set(rows.map((r) => r.id)));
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

function normalizeScopeBranchIds(row: {
  branch_ids?: unknown;
  branch_id?: string | null;
}): string[] | null {
  if (Array.isArray(row.branch_ids) && row.branch_ids.length > 0) {
    return Array.from(new Set(row.branch_ids as string[]));
  }
  return row.branch_id ? [row.branch_id] : null;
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
  const admin = await requireAdmin();

  try {
    if (!VALID_ENTITY_TYPES.includes(input.entityType)) {
      return { ok: false, message: "Invalid content section." };
    }
    if (input.targetId && !isValidUuid(input.targetId)) {
      return { ok: false, message: "Invalid target item identifier." };
    }
    if (input.pendingEditId && !isValidUuid(input.pendingEditId)) {
      return { ok: false, message: "Invalid draft identifier." };
    }

    const parsed = validatePayloadByType(input.entityType, input.payload) as Record<string, any>;
    const validFiles = z.array(pendingFileMetaSchema).max(20).parse(input.uploadedFiles ?? []);
    const removedIds = z
      .array(z.string().uuid())
      .max(50)
      .parse(input.removedDocumentIds ?? []);

    // Verify ownership of uploaded file paths
    for (const file of validFiles) {
      if (file.bucket === "public-docs" && admin.profile.role !== "main_admin") {
        return { ok: false, message: "Sub-admins must upload files to pending storage." };
      }
      if (!isOwnedStoragePath(file.storage_path, admin.userId)) {
        return { ok: false, message: "Invalid uploaded file reference." };
      }
    }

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

    // If updating an existing live item, verify permission on the EXISTING row's scope too
    if (input.targetId && admin.profile.role !== "main_admin") {
      const selectCols = SUBJECT_SCOPED_ENTITIES.has(input.entityType)
        ? "semester_id, branch_id, branch_ids, subject_id"
        : "semester_id, branch_id, branch_ids";
      const { data: existingRow } = await supabase
        .from(input.entityType)
        .select(selectCols)
        .eq("id", input.targetId)
        .maybeSingle();

      if (!existingRow) {
        return { ok: false, message: "Target item not found." };
      }
      const existingRecord = existingRow as unknown as {
        semester_id: string | null;
        branch_id: string | null;
        branch_ids: string[] | null;
        subject_id?: string | null;
      };
      const existingBranchIds = normalizeScopeBranchIds(existingRecord);
      const canManageExisting = canAdminManageBranches(
        admin,
        input.entityType,
        existingBranchIds,
        existingRecord.semester_id ?? null,
        existingRecord.subject_id ?? null
      );
      if (!canManageExisting) {
        return {
          ok: false,
          message: "You do not have permission to modify the existing item.",
        };
      }
    }

    // Main Admin publishes directly to live tables
    const trimmedSummaryNote = input.summaryNote?.trim().slice(0, 500) || null;

    if (admin.profile.role === "main_admin" && input.submitMode === "publish") {
      if (validFiles.some((f) => f.bucket === "pending-docs") && !isServiceRoleConfigured()) {
        return {
          ok: false,
          message: "Server storage configuration is missing to promote uploaded files.",
        };
      }

      let liveId = input.targetId ?? null;
      let wasUpdated = false;
      let createdNewLiveRow = false;
      let prevLiveRow: Record<string, unknown> | null = null;
      if (liveId) {
        const { data: existingRow, error: existingErr } = await supabase
          .from(input.entityType)
          .select("*")
          .eq("id", liveId)
          .maybeSingle();
        if (existingErr) {
          console.error("[saveContentAction:selectBeforeUpdate]", existingErr);
          return { ok: false, message: "Could not load existing item. Please try again." };
        }
        if (existingRow) {
          prevLiveRow = existingRow as Record<string, unknown>;
        }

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
        if (error) {
          console.error("[saveContentAction:update]", error);
          return { ok: false, message: "Could not update item. Please try again." };
        }
        if (updated) {
          wasUpdated = true;
        } else {
          // Original live item was deleted while this draft existed; publish as a new live row.
          prevLiveRow = null;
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
        if (error || !data) {
          console.error("[saveContentAction:insert]", error);
          return { ok: false, message: "Could not publish item. Please try again." };
        }
        liveId = data.id;
        createdNewLiveRow = true;
      }

      const insertedDirectDocIds: string[] = [];
      const promotedDocIds: string[] = [];
      const rollbackLiveWrite = async () => {
        if (promotedDocIds.length > 0 && liveId && isServiceRoleConfigured()) {
          try {
            await removeLiveDocuments(promotedDocIds, {
              entityType: input.entityType,
              entityId: liveId,
            });
          } catch (promoRbErr) {
            console.error("[saveContentAction:rollbackPromotedDocs]", promoRbErr);
          }
        }
        if (insertedDirectDocIds.length > 0) {
          const { error: docRbErr } = await supabase
            .from("documents")
            .delete()
            .in("id", insertedDirectDocIds);
          if (docRbErr) {
            console.error("[saveContentAction:rollbackDirectDocs]", docRbErr);
          }
        }
        if (!liveId) return;
        if (createdNewLiveRow) {
          const { error: rbErr } = await supabase.from(input.entityType).delete().eq("id", liveId);
          if (rbErr) {
            console.error("[saveContentAction:rollbackLiveRow]", rbErr);
          }
        } else if (wasUpdated && prevLiveRow) {
          const restorePayload = { ...prevLiveRow };
          delete restorePayload.id;
          delete restorePayload.created_at;
          const { error: rbErr } = await supabase
            .from(input.entityType)
            .update(restorePayload)
            .eq("id", liveId);
          if (rbErr) {
            console.error("[saveContentAction:rollbackLiveUpdate]", rbErr);
          }
        }
      };

      let promotedStagingPaths: string[] = [];
      if (validFiles.length > 0 && liveId) {
        if (isServiceRoleConfigured()) {
          try {
            promotedStagingPaths = await promotePendingFiles(
              input.entityType,
              liveId,
              validFiles,
              admin.userId,
              true,
              true,
              promotedDocIds
            );
          } catch (promoteErr) {
            await rollbackLiveWrite();
            throw promoteErr;
          }
        } else {
          // Direct public-docs upload fallback when already in public-docs
          for (const file of validFiles) {
            if (file.bucket === "public-docs") {
              const { data: docRow, error: docErr } = await supabase
                .from("documents")
                .insert({
                  entity_type: input.entityType,
                  entity_id: liveId,
                  bucket: "public-docs",
                  storage_path: file.storage_path,
                  file_name: file.file_name,
                  mime_type: file.mime_type,
                  size_bytes: file.size_bytes,
                  uploaded_by: admin.userId,
                })
                .select("id")
                .single();
              if (docErr || !docRow) {
                console.error("[saveContentAction:docInsert]", docErr);
                await rollbackLiveWrite();
                return {
                  ok: false,
                  message: `Could not attach "${file.file_name}". Changes were rolled back.`,
                };
              }
              insertedDirectDocIds.push(docRow.id);
            }
          }
        }
      }

      if (removedIds.length > 0 && liveId && isServiceRoleConfigured()) {
        try {
          await removeLiveDocuments(removedIds, {
            entityType: input.entityType,
            entityId: liveId,
          });
        } catch (removeErr) {
          await rollbackLiveWrite();
          throw removeErr;
        }
      }

      let draftFinalizeFailed = false;
      if (input.pendingEditId) {
        const { error: draftFinalizeErr } = await supabase
          .from("pending_edits")
          .update({
            status: "approved",
            reviewed_by: admin.userId,
            reviewed_at: new Date().toISOString(),
            review_note: trimmedSummaryNote || "Published directly from draft.",
          })
          .eq("id", input.pendingEditId)
          .eq("submitted_by", admin.userId)
          .in("status", ["draft", "rejected"]);
        if (draftFinalizeErr) {
          console.error("[saveContentAction:finalizeDraft]", draftFinalizeErr);
          draftFinalizeFailed = true;
        }
      }

      if (promotedStagingPaths.length > 0 && isServiceRoleConfigured()) {
        const adminClient = createAdminSupabaseClient();
        const safePaths = await filterUnreferencedPendingPaths(adminClient, promotedStagingPaths);
        for (let i = 0; i < safePaths.length; i += 100) {
          const { error: rmErr } = await adminClient.storage
            .from("pending-docs")
            .remove(safePaths.slice(i, i + 100));
          if (rmErr) {
            console.error("[saveContentAction:cleanupStaging]", rmErr);
          }
        }
      }
      if (draftFinalizeFailed) {
        revalidateContentEntity(input.entityType);
        return {
          ok: false,
          message: "Published live, but could not mark the original draft as published. Please refresh your drafts list.",
        };
      }

      await writeAuditLog({
        actor_id: admin.userId,
        actor_email: admin.email,
        action: wasUpdated ? "update" : "publish",
        entity_type: input.entityType,
        entity_id: liveId,
        metadata: { summary: trimmedSummaryNote },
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
      summary_note: trimmedSummaryNote,
      status: targetStatus,
      submitted_by: admin.userId,
      submitted_at: targetStatus === "pending" ? new Date().toISOString() : null,
      reviewed_by: null,
      reviewed_at: null,
      ...(targetStatus === "pending" ? { review_note: null } : {}),
    };

    if (input.pendingEditId) {
      const { data: updatedDraft, error } = await supabase
        .from("pending_edits")
        .update(row)
        .eq("id", input.pendingEditId)
        .eq("submitted_by", admin.userId)
        .in("status", ["draft", "rejected"])
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[saveContentAction:updateDraft]", error);
        return { ok: false, message: "Could not update submission." };
      }
      if (!updatedDraft) {
        return {
          ok: false,
          message: "Only your own draft or rejected submissions can be edited.",
        };
      }
      revalidateTag("admin-badges");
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
    if (error) {
      console.error("[saveContentAction:insertDraft]", error);
      return { ok: false, message: "Could not save submission." };
    }

    revalidateTag("admin-badges");
    revalidatePath("/admin", "layout");
    return {
      ok: true,
      message:
        targetStatus === "draft"
          ? "Saved to your drafts."
          : "Submitted for Main Admin approval. Live site remains unchanged until approved.",
      id: data?.id,
    };
  } catch (err: unknown) {
    unstable_rethrow(err);
    if (err instanceof z.ZodError) {
      return { ok: false, message: err.issues[0]?.message ?? "Please check your inputs." };
    }
    console.error("[saveContentAction]", err);
    return { ok: false, message: "Unexpected error saving entry." };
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

  if (!VALID_ENTITY_TYPES.includes(input.entityType)) {
    return { ok: false, message: "Invalid content section." };
  }
  if (!isValidUuid(input.targetId)) {
    return { ok: false, message: "Invalid item identifier." };
  }

  const supabase = await createServerSupabaseClient();

  // Fetch actual live row so Sub-Admin cannot spoof scope fields
  const selectCols = SUBJECT_SCOPED_ENTITIES.has(input.entityType)
    ? "id, session_id, semester_id, branch_id, branch_ids, subject_id"
    : "id, session_id, semester_id, branch_id, branch_ids";
  const { data: liveRow, error: fetchErr } = await supabase
    .from(input.entityType)
    .select(selectCols)
    .eq("id", input.targetId)
    .maybeSingle();

  if (fetchErr || !liveRow) {
    return { ok: false, message: "Item not found or already deleted." };
  }

  const liveRecord = liveRow as unknown as {
    id: string;
    session_id: string;
    semester_id: string | null;
    branch_id: string | null;
    branch_ids: string[] | null;
    subject_id?: string | null;
  };
  const liveBranchIds = normalizeScopeBranchIds(liveRecord);

  if (
    !canAdminManageBranches(
      admin,
      input.entityType,
      liveBranchIds,
      liveRecord.semester_id ?? null,
      liveRecord.subject_id ?? null
    )
  ) {
    return { ok: false, message: "You do not have permission for this item." };
  }

  const safeLabel = input.label.trim().slice(0, 200) || "Item";

  if (admin.profile.role === "main_admin") {
    const { data: docs, error: docsErr } = await supabase
      .from("documents")
      .select("id")
      .eq("entity_type", input.entityType)
      .eq("entity_id", input.targetId);
    if (docsErr) {
      console.error("[deleteOrRequestDeleteAction:selectDocs]", docsErr);
      return { ok: false, message: "Could not inspect linked attachments before deleting." };
    }

    const { data: deletedRow, error } = await supabase
      .from(input.entityType)
      .delete()
      .eq("id", input.targetId)
      .select("id")
      .maybeSingle();
    if (error) {
      console.error("[deleteOrRequestDeleteAction:delete]", error);
      return { ok: false, message: "Could not delete item." };
    }
    if (!deletedRow) {
      return { ok: false, message: "Item was already deleted." };
    }

    if (docs && docs.length > 0 && isServiceRoleConfigured()) {
      try {
        await removeLiveDocuments(
          docs.map((d) => d.id),
          { entityType: input.entityType, entityId: input.targetId }
        );
      } catch (cleanupErr) {
        console.error("[deleteOrRequestDeleteAction:cleanupDocs]", cleanupErr);
      }
    }

    await writeAuditLog({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "delete",
      entity_type: input.entityType,
      entity_id: input.targetId,
      metadata: { label: safeLabel },
    });

    revalidateContentEntity(input.entityType);
    return { ok: true, message: "Deleted from live portal." };
  }

  // Sub-admin submits a delete request for approval using verified live scope
  const { error } = await supabase.from("pending_edits").insert({
    entity_type: input.entityType,
    target_id: input.targetId,
    action: "delete",
    session_id: liveRecord.session_id,
    semester_id: liveRecord.semester_id ?? null,
    branch_id: liveRecord.branch_id ?? null,
    branch_ids: liveBranchIds,
    subject_id: liveRecord.subject_id ?? null,
    payload: { _delete_label: safeLabel },
    pending_files: [],
    removed_document_ids: [],
    summary_note: `Delete request: ${safeLabel}`,
    status: "pending",
    submitted_by: admin.userId,
    submitted_at: new Date().toISOString(),
  });
  if (error) {
    console.error("[deleteOrRequestDeleteAction:request]", error);
    return { ok: false, message: "Could not submit delete request." };
  }

  revalidateTag("admin-badges");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Delete request sent for Main Admin approval." };
}

export async function approvePendingEditAction(
  pendingEditId: string,
  reviewNote?: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();

  if (!isValidUuid(pendingEditId)) {
    return { ok: false, message: "Invalid submission identifier." };
  }
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "Server storage configuration is missing to approve submissions.",
    };
  }

  const adminClient = createAdminSupabaseClient();

  // Atomically claim the pending submission so concurrent approvals cannot race.
  // Also allow reclaiming a stale 'processing' row (>5 min old) left by a prior crash.
  let { data: edit, error: claimErr } = await adminClient
    .from("pending_edits")
    .update({ status: "processing", processing_started_at: new Date().toISOString() })
    .eq("id", pendingEditId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();

  if (!claimErr && !edit) {
    const staleCutoffIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const reclaimRes = await adminClient
      .from("pending_edits")
      .update({
        status: "processing",
        processing_started_at: new Date().toISOString(),
      })
      .eq("id", pendingEditId)
      .eq("status", "processing")
      .eq("manual_review_required", false)
      .or(
        `processing_started_at.lt.${staleCutoffIso},and(processing_started_at.is.null,updated_at.lt.${staleCutoffIso})`
      )
      .select("*")
      .maybeSingle();
    edit = reclaimRes.data;
    claimErr = reclaimRes.error;
  }

  if (claimErr) {
    console.error("[approvePendingEditAction:claim]", claimErr);
    return { ok: false, message: "Could not claim pending submission." };
  }
  if (!edit) {
    return { ok: false, message: "Pending submission not found or already processed." };
  }

  let createdLiveId: string | null = null;
  let updatedLiveRollback: { id: string; fields: Record<string, unknown> } | null = null;
  const promotedDocIds: string[] = [];
  let resolvedEntityType: ContentEntityType | null = null;

  const sameBranchScope = (a: string[] | null, b: string[] | null): boolean => {
    const normA = a && a.length > 0 ? Array.from(new Set(a)).sort() : [];
    const normB = b && b.length > 0 ? Array.from(new Set(b)).sort() : [];
    if (normA.length !== normB.length) return false;
    return normA.every((val, idx) => val === normB[idx]);
  };

  try {
    const entityType = edit.entity_type as ContentEntityType;
    if (!VALID_ENTITY_TYPES.includes(entityType)) {
      throw new Error("Invalid content section on submission.");
    }
    resolvedEntityType = entityType;

    let liveId: string | null = edit.target_id;
    if (liveId && !isValidUuid(liveId)) {
      throw new Error("Invalid target identifier on submission.");
    }

    const isSubjectScoped =
      entityType !== "opportunities" && entityType !== "announcements";
    const editBranchIds = normalizeScopeBranchIds({
      branch_ids: edit.branch_ids,
      branch_id: edit.branch_id,
    });
    const trimmedSummaryNote =
      typeof edit.summary_note === "string" && edit.summary_note.trim()
        ? edit.summary_note.trim().slice(0, 500)
        : null;
    const isInternalSyllabusQueueLabel =
      entityType === "syllabus_topics" &&
      trimmedSummaryNote !== null &&
      (/^(?:Quick status: )?Mark ".*" as (upcoming|ongoing|completed)$/.test(trimmedSummaryNote) ||
        /^(?:Bulk add \(Unit \d+\)|Unit \d+):\s/.test(trimmedSummaryNote));
    const studentUpdateNote = isInternalSyllabusQueueLabel ? null : trimmedSummaryNote;

    const verifyLiveTargetScope = async (targetId: string) => {
      const scopeCols = isSubjectScoped
        ? "id, session_id, semester_id, branch_id, branch_ids, subject_id"
        : "id, session_id, semester_id, branch_id, branch_ids";
      const { data: liveRow, error: liveErr } = await adminClient
        .from(entityType)
        .select(scopeCols)
        .eq("id", targetId)
        .maybeSingle();
      if (liveErr) {
        console.error("[approvePendingEditAction:verifyTarget]", liveErr);
        throw new Error("Could not verify target record scope.");
      }
      if (!liveRow) return null;
      const rec = liveRow as unknown as {
        session_id: string;
        semester_id?: string | null;
        branch_id?: string | null;
        branch_ids?: string[] | null;
        subject_id?: string | null;
      };
      const liveBranchIds = normalizeScopeBranchIds(rec);
      if (
        rec.session_id !== edit.session_id ||
        (rec.semester_id ?? null) !== (edit.semester_id ?? null) ||
        (isSubjectScoped && (rec.subject_id ?? null) !== (edit.subject_id ?? null)) ||
        !sameBranchScope(liveBranchIds, editBranchIds)
      ) {
        throw new Error("Submission target scope does not match the live record.");
      }
      return rec;
    };

    const buildValidatedPayload = (): Record<string, unknown> => {
      const parsed = validatePayloadByType(
        entityType,
        edit.payload as Record<string, unknown>
      ) as Record<string, unknown>;
      const payloadBranchIds = normalizeScopeBranchIds({
        branch_ids: parsed.branch_ids,
        branch_id: (parsed.branch_id as string | null | undefined) ?? null,
      });
      const payloadSessionId = (parsed.session_id as string | null | undefined) ?? null;
      const payloadSemesterId = (parsed.semester_id as string | null | undefined) ?? null;
      const payloadSubjectId = (parsed.subject_id as string | null | undefined) ?? null;

      if (
        payloadSessionId !== edit.session_id ||
        payloadSemesterId !== (edit.semester_id ?? null) ||
        (isSubjectScoped && payloadSubjectId !== (edit.subject_id ?? null)) ||
        !sameBranchScope(payloadBranchIds, editBranchIds)
      ) {
        throw new Error("Submission payload scope does not match the validated queue scope.");
      }

      return {
        ...parsed,
        branch_id: editBranchIds && editBranchIds.length === 1 ? editBranchIds[0] : null,
        branch_ids: editBranchIds,
      };
    };

    if (edit.action === "delete" && liveId) {
      await verifyLiveTargetScope(liveId);
      const { data: docs, error: docsErr } = await adminClient
        .from("documents")
        .select("id")
        .eq("entity_type", entityType)
        .eq("entity_id", liveId);
      if (docsErr) {
        console.error("[approvePendingEditAction:selectDeleteDocs]", docsErr);
        throw new Error("Could not inspect linked attachments before deleting.");
      }
      const { data: deletedRow, error } = await adminClient
        .from(entityType)
        .delete()
        .eq("id", liveId)
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[approvePendingEditAction:delete]", error);
        throw new Error("Could not delete target item.");
      }
      if (deletedRow && docs && docs.length > 0) {
        try {
          await removeLiveDocuments(
            docs.map((d) => d.id),
            { entityType, entityId: liveId }
          );
        } catch (cleanupErr) {
          console.error("[approvePendingEditAction:cleanupDeleteDocs]", cleanupErr);
        }
      }
    } else if (edit.action === "update" && liveId) {
      await verifyLiveTargetScope(liveId);
      const { data: prevLiveRow, error: prevErr } = await adminClient
        .from(entityType)
        .select("*")
        .eq("id", liveId)
        .maybeSingle();
      if (prevErr) {
        console.error("[approvePendingEditAction:snapshotPrev]", prevErr);
        throw new Error("Could not snapshot target record before updating.");
      }
      const normalizedPayload = buildValidatedPayload();
      const { data: updated, error } = await adminClient
        .from(entityType)
        .update({
          ...normalizedPayload,
          ...(studentUpdateNote !== null ? { update_note: studentUpdateNote } : {}),
          approved_by: admin.userId,
        })
        .eq("id", liveId)
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[approvePendingEditAction:update]", error);
        throw new Error("Could not update live item.");
      }
      if (updated && prevLiveRow && typeof prevLiveRow === "object") {
        const prevCopy = { ...(prevLiveRow as Record<string, unknown>) };
        delete prevCopy.id;
        delete prevCopy.created_at;
        delete prevCopy.updated_at;
        updatedLiveRollback = { id: liveId, fields: prevCopy };
      }
      if (!updated) {
        // Original live row was deleted before approval; insert as a new live entry.
        const { data: inserted, error: insertErr } = await adminClient
          .from(entityType)
          .insert({
            ...normalizedPayload,
            update_note: studentUpdateNote,
            published_by: edit.submitted_by,
            approved_by: admin.userId,
          })
          .select("id")
          .single();
        if (insertErr || !inserted) {
          console.error("[approvePendingEditAction:insertFallback]", insertErr);
          throw new Error("Could not publish item.");
        }
        liveId = inserted.id;
        createdLiveId = inserted.id;
      }
    } else if (edit.action === "create") {
      const normalizedPayload = buildValidatedPayload();
      const { data: inserted, error } = await adminClient
        .from(entityType)
        .insert({
          ...normalizedPayload,
          update_note: studentUpdateNote,
          published_by: edit.submitted_by,
          approved_by: admin.userId,
        })
        .select("id")
        .single();
      if (error || !inserted) {
        console.error("[approvePendingEditAction:create]", error);
        throw new Error("Could not publish item.");
      }
      liveId = inserted.id;
      createdLiveId = inserted.id;
    }

    let promotedStagingPaths: string[] = [];
    const removedIds =
      edit.action !== "delete" && liveId && Array.isArray(edit.removed_document_ids)
        ? (edit.removed_document_ids as string[])
        : [];
    if (edit.action !== "delete" && liveId) {
      const files = Array.isArray(edit.pending_files)
        ? (edit.pending_files as PendingFileMeta[])
        : [];
      if (files.length > 0) {
        promotedStagingPaths = await promotePendingFiles(
          entityType,
          liveId,
          files,
          edit.submitted_by,
          false,
          true,
          promotedDocIds
        );
      }
    }

    const safeReviewNote = reviewNote?.trim().slice(0, 1000) || null;
    const finalizePayload = {
      status: "approved",
      reviewed_by: admin.userId,
      reviewed_at: new Date().toISOString(),
      review_note: safeReviewNote,
    };
    let { error: finalErr } = await adminClient
      .from("pending_edits")
      .update(finalizePayload)
      .eq("id", pendingEditId)
      .eq("status", "processing");

    if (finalErr) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const retryRes = await adminClient
        .from("pending_edits")
        .update(finalizePayload)
        .eq("id", pendingEditId)
        .eq("status", "processing");
      finalErr = retryRes.error;
    }

    if (finalErr) {
      console.error("[approvePendingEditAction:finalize]", finalErr);
      if (createdLiveId) {
        throw new Error(
          "Could not finalize approval status; rolled back the new live record so you can safely retry."
        );
      }
      const { error: lockErr } = await adminClient
        .from("pending_edits")
        .update({ manual_review_required: true })
        .eq("id", pendingEditId)
        .eq("status", "processing");
      if (lockErr) {
        console.error("[approvePendingEditAction:lockFinalizeFailure]", lockErr);
      }
      revalidateContentEntity(entityType);
      return {
        ok: false,
        message:
          "Content was published, but updating the approval queue status failed. This item has been locked for manual review so retrying cannot duplicate attachments.",
      };
    }

    // Defer live document removals until after finalize succeeds so failed approvals never destroy attachments
    let removedDocsFailed = false;
    if (removedIds.length > 0 && liveId) {
      try {
        await removeLiveDocuments(removedIds, { entityType, entityId: liveId });
      } catch (rmDocErr) {
        removedDocsFailed = true;
        console.error("[approvePendingEditAction:removeLiveDocuments]", rmDocErr);
      }
    }

    // Clean up promoted pending-docs sources only after live documents and finalize succeed (H4)
    if (promotedStagingPaths.length > 0) {
      const safePaths = await filterUnreferencedPendingPaths(adminClient, promotedStagingPaths);
      for (let i = 0; i < safePaths.length; i += 100) {
        const { error: rmErr } = await adminClient.storage
          .from("pending-docs")
          .remove(safePaths.slice(i, i + 100));
        if (rmErr) {
          console.error("[approvePendingEditAction:cleanupStaging]", rmErr);
        }
      }
    }

    await writeAuditLog({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "approve",
      entity_type: entityType,
      entity_id: liveId,
      metadata: {
        pending_edit_id: pendingEditId,
        edit_action: edit.action,
        submitted_by: edit.submitted_by,
        review_note: safeReviewNote,
        ...(removedDocsFailed ? { removed_docs_cleanup_failed: true } : {}),
      },
    });

    revalidateContentEntity(entityType);
    return {
      ok: true,
      message: removedDocsFailed
        ? "Approved and published, but some removed attachments could not be deleted — please verify the item's files."
        : "Approved and published to the student portal.",
    };
  } catch (err: unknown) {
    unstable_rethrow(err);
    // Roll back any newly inserted live row so a retry cannot create duplicates
    let rollbackFailed = false;
    if (createdLiveId && resolvedEntityType) {
      try {
        const { data: partialDocs, error: partialDocsErr } = await adminClient
          .from("documents")
          .select("id")
          .eq("entity_type", resolvedEntityType)
          .eq("entity_id", createdLiveId);
        if (partialDocsErr) {
          rollbackFailed = true;
          console.error("[approvePendingEditAction:rollbackDocsSelect]", partialDocsErr);
        } else if (partialDocs && partialDocs.length > 0) {
          await removeLiveDocuments(
            partialDocs.map((d) => d.id),
            { entityType: resolvedEntityType, entityId: createdLiveId }
          );
        }
        const { error: delLiveErr } = await adminClient
          .from(resolvedEntityType)
          .delete()
          .eq("id", createdLiveId);
        if (delLiveErr) {
          rollbackFailed = true;
          console.error("[approvePendingEditAction:rollbackDeleteLive]", delLiveErr);
        }
      } catch (rollbackErr) {
        rollbackFailed = true;
        console.error("[approvePendingEditAction:rollback]", rollbackErr);
      }
    } else if (updatedLiveRollback && resolvedEntityType) {
      try {
        if (promotedDocIds.length > 0) {
          await removeLiveDocuments(promotedDocIds, {
            entityType: resolvedEntityType,
            entityId: updatedLiveRollback.id,
          });
        }
        const { error: restoreErr } = await adminClient
          .from(resolvedEntityType)
          .update(updatedLiveRollback.fields)
          .eq("id", updatedLiveRollback.id);
        if (restoreErr) {
          rollbackFailed = true;
          console.error("[approvePendingEditAction:rollbackUpdate]", restoreErr);
        }
      } catch (rollbackErr) {
        rollbackFailed = true;
        console.error("[approvePendingEditAction:rollbackUpdate]", rollbackErr);
      }
    }
    if (rollbackFailed) {
      const { error: lockErr } = await adminClient
        .from("pending_edits")
        .update({ manual_review_required: true })
        .eq("id", pendingEditId)
        .eq("status", "processing");
      if (lockErr) {
        console.error("[approvePendingEditAction:lockRollbackFailure]", lockErr);
      }
      console.error("[approvePendingEditAction]", err);
      const baseMsg = err instanceof Error ? err.message : "Approval failed.";
      return {
        ok: false,
        message: `${baseMsg} Automatic rollback could not be fully verified — keeping this item locked for manual review so retrying cannot create duplicates. Please inspect the live list before retrying.`,
      };
    }
    // Release claim back to pending on failure
    const { error: resetErr } = await adminClient
      .from("pending_edits")
      .update({ status: "pending" })
      .eq("id", pendingEditId)
      .eq("status", "processing");
    if (resetErr) {
      console.error("[approvePendingEditAction:resetPending]", resetErr);
    }
    console.error("[approvePendingEditAction]", err);
    const baseMsg = err instanceof Error ? err.message : "Approval failed.";
    return {
      ok: false,
      message: resetErr
        ? `${baseMsg} (Also failed to release the processing lock — wait 5 minutes or refresh to retry.)`
        : baseMsg,
    };
  }
}

export async function rejectPendingEditAction(
  pendingEditId: string,
  reviewNote: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  if (!isValidUuid(pendingEditId)) {
    return { ok: false, message: "Invalid submission identifier." };
  }

  const safeReviewNote = reviewNote.trim().slice(0, 1000);
  const supabase = await createServerSupabaseClient();
  const { data: updated, error } = await supabase
    .from("pending_edits")
    .update({
      status: "rejected",
      reviewed_by: admin.userId,
      reviewed_at: new Date().toISOString(),
      review_note: safeReviewNote || "Please revise and resubmit.",
    })
    .eq("id", pendingEditId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[rejectPendingEditAction]", error);
    return { ok: false, message: "Could not reject submission." };
  }
  if (!updated) {
    return { ok: false, message: "Submission is no longer pending." };
  }

  await writeAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "reject",
    entity_type: "pending_edits",
    entity_id: pendingEditId,
    metadata: { review_note: safeReviewNote || null },
  });

  revalidateTag("admin-badges");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Returned to sub-admin with your note." };
}

export async function deleteDraftAction(
  pendingEditId: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  if (!isValidUuid(pendingEditId)) {
    return { ok: false, message: "Invalid submission identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: deleted, error } = await supabase
    .from("pending_edits")
    .delete()
    .eq("id", pendingEditId)
    .eq("submitted_by", admin.userId)
    .in("status", ["draft", "approved", "rejected"])
    .select("status, pending_files")
    .maybeSingle();

  if (error) {
    console.error("[deleteDraftAction]", error);
    return { ok: false, message: "Could not delete draft." };
  }
  if (!deleted) {
    return {
      ok: false,
      message: "Only your drafts and reviewed (approved or rejected) submissions can be deleted.",
    };
  }

  // Clean up any leftover staging files owned by this admin in pending-docs
  const pendingFiles = Array.isArray(deleted.pending_files)
    ? (deleted.pending_files as PendingFileMeta[])
    : [];
  const stagingPaths = pendingFiles
    .filter(
      (f) =>
        f.bucket === "pending-docs" &&
        typeof f.storage_path === "string" &&
        isOwnedStoragePath(f.storage_path, admin.userId)
    )
    .map((f) => f.storage_path);
  if (stagingPaths.length > 0 && isServiceRoleConfigured()) {
    const adminClient = createAdminSupabaseClient();
    const safePaths = await filterUnreferencedPendingPaths(adminClient, stagingPaths);
    for (let i = 0; i < safePaths.length; i += 100) {
      const { error: rmErr } = await adminClient.storage
        .from("pending-docs")
        .remove(safePaths.slice(i, i + 100));
      if (rmErr) {
        console.error("[deleteDraftAction:cleanupPending]", rmErr);
      }
    }
  }

  revalidateTag("admin-badges");
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message:
      deleted.status === "draft"
        ? "Draft deleted."
        : "Submission removed from your history.",
  };
}

const clearReviewedModeSchema = z.enum(["approved", "rejected", "all_reviewed"]);

export async function clearReviewedSubmissionsAction(
  mode: "approved" | "rejected" | "all_reviewed" = "approved"
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  const parsedMode = clearReviewedModeSchema.safeParse(mode);
  if (!parsedMode.success) {
    return { ok: false, message: "Invalid clear mode." };
  }
  const safeMode = parsedMode.data;
  const supabase = await createServerSupabaseClient();
  const statuses =
    safeMode === "approved"
      ? ["approved"]
      : safeMode === "rejected"
        ? ["rejected"]
        : ["approved", "rejected"];

  const { data: deletedRows, error } = await supabase
    .from("pending_edits")
    .delete()
    .eq("submitted_by", admin.userId)
    .in("status", statuses)
    .select("id, pending_files");

  if (error) {
    console.error("[clearReviewedSubmissionsAction:delete]", error);
    return { ok: false, message: "Could not clear submissions." };
  }
  if (!deletedRows || deletedRows.length === 0) {
    return { ok: true, message: "Nothing to clear." };
  }

  const stagingPaths: string[] = [];
  for (const row of deletedRows) {
    const files = Array.isArray(row.pending_files)
      ? (row.pending_files as PendingFileMeta[])
      : [];
    for (const f of files) {
      if (
        f.bucket === "pending-docs" &&
        typeof f.storage_path === "string" &&
        isOwnedStoragePath(f.storage_path, admin.userId)
      ) {
        stagingPaths.push(f.storage_path);
      }
    }
  }
  if (stagingPaths.length > 0 && isServiceRoleConfigured()) {
    const adminClient = createAdminSupabaseClient();
    const safePaths = await filterUnreferencedPendingPaths(adminClient, stagingPaths);
    for (let i = 0; i < safePaths.length; i += 100) {
      const { error: rmErr } = await adminClient.storage
        .from("pending-docs")
        .remove(safePaths.slice(i, i + 100));
      if (rmErr) {
        console.error("[clearReviewedSubmissionsAction:cleanupPending]", rmErr);
      }
    }
  }

  revalidateTag("admin-badges");
  revalidatePath("/admin", "layout");
  const modeLabel =
    mode === "approved" ? "approved" : mode === "rejected" ? "rejected" : "reviewed";
  return {
    ok: true,
    message: `Cleared ${deletedRows.length} ${modeLabel} submission${deletedRows.length === 1 ? "" : "s"}.`,
  };
}

export async function submitDraftAction(
  pendingEditId: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireAdmin();
  if (!isValidUuid(pendingEditId)) {
    return { ok: false, message: "Invalid draft identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: updated, error } = await supabase
    .from("pending_edits")
    .update({
      status: "pending",
      submitted_at: new Date().toISOString(),
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
    })
    .eq("id", pendingEditId)
    .eq("submitted_by", admin.userId)
    .in("status", ["draft", "rejected"])
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[submitDraftAction]", error);
    return { ok: false, message: "Could not submit draft." };
  }
  if (!updated) {
    return { ok: false, message: "Draft not found or already submitted." };
  }

  revalidateTag("admin-badges");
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

  const uniqueBranchIds = Array.from(new Set(parsed.data.branchIds));
  let subjectId = parsed.data.id ?? null;
  let deletedOfferingsBackup: {
    subject_id: string;
    branch_id: string;
    semester_id: string;
    session_id: string;
    professor_name: string | null;
    sort_order: number;
    is_active: boolean;
  }[] = [];
  let previousSubjectMeta: {
    code: string | null;
    name: string;
    short_name: string;
    credits: number | null;
  } | null = null;

  if (subjectId) {
    const { data: prevSub, error: prevSubErr } = await supabase
      .from("subjects")
      .select("code, name, short_name, credits")
      .eq("id", subjectId)
      .maybeSingle();
    if (prevSubErr) {
      console.error("[createSubjectAction:snapshot]", prevSubErr);
      return { ok: false, message: "Could not read existing subject." };
    }
    if (!prevSub) {
      return { ok: false, message: "Subject not found." };
    }
    previousSubjectMeta = {
      code: (prevSub.code as string | null) ?? null,
      name: String(prevSub.name),
      short_name: String(prevSub.short_name),
      credits: typeof prevSub.credits === "number" ? prevSub.credits : null,
    };

    const { data: updatedSubject, error: updErr } = await supabase
      .from("subjects")
      .update({
        code: normalizedCode,
        name: parsed.data.name,
        short_name: parsed.data.short_name,
        credits: parsed.data.credits ?? null,
      })
      .eq("id", subjectId)
      .select("id")
      .maybeSingle();

    if (updErr) {
      if (updErr.code === "23505") {
        return {
          ok: false,
          message: `Subject code "${normalizedCode}" is already used by another subject.`,
        };
      }
      console.error("[createSubjectAction:update]", updErr);
      return { ok: false, message: "Could not update subject." };
    }
    if (!updatedSubject) {
      return { ok: false, message: "Subject not found." };
    }

    const { data: deletedOffs, error: delOffErr } = await supabase
      .from("subject_offerings")
      .delete()
      .eq("subject_id", subjectId)
      .eq("semester_id", parsed.data.semesterId)
      .eq("session_id", parsed.data.sessionId)
      .not("branch_id", "in", `(${uniqueBranchIds.join(",")})`)
      .select("subject_id, branch_id, semester_id, session_id, professor_name, sort_order, is_active");
    if (delOffErr) {
      console.error("[createSubjectAction:deleteOfferings]", delOffErr);
      if (previousSubjectMeta) {
        const { error: restoreSubErr } = await supabase
          .from("subjects")
          .update(previousSubjectMeta)
          .eq("id", subjectId);
        if (restoreSubErr) {
          console.error("[createSubjectAction:restoreSubject]", restoreSubErr);
        }
      }
      return { ok: false, message: "Could not update subject branch links." };
    }
    deletedOfferingsBackup = (deletedOffs ?? []) as typeof deletedOfferingsBackup;
  } else {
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
      console.error("[createSubjectAction:insert]", insErr);
      return { ok: false, message: "Could not save subject." };
    }
    subjectId = inserted.id;
  }

  const offerings = uniqueBranchIds.map((branchId) => ({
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

  if (offErr) {
    console.error("[createSubjectAction:offerings]", offErr);
    if (!parsed.data.id && subjectId) {
      const { error: cleanupErr } = await supabase
        .from("subjects")
        .delete()
        .eq("id", subjectId);
      if (cleanupErr) {
        console.error("[createSubjectAction:rollbackSubject]", cleanupErr);
      }
    } else {
      if (deletedOfferingsBackup.length > 0) {
        const { error: restoreErr } = await supabase
          .from("subject_offerings")
          .upsert(deletedOfferingsBackup, { onConflict: "subject_id,branch_id,semester_id,session_id" });
        if (restoreErr) {
          console.error("[createSubjectAction:restoreOfferings]", restoreErr);
        }
      }
      if (previousSubjectMeta && subjectId) {
        const { error: restoreSubErr } = await supabase
          .from("subjects")
          .update(previousSubjectMeta)
          .eq("id", subjectId);
        if (restoreSubErr) {
          console.error("[createSubjectAction:restoreSubject]", restoreSubErr);
        }
      }
    }
    return { ok: false, message: "Could not link subject to selected branches." };
  }

  await writeAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: parsed.data.id ? "subject_update" : "subject_create",
    entity_type: "subjects",
    entity_id: subjectId,
    metadata: { code: normalizedCode, branch_count: uniqueBranchIds.length },
  });

  revalidateStructure();
  return {
    ok: true,
    message: `${parsed.data.id ? "Updated" : "Saved"} ${parsed.data.short_name} and linked to ${uniqueBranchIds.length} branch(es).`,
  };
}

export async function toggleSemesterActiveAction(
  semesterId: string,
  isActive: boolean
): Promise<{ ok: boolean; message: string }> {
  await requireMainAdmin();
  if (!isValidUuid(semesterId)) {
    return { ok: false, message: "Invalid semester identifier." };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("semesters")
    .update({ is_active: isActive })
    .eq("id", semesterId);
  if (error) {
    console.error("[toggleSemesterActiveAction]", error);
    return { ok: false, message: "Could not update semester status." };
  }
  revalidateStructure();
  return { ok: true, message: isActive ? "Semester activated." : "Semester marked coming soon." };
}

export async function createSessionAction(
  label: string,
  makeCurrent: boolean
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const clean = label.trim().slice(0, 40);
  if (!clean) return { ok: false, message: "Enter a session label (e.g. 2027-28)." };
  const supabase = await createServerSupabaseClient();

  const { data: inserted, error } = await supabase
    .from("academic_sessions")
    .insert({ label: clean, is_current: false })
    .select("id")
    .single();
  if (error || !inserted) {
    if (error?.code === "23505") {
      return { ok: false, message: `Session "${clean}" already exists.` };
    }
    console.error("[createSessionAction]", error);
    return { ok: false, message: "Could not create session." };
  }

  if (makeCurrent) {
    const { error: switchErr } = await supabase.rpc("set_current_academic_session", {
      p_session_id: inserted.id,
    });
    if (switchErr) {
      console.error("[createSessionAction:setCurrent]", switchErr);
      await writeAuditLog({
        actor_id: admin.userId,
        actor_email: admin.email,
        action: "create_session",
        entity_type: "academic_sessions",
        entity_id: inserted.id,
        metadata: { label: clean, make_current: false, set_current_failed: true },
      });
      revalidateStructure();
      return { ok: false, message: `Session ${clean} added, but could not be marked current.` };
    }
  }

  await writeAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "create_session",
    entity_type: "academic_sessions",
    entity_id: inserted.id,
    metadata: { label: clean, make_current: makeCurrent },
  });

  revalidateStructure();
  return { ok: true, message: `Session ${clean} added.` };
}

export async function setCurrentSessionAction(
  sessionId: string,
  label: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  if (!isValidUuid(sessionId)) {
    return { ok: false, message: "Invalid session identifier." };
  }
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase.rpc("set_current_academic_session", {
    p_session_id: sessionId,
  });
  if (error) {
    console.error("[setCurrentSessionAction]", error);
    return { ok: false, message: "Could not switch current session." };
  }

  await writeAuditLog({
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
  if (!isValidUuid(sessionId)) {
    return { ok: false, message: "Invalid session identifier." };
  }
  const supabase = await createServerSupabaseClient();

  const { data: allSessions, error: listErr } = await supabase
    .from("academic_sessions")
    .select("id, is_current, label");
  if (listErr) {
    console.error("[deleteSessionAction:list]", listErr);
    return { ok: false, message: "Could not load academic sessions." };
  }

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

  let cascadeTargets: CascadeCleanupTargets;
  try {
    cascadeTargets = await collectCascadeCleanupTargets("session_id", sessionId);
  } catch (collectErr) {
    console.error("[deleteSessionAction:collectCleanup]", collectErr);
    return { ok: false, message: "Could not inspect linked files before deleting session." };
  }

  const { data: deletedSession, error } = await supabase
    .from("academic_sessions")
    .delete()
    .eq("id", sessionId)
    .eq("is_current", false)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[deleteSessionAction:delete]", error);
    return { ok: false, message: "Could not delete session." };
  }
  if (!deletedSession) {
    return {
      ok: false,
      message: "Session could not be deleted (it may have been marked Current or already removed).",
    };
  }

  let removedFiles = 0;
  try {
    removedFiles = await executeCascadeCleanup(cascadeTargets);
  } catch (cleanupErr) {
    console.error("[deleteSessionAction:cleanup]", cleanupErr);
  }

  const actualLabel = target.label || label;
  await writeAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "session_delete",
    entity_type: "academic_sessions",
    entity_id: sessionId,
    metadata: { label: actualLabel, removed_files: removedFiles },
  });

  revalidateStructure();
  return {
    ok: true,
    message:
      removedFiles > 0
        ? `Deleted session ${actualLabel} and cleaned up ${removedFiles} linked file(s).`
        : `Deleted session ${actualLabel}.`,
  };
}

export async function deleteSubjectAction(
  subjectId: string,
  subjectLabel: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  if (!isValidUuid(subjectId)) {
    return { ok: false, message: "Invalid subject identifier." };
  }
  const supabase = await createServerSupabaseClient();

  let cascadeTargets: CascadeCleanupTargets;
  try {
    cascadeTargets = await collectCascadeCleanupTargets("subject_id", subjectId);
  } catch (collectErr) {
    console.error("[deleteSubjectAction:collectCleanup]", collectErr);
    return { ok: false, message: "Could not inspect linked files before deleting subject." };
  }

  const { data: deletedSubject, error } = await supabase
    .from("subjects")
    .delete()
    .eq("id", subjectId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[deleteSubjectAction]", error);
    return { ok: false, message: "Could not delete subject." };
  }
  if (!deletedSubject) {
    return { ok: false, message: "Subject not found or already deleted." };
  }

  let removedFiles = 0;
  try {
    removedFiles = await executeCascadeCleanup(cascadeTargets);
  } catch (cleanupErr) {
    console.error("[deleteSubjectAction:cleanup]", cleanupErr);
  }

  await writeAuditLog({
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
      message: "Server configuration is missing to create sub-admin accounts.",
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
    console.error("[createSubAdminAction:auth]", authErr);
    return { ok: false, message: "Could not create account. Email may already be in use." };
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

  if (profErr) {
    console.error("[createSubAdminAction:profile]", profErr);
    // Roll back orphaned auth user
    const { error: rollbackAuthErr } = await adminClient.auth.admin.deleteUser(created.user.id);
    if (rollbackAuthErr) {
      console.error("[createSubAdminAction:rollbackAuthUser]", rollbackAuthErr);
    }
    return { ok: false, message: "Could not create admin profile. Please try again." };
  }

  await writeAuditLog({
    actor_id: mainAdmin.userId,
    actor_email: mainAdmin.email,
    action: "sub_admin_create",
    entity_type: "admin_profiles",
    entity_id: created.user.id,
    metadata: { email: parsed.data.email.toLowerCase(), has_all_access: parsed.data.hasAllAccess },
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
  if (!isValidUuid(input.userId)) {
    return { ok: false, message: "Invalid user identifier." };
  }
  if (input.userId === mainAdmin.userId && !input.isActive) {
    return { ok: false, message: "You cannot deactivate your own Main Admin account." };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data: target, error: lookupErr } = await supabase
      .from("admin_profiles")
      .select("user_id, role, email, full_name")
      .eq("user_id", input.userId)
      .maybeSingle();

    if (lookupErr) {
      console.error("[updateSubAdminFlagsAction:lookup]", lookupErr);
      return { ok: false, message: "Could not verify admin account." };
    }
    if (!target) {
      return { ok: false, message: "Admin account not found." };
    }
    if (target.role !== "sub_admin") {
      return { ok: false, message: "Main Admin accounts cannot be modified here." };
    }

    const { data: updated, error } = await supabase
      .from("admin_profiles")
      .update({
        has_all_access: input.hasAllAccess,
        is_active: input.isActive,
      })
      .eq("user_id", input.userId)
      .eq("role", "sub_admin")
      .select("user_id")
      .maybeSingle();

    if (error) {
      console.error("[updateSubAdminFlagsAction]", error);
      return { ok: false, message: "Could not update permissions." };
    }
    if (!updated) {
      return { ok: false, message: "Sub-admin account not found." };
    }

    let sessionRevokeWarn = false;
    if (!input.isActive && isServiceRoleConfigured()) {
      const adminClient = createAdminSupabaseClient();
      const { error: revokeErr } = await adminClient.rpc("revoke_user_sessions", {
        p_user_id: input.userId,
      });
      if (revokeErr) {
        console.error("[updateSubAdminFlagsAction:revokeSessions]", revokeErr);
        sessionRevokeWarn = true;
      }
    }

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: "update_sub_admin_flags",
      entity_type: "admin_profiles",
      entity_id: input.userId,
      metadata: {
        target_email: target.email,
        target_name: target.full_name,
        has_all_access: input.hasAllAccess,
        is_active: input.isActive,
        sessions_revoked: !input.isActive ? !sessionRevokeWarn : undefined,
      },
    });

    revalidatePath("/admin/team");
    return {
      ok: true,
      message: sessionRevokeWarn
        ? "Account deactivated, but active refresh sessions could not be revoked automatically."
        : "Permissions updated.",
    };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[updateSubAdminFlagsAction]", err);
    return { ok: false, message: "Could not update permissions." };
  }
}

const scopePermissionsSchema = z.object({
  can_manage_daily: z.boolean(),
  can_manage_notes: z.boolean(),
  can_manage_assignments: z.boolean(),
  can_manage_syllabus: z.boolean(),
  can_manage_questions: z.boolean(),
  can_manage_exams: z.boolean(),
  can_manage_opportunities: z.boolean(),
  can_manage_announcements: z.boolean(),
});

function hasAnyScopeSection(perms: z.infer<typeof scopePermissionsSchema>): boolean {
  return (
    perms.can_manage_daily ||
    perms.can_manage_notes ||
    perms.can_manage_assignments ||
    perms.can_manage_syllabus ||
    perms.can_manage_questions ||
    perms.can_manage_exams ||
    perms.can_manage_opportunities ||
    perms.can_manage_announcements
  );
}

export async function addAdminScopeAction(input: {
  userId: string;
  branchIds: string[] | null;
  semesterId: string | null;
  subjectId: string | null;
  replaceExisting?: boolean;
  switchToScoped?: boolean;
  can_manage_daily: boolean;
  can_manage_notes: boolean;
  can_manage_assignments: boolean;
  can_manage_syllabus: boolean;
  can_manage_questions: boolean;
  can_manage_exams: boolean;
  can_manage_opportunities: boolean;
  can_manage_announcements: boolean;
}): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();

  const parsed = scopePermissionsSchema
    .extend({
      userId: z.string().uuid("Invalid sub-admin identifier."),
      branchIds: z.array(z.string().uuid("Invalid branch identifier.")).nullable(),
      semesterId: z.string().uuid("Invalid semester identifier.").nullable(),
      subjectId: z.string().uuid("Invalid subject identifier.").nullable(),
      replaceExisting: z.boolean().optional(),
      switchToScoped: z.boolean().optional(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid scope selection." };
  }

  const data = parsed.data;
  if (!hasAnyScopeSection(data)) {
    return { ok: false, message: "Select at least one allowed section." };
  }

  const normalizedBranchIds =
    data.branchIds && data.branchIds.length > 0 ? Array.from(new Set(data.branchIds)) : null;

  if (!normalizedBranchIds && !data.semesterId && !data.subjectId) {
    return {
      ok: false,
      message: "Pick at least one Branch, Semester, or Subject — or use Grant All Access instead.",
    };
  }

  try {
    const supabase = await createServerSupabaseClient();

    const { data: target, error: targetErr } = await supabase
      .from("admin_profiles")
      .select("user_id, role, email, full_name, has_all_access")
      .eq("user_id", data.userId)
      .maybeSingle();

    if (targetErr) {
      console.error("[addAdminScopeAction:target]", targetErr);
      return { ok: false, message: "Could not verify sub-admin account." };
    }
    if (!target || target.role !== "sub_admin") {
      return { ok: false, message: "Scope rules can only be assigned to Sub-Admin accounts." };
    }

    if (normalizedBranchIds) {
      const { data: validBranches, error: branchErr } = await supabase
        .from("branches")
        .select("id")
        .in("id", normalizedBranchIds);
      if (branchErr) {
        console.error("[addAdminScopeAction:branches]", branchErr);
        return { ok: false, message: "Could not validate selected branches." };
      }
      if (!validBranches || validBranches.length !== normalizedBranchIds.length) {
        return { ok: false, message: "One or more selected branches do not exist." };
      }
    }

    const permFields = {
      can_manage_daily: data.can_manage_daily,
      can_manage_notes: data.can_manage_notes,
      can_manage_assignments: data.can_manage_assignments,
      can_manage_syllabus: data.can_manage_syllabus,
      can_manage_questions: data.can_manage_questions,
      can_manage_exams: data.can_manage_exams,
      can_manage_opportunities: data.can_manage_opportunities,
      can_manage_announcements: data.can_manage_announcements,
    };

    const targetBranches: (string | null)[] = normalizedBranchIds ?? [null];
    const shouldSwitchToScoped = Boolean(target.has_all_access && data.switchToScoped);
    let switchedToScoped = false;
    let insertedCount = 0;
    let updatedCount = 0;

    // Prefer atomic DB RPC when migration 026 is applied; fall back to compensating rollback otherwise.
    const rpcRows = targetBranches.map((branchId) => ({
      branch_id: branchId,
      semester_id: data.semesterId,
      subject_id: data.subjectId,
      ...permFields,
    }));
    const { data: rpcResult, error: rpcErr } = await supabase.rpc("replace_admin_scopes", {
      p_user_id: data.userId,
      p_switch_to_scoped: shouldSwitchToScoped,
      p_replace_existing: Boolean(data.replaceExisting),
      p_scopes: rpcRows,
    });

    if (!rpcErr && rpcResult) {
      const summary = rpcResult as { inserted?: number; updated?: number; switched?: boolean };
      insertedCount = Number(summary.inserted ?? 0);
      updatedCount = Number(summary.updated ?? 0);
      switchedToScoped = Boolean(summary.switched ?? shouldSwitchToScoped);
    } else {
      const rpcMissing =
        rpcErr?.code === "42883" ||
        rpcErr?.code === "PGRST202" ||
        rpcErr?.message?.includes("replace_admin_scopes");
      if (rpcErr && !rpcMissing) {
        console.error("[addAdminScopeAction:rpc]", rpcErr);
        return { ok: false, message: "Could not assign scope rule." };
      }

      const { data: priorScopes, error: snapshotErr } = await supabase
        .from("admin_scopes")
        .select(
          "id, user_id, branch_id, semester_id, subject_id, can_manage_daily, can_manage_notes, can_manage_assignments, can_manage_syllabus, can_manage_questions, can_manage_exams, can_manage_opportunities, can_manage_announcements"
        )
        .eq("user_id", data.userId);
      if (snapshotErr) {
        console.error("[addAdminScopeAction:snapshot]", snapshotErr);
        return { ok: false, message: "Could not check existing scope rules." };
      }

      const restoreAllAccessFlag = async () => {
        if (switchedToScoped) {
          await supabase
            .from("admin_profiles")
            .update({ has_all_access: true })
            .eq("user_id", data.userId)
            .eq("role", "sub_admin");
        }
      };

      if (shouldSwitchToScoped) {
        const { error: flagErr } = await supabase
          .from("admin_profiles")
          .update({ has_all_access: false })
          .eq("user_id", data.userId)
          .eq("role", "sub_admin");
        if (flagErr) {
          console.error("[addAdminScopeAction:switchToScoped]", flagErr);
          return { ok: false, message: "Could not switch sub-admin to Scoped Access." };
        }
        switchedToScoped = true;
      }

      if (data.replaceExisting) {
        const { error: delErr } = await supabase
          .from("admin_scopes")
          .delete()
          .eq("user_id", data.userId);
        if (delErr) {
          console.error("[addAdminScopeAction:replaceDelete]", delErr);
          await restoreAllAccessFlag();
          return { ok: false, message: "Could not replace existing scope rules." };
        }

        const rowsToInsert = targetBranches.map((branchId) => ({
          user_id: data.userId,
          branch_id: branchId,
          semester_id: data.semesterId,
          subject_id: data.subjectId,
          ...permFields,
        }));
        const { error: insErr } = await supabase.from("admin_scopes").insert(rowsToInsert);
        if (insErr) {
          console.error("[addAdminScopeAction:replaceInsert]", insErr);
          // Compensating rollback: restore prior scope rows and has_all_access flag
          if (priorScopes && priorScopes.length > 0) {
            const restoreRows = priorScopes.map((row) => ({
              user_id: row.user_id,
              branch_id: row.branch_id,
              semester_id: row.semester_id,
              subject_id: row.subject_id,
              can_manage_daily: row.can_manage_daily,
              can_manage_notes: row.can_manage_notes,
              can_manage_assignments: row.can_manage_assignments,
              can_manage_syllabus: row.can_manage_syllabus,
              can_manage_questions: row.can_manage_questions,
              can_manage_exams: row.can_manage_exams,
              can_manage_opportunities: row.can_manage_opportunities,
              can_manage_announcements: row.can_manage_announcements,
            }));
            await supabase.from("admin_scopes").insert(restoreRows);
          }
          await restoreAllAccessFlag();
          return { ok: false, message: "Could not assign scope rule." };
        }
        insertedCount = rowsToInsert.length;
      } else {
        const toInsert: {
          user_id: string;
          branch_id: string | null;
          semester_id: string | null;
          subject_id: string | null;
          can_manage_daily: boolean;
          can_manage_notes: boolean;
          can_manage_assignments: boolean;
          can_manage_syllabus: boolean;
          can_manage_questions: boolean;
          can_manage_exams: boolean;
          can_manage_opportunities: boolean;
          can_manage_announcements: boolean;
        }[] = [];

        for (const branchId of targetBranches) {
          const match = (priorScopes ?? []).find(
            (row) =>
              (row.branch_id ?? null) === branchId &&
              (row.semester_id ?? null) === data.semesterId &&
              (row.subject_id ?? null) === data.subjectId
          );
          if (match) {
            const { error: updErr } = await supabase
              .from("admin_scopes")
              .update(permFields)
              .eq("id", match.id);
            if (updErr) {
              console.error("[addAdminScopeAction:updateExisting]", updErr);
              await restoreAllAccessFlag();
              return { ok: false, message: "Could not update existing scope rule." };
            }
            updatedCount += 1;
          } else {
            toInsert.push({
              user_id: data.userId,
              branch_id: branchId,
              semester_id: data.semesterId,
              subject_id: data.subjectId,
              ...permFields,
            });
          }
        }

        if (toInsert.length > 0) {
          const { error: insErr } = await supabase.from("admin_scopes").insert(toInsert);
          if (insErr) {
            console.error("[addAdminScopeAction:insert]", insErr);
            await restoreAllAccessFlag();
            if (insErr.code === "23505") {
              return {
                ok: false,
                message: "A matching scope rule already exists for this sub-admin.",
              };
            }
            return { ok: false, message: "Could not assign scope rule." };
          }
          insertedCount = toInsert.length;
        }
      }
    }

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: data.replaceExisting ? "replace_admin_scopes" : "assign_admin_scope",
      entity_type: "admin_scopes",
      entity_id: data.userId,
      metadata: {
        target_email: target.email,
        branch_ids: normalizedBranchIds,
        semester_id: data.semesterId,
        subject_id: data.subjectId,
        replace_existing: Boolean(data.replaceExisting),
        switched_to_scoped: switchedToScoped,
        inserted_count: insertedCount,
        updated_count: updatedCount,
      },
    });

    revalidatePath("/admin/team");

    const parts: string[] = [];
    if (data.replaceExisting) {
      parts.push(
        `Replaced existing rules with ${insertedCount} scope ${insertedCount === 1 ? "rule" : "rules"}`
      );
    } else if (insertedCount > 0 && updatedCount > 0) {
      parts.push(`Added ${insertedCount} and updated ${updatedCount} matching scope rules`);
    } else if (updatedCount > 0) {
      parts.push(
        `Updated ${updatedCount} existing matching scope ${updatedCount === 1 ? "rule" : "rules"}`
      );
    } else {
      parts.push(`Assigned ${insertedCount} scope ${insertedCount === 1 ? "rule" : "rules"}`);
    }
    if (switchedToScoped) {
      parts.push("and switched account to Scoped Access");
    }
    return { ok: true, message: `${parts.join(" ")}.` };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[addAdminScopeAction]", err);
    return { ok: false, message: "Could not assign scope rule." };
  }
}

export async function updateAdminScopeAction(input: {
  scopeId: string;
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
  const mainAdmin = await requireMainAdmin();

  const parsed = scopePermissionsSchema
    .extend({
      scopeId: z.string().uuid("Invalid scope identifier."),
      branchId: z.string().uuid("Invalid branch identifier.").nullable(),
      semesterId: z.string().uuid("Invalid semester identifier.").nullable(),
      subjectId: z.string().uuid("Invalid subject identifier.").nullable(),
    })
    .safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid scope input." };
  }

  const data = parsed.data;
  if (!hasAnyScopeSection(data)) {
    return { ok: false, message: "Select at least one allowed section." };
  }
  if (!data.branchId && !data.semesterId && !data.subjectId) {
    return {
      ok: false,
      message: "Pick at least one Branch, Semester, or Subject — or use Grant All Access instead.",
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data: existing, error: fetchErr } = await supabase
      .from("admin_scopes")
      .select("id, user_id")
      .eq("id", data.scopeId)
      .maybeSingle();

    if (fetchErr) {
      console.error("[updateAdminScopeAction:lookup]", fetchErr);
      return { ok: false, message: "Could not load scope rule." };
    }
    if (!existing) {
      return { ok: false, message: "Scope rule not found or already removed." };
    }

    const { data: targetProfile } = await supabase
      .from("admin_profiles")
      .select("user_id, role, email")
      .eq("user_id", existing.user_id)
      .maybeSingle();

    if (!targetProfile || targetProfile.role !== "sub_admin") {
      return { ok: false, message: "Scope rules can only be updated for Sub-Admin accounts." };
    }

    if (data.branchId) {
      const { data: validBranch } = await supabase
        .from("branches")
        .select("id")
        .eq("id", data.branchId)
        .maybeSingle();
      if (!validBranch) {
        return { ok: false, message: "Selected branch does not exist." };
      }
    }

    const { error: updErr } = await supabase
      .from("admin_scopes")
      .update({
        branch_id: data.branchId,
        semester_id: data.semesterId,
        subject_id: data.subjectId,
        can_manage_daily: data.can_manage_daily,
        can_manage_notes: data.can_manage_notes,
        can_manage_assignments: data.can_manage_assignments,
        can_manage_syllabus: data.can_manage_syllabus,
        can_manage_questions: data.can_manage_questions,
        can_manage_exams: data.can_manage_exams,
        can_manage_opportunities: data.can_manage_opportunities,
        can_manage_announcements: data.can_manage_announcements,
      })
      .eq("id", data.scopeId);

    if (updErr) {
      console.error("[updateAdminScopeAction:update]", updErr);
      if (updErr.code === "23505") {
        return {
          ok: false,
          message: "A rule with this exact Branch, Semester, and Subject already exists for this sub-admin.",
        };
      }
      return { ok: false, message: "Could not update scope rule." };
    }

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: "update_admin_scope",
      entity_type: "admin_scopes",
      entity_id: data.scopeId,
      metadata: {
        user_id: existing.user_id,
        target_email: targetProfile.email,
        branch_id: data.branchId,
        semester_id: data.semesterId,
        subject_id: data.subjectId,
      },
    });

    revalidatePath("/admin/team");
    return { ok: true, message: "Scope rule updated." };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[updateAdminScopeAction]", err);
    return { ok: false, message: "Could not update scope rule." };
  }
}

export async function removeAdminScopeAction(scopeId: string): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();
  if (!isValidUuid(scopeId)) {
    return { ok: false, message: "Invalid scope identifier." };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data: deleted, error } = await supabase
      .from("admin_scopes")
      .delete()
      .eq("id", scopeId)
      .select("id, user_id, branch_id, semester_id, subject_id")
      .maybeSingle();

    if (error) {
      console.error("[removeAdminScopeAction]", error);
      return { ok: false, message: "Could not remove scope." };
    }
    if (!deleted) {
      return { ok: false, message: "Scope rule not found or already removed." };
    }

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: "remove_admin_scope",
      entity_type: "admin_scopes",
      entity_id: scopeId,
      metadata: {
        user_id: deleted.user_id,
        branch_id: deleted.branch_id,
        semester_id: deleted.semester_id,
        subject_id: deleted.subject_id,
      },
    });

    revalidatePath("/admin/team");
    return { ok: true, message: "Scope rule removed." };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[removeAdminScopeAction]", err);
    return { ok: false, message: "Could not remove scope." };
  }
}

export async function deleteSubAdminAction(input: {
  userId: string;
  email: string;
  fullName: string;
}): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();
  if (!isValidUuid(input.userId)) {
    return { ok: false, message: "Invalid user identifier." };
  }
  if (input.userId === mainAdmin.userId) {
    return { ok: false, message: "You cannot remove your own Main Admin account." };
  }
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "Server configuration is missing to remove sub-admin accounts.",
    };
  }

  const adminClient = createAdminSupabaseClient();
  const { data: target, error: fetchErr } = await adminClient
    .from("admin_profiles")
    .select("user_id, role, email, full_name")
    .eq("user_id", input.userId)
    .maybeSingle();

  if (fetchErr || !target) {
    return { ok: false, message: "Sub-admin profile not found." };
  }
  if (target.role === "main_admin") {
    return { ok: false, message: "Cannot remove a Main Admin account." };
  }

  // 0. Collect pending-docs staging files owned by this sub-admin before Auth cascade deletes pending_edits
  const pendingPathsToClean: string[] = [];
  try {
    const userEdits = await fetchAllRows<{ pending_files: unknown }>((from, to) =>
      adminClient
        .from("pending_edits")
        .select("pending_files")
        .eq("submitted_by", input.userId)
        .order("id", { ascending: true })
        .range(from, to)
    );
    for (const row of userEdits) {
      const files = Array.isArray(row.pending_files)
        ? (row.pending_files as PendingFileMeta[])
        : [];
      for (const f of files) {
        if (
          f.bucket === "pending-docs" &&
          typeof f.storage_path === "string" &&
          isOwnedStoragePath(f.storage_path, input.userId)
        ) {
          pendingPathsToClean.push(f.storage_path);
        }
      }
    }
  } catch (collectErr) {
    console.error("[deleteSubAdminAction:collectPendingFiles]", collectErr);
    return {
      ok: false,
      message: "Could not inspect this sub-admin's staged uploads. Removal aborted safely.",
    };
  }

  // 1. Deactivate immediately so any live JWT loses all RLS access at once
  const { error: deactivateErr } = await adminClient
    .from("admin_profiles")
    .update({ is_active: false })
    .eq("user_id", input.userId);
  if (deactivateErr) {
    console.error("[deleteSubAdminAction:deactivate]", deactivateErr);
    return { ok: false, message: "Could not deactivate sub-admin account." };
  }

  // 2. Remove scopes & profile, then delete Auth account
  const { error: delScopesErr } = await adminClient
    .from("admin_scopes")
    .delete()
    .eq("user_id", input.userId);
  if (delScopesErr) {
    console.error("[deleteSubAdminAction:deleteScopes]", delScopesErr);
    return { ok: false, message: "Could not remove sub-admin scopes." };
  }
  const { error: delProfileErr } = await adminClient
    .from("admin_profiles")
    .delete()
    .eq("user_id", input.userId);
  if (delProfileErr) {
    console.error("[deleteSubAdminAction:deleteProfile]", delProfileErr);
    return { ok: false, message: "Could not remove sub-admin profile." };
  }

  const { error: delAuthErr } = await adminClient.auth.admin.deleteUser(input.userId);
  if (delAuthErr) {
    console.error("[deleteSubAdminAction:deleteUser]", delAuthErr);
    return {
      ok: false,
      message: "Profile removed, but Auth account deletion failed. Check Supabase Auth.",
    };
  }

  // 3. Clean up orphaned pending-docs staging files after Auth deletion succeeds
  if (pendingPathsToClean.length > 0) {
    const safePaths = await filterUnreferencedPendingPaths(adminClient, pendingPathsToClean);
    for (let i = 0; i < safePaths.length; i += 100) {
      const { error: rmErr } = await adminClient.storage
        .from("pending-docs")
        .remove(safePaths.slice(i, i + 100));
      if (rmErr) {
        console.error("[deleteSubAdminAction:cleanupPendingFiles]", rmErr);
      }
    }
  }

  await writeAuditLog({
    actor_id: mainAdmin.userId,
    actor_email: mainAdmin.email,
    action: "sub_admin_delete",
    entity_type: "admin_profiles",
    entity_id: input.userId,
    metadata: { email: target.email, full_name: target.full_name },
  });

  revalidateTag("admin-badges");
  revalidatePath("/admin", "layout");
  revalidatePath("/admin/approvals");
  revalidatePath("/admin/team");
  return {
    ok: true,
    message: `Removed sub-admin ${target.full_name} (${target.email}). Their live published posts remain intact.`,
  };
}

export async function changeMainAdminPasswordAction(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();

  const schema = z.object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "New password must be 128 characters or fewer."),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid password details." };
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return { ok: false, message: "New password must be different from your current password." };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: mainAdmin.email,
      password: parsed.data.currentPassword,
    });
    if (verifyErr) {
      return { ok: false, message: "Current password is incorrect." };
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: parsed.data.newPassword,
    });
    if (updateErr) {
      console.error("[changeMainAdminPasswordAction:updateUser]", updateErr);
      return {
        ok: false,
        message: updateErr.message || "Could not update password. Please try again.",
      };
    }

    const { error: signOutOthersErr } = await supabase.auth.signOut({ scope: "others" });
    if (signOutOthersErr) {
      console.error("[changeMainAdminPasswordAction:signOutOthers]", signOutOthersErr);
    }

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: "main_admin_password_change",
      entity_type: "admin_profiles",
      entity_id: mainAdmin.userId,
      metadata: { email: mainAdmin.email, revoked_other_sessions: !signOutOthersErr },
    });

    return {
      ok: true,
      message: signOutOthersErr
        ? "Main Admin password updated, but other active sessions could not be signed out automatically."
        : "Main Admin password updated. Other active sessions have been signed out.",
    };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[changeMainAdminPasswordAction]", err);
    return { ok: false, message: "Could not update password." };
  }
}

export async function resetSubAdminPasswordAction(input: {
  userId: string;
  newPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  const mainAdmin = await requireMainAdmin();
  if (!isValidUuid(input.userId)) {
    return { ok: false, message: "Invalid user identifier." };
  }
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "Server configuration is missing to reset sub-admin passwords.",
    };
  }

  const schema = z.object({
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "New password must be 128 characters or fewer."),
  });
  const parsed = schema.safeParse({ newPassword: input.newPassword });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid password." };
  }

  try {
    const adminClient = createAdminSupabaseClient();
    const { data: target, error: fetchErr } = await adminClient
      .from("admin_profiles")
      .select("user_id, role, email, full_name")
      .eq("user_id", input.userId)
      .maybeSingle();

    if (fetchErr || !target) {
      return { ok: false, message: "Sub-admin account not found." };
    }
    if (target.role !== "sub_admin") {
      return { ok: false, message: "Only Sub-Admin passwords can be reset here." };
    }

    const { error: updateErr } = await adminClient.auth.admin.updateUserById(input.userId, {
      password: parsed.data.newPassword,
    });
    if (updateErr) {
      console.error("[resetSubAdminPasswordAction:updateUserById]", updateErr);
      return { ok: false, message: "Could not reset sub-admin password." };
    }

    // Revoke active refresh sessions via migration 026 RPC when deployed
    const { error: revokeErr } = await adminClient.rpc("revoke_user_sessions", {
      p_user_id: input.userId,
    });
    const sessionsRevoked = !revokeErr;
    if (revokeErr) {
      console.error("[resetSubAdminPasswordAction:revokeSessions]", revokeErr);
    }

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: "sub_admin_password_reset",
      entity_type: "admin_profiles",
      entity_id: input.userId,
      metadata: {
        target_email: target.email,
        target_name: target.full_name,
        sessions_revoked: sessionsRevoked,
      },
    });

    return {
      ok: true,
      message: sessionsRevoked
        ? `Password reset for ${target.full_name}. Their active refresh sessions have been revoked.`
        : `Password reset for ${target.full_name}, but active sessions could not be revoked automatically. Ask them to sign out on other devices.`,
    };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[resetSubAdminPasswordAction]", err);
    return { ok: false, message: "Could not reset sub-admin password." };
  }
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
  if (!isValidUuid(input.topicId)) {
    return { ok: false, message: "Invalid syllabus topic identifier." };
  }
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

  const branchIds = normalizeScopeBranchIds(topic);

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
    if (error) {
      console.error("[quickUpdateSyllabusStatusAction:update]", error);
      return { ok: false, message: "Could not update syllabus topic status." };
    }

    await writeAuditLog({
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
    summary_note: `Quick status: Mark "${topic.topic_title}" as ${parsedStatus.data}`,
    status: "pending",
    submitted_by: admin.userId,
    submitted_at: new Date().toISOString(),
  });
  if (error) {
    console.error("[quickUpdateSyllabusStatusAction:pending]", error);
    return { ok: false, message: "Could not submit status change." };
  }

  revalidateTag("admin-badges");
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
    topics_text: z
      .string()
      .min(1, "Paste at least one topic.")
      .max(20000, "Topics text cannot exceed 20,000 characters."),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const lines = parsed.data.topics_text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[-*•]\s*|\d+[.)]\s+)/, "").trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return { ok: false, message: "Paste at least one topic (one per line)." };
  }
  if (lines.some((line) => line.length < 2)) {
    return { ok: false, message: "Each syllabus topic must be at least 2 characters long." };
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
  let existingQuery = supabase
    .from("syllabus_topics")
    .select("sort_order")
    .eq("session_id", parsed.data.session_id)
    .eq("semester_id", parsed.data.semester_id)
    .eq("subject_id", parsed.data.subject_id)
    .eq("unit_number", parsed.data.unit_number);
  if (normalizedBranchIds) {
    existingQuery = existingQuery.contains("branch_ids", normalizedBranchIds);
  } else {
    existingQuery = existingQuery.is("branch_ids", null);
  }
  const { data: existing, error: existingErr } = await existingQuery
    .order("sort_order", { ascending: false })
    .limit(1);
  if (existingErr) {
    console.error("[bulkCreateSyllabusTopicsAction:existing]", existingErr);
    return { ok: false, message: "Could not read existing syllabus order. Please try again." };
  }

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
    if (error) {
      console.error("[bulkCreateSyllabusTopicsAction:insert]", error);
      return { ok: false, message: "Could not add syllabus topics." };
    }

    await writeAuditLog({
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
    summary_note: `Bulk add (Unit ${parsed.data.unit_number}): ${topicTitle.slice(0, 120)}`,
    status: "pending",
    submitted_by: admin.userId,
    submitted_at: new Date().toISOString(),
  }));

  const { error } = await supabase.from("pending_edits").insert(pendingRows);
  if (error) {
    console.error("[bulkCreateSyllabusTopicsAction:pending]", error);
    return { ok: false, message: "Could not submit syllabus topics." };
  }

  revalidateTag("admin-badges");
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
  offset?: number;
}): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();

  try {
    if (!REORDERABLE_ENTITY_TYPES.has(input.entityType)) {
      return { ok: false, message: "Reordering is not supported for this section." };
    }

    const parsed = z
      .object({
        orderedIds: z.array(z.string().uuid()).min(1).max(200),
        offset: z.number().int().min(0).max(100000).default(0),
      })
      .safeParse({ orderedIds: input.orderedIds, offset: input.offset ?? 0 });

    if (!parsed.success) {
      return { ok: false, message: "Invalid item order payload." };
    }

    const uniqueIds = Array.from(new Set(parsed.data.orderedIds));
    const supabase = await createServerSupabaseClient();

    const { error } = await supabase.rpc("reorder_content_items", {
      p_entity_type: input.entityType,
      p_ordered_ids: uniqueIds,
      p_offset: parsed.data.offset,
    });

    if (error) {
      console.error("[reorderContentItemsAction]", error);
      return { ok: false, message: "Could not save item order." };
    }

    await writeAuditLog({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "reorder",
      entity_type: input.entityType,
      metadata: { count: uniqueIds.length, offset: parsed.data.offset },
    });

    revalidateContentEntity(input.entityType);
    return { ok: true, message: "Order updated." };
  } catch (err) {
    unstable_rethrow(err);
    console.error("[reorderContentItemsAction]", err);
    return { ok: false, message: "Could not save order." };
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
  const PAGE_LIMIT = 500;
  let offset = 0;

  while (true) {
    const { data, error } = await adminClient.storage.from(bucket).list(prefix, {
      limit: PAGE_LIMIT,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) {
      throw new Error(`Storage listing failed for ${bucket}/${prefix}: ${error.message}`);
    }
    if (!data || data.length === 0) break;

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

    if (data.length < PAGE_LIMIT) break;
    offset += PAGE_LIMIT;
  }

  return results;
}

async function computeActiveStorageSets(
  adminClient: ReturnType<typeof createAdminSupabaseClient>
) {
  const [liveDocs, allEdits, teamRows, siteRows] = await Promise.all([
    fetchAllRows<{
      id: string;
      entity_type: string;
      entity_id: string;
      bucket: string;
      storage_path: string;
    }>((from, to) =>
      adminClient
        .from("documents")
        .select("id, entity_type, entity_id, bucket, storage_path")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{ status: string; pending_files: unknown }>((from, to) =>
      adminClient
        .from("pending_edits")
        .select("status, pending_files")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{ photo_path: string | null }>((from, to) =>
      adminClient
        .from("team_members")
        .select("photo_path")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{ support_qr_path: string | null }>((from, to) =>
      adminClient
        .from("site_settings")
        .select("support_qr_path")
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const { activeDocs, orphanedDocs } = await splitActiveAndOrphanDocuments(
    adminClient,
    liveDocs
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
    ...teamRows
      .map((t) => t.photo_path)
      .filter((p): p is string => Boolean(p)),
    ...siteRows
      .map((s) => s.support_qr_path)
      .filter((p): p is string => Boolean(p)),
  ]);

  const activePendingPaths = new Set<string>(
    activeDocs
      .filter((d) => d.bucket === "pending-docs")
      .map((d) => d.storage_path)
  );
  const finishedPendingPaths = new Set<string>();

  for (const edit of allEdits) {
    const files = Array.isArray(edit.pending_files)
      ? (edit.pending_files as PendingFileMeta[])
      : [];
    for (const f of files) {
      const isActiveEdit =
        edit.status === "draft" || edit.status === "pending" || edit.status === "processing";
      if (f.bucket === "public-docs") {
        if (isActiveEdit && typeof f.storage_path === "string") {
          activePublicPaths.add(f.storage_path);
        }
        continue;
      }
      if (f.bucket !== "pending-docs") continue;
      if (isActiveEdit) {
        activePendingPaths.add(f.storage_path);
      } else {
        finishedPendingPaths.add(f.storage_path);
      }
    }
  }

  return {
    orphanedDocs,
    orphanedPublicPaths,
    activePublicPaths,
    activePendingPaths,
    finishedPendingPaths,
  };
}

export async function scanStorageHygieneAction(): Promise<StorageHygieneReport> {
  await requireMainAdmin();
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "Server storage configuration is missing to inspect storage buckets.",
      totalUsedBytes: 0,
      pendingBucketBytes: 0,
      pendingBucketCount: 0,
      publicBucketBytes: 0,
      publicBucketCount: 0,
      staleObjects: [],
    };
  }

  const adminClient = createAdminSupabaseClient();
  let pendingFiles: { path: string; size_bytes: number; created_at: string | null }[];
  let publicFiles: { path: string; size_bytes: number; created_at: string | null }[];
  let sets: Awaited<ReturnType<typeof computeActiveStorageSets>>;
  try {
    [pendingFiles, publicFiles, sets] = await Promise.all([
      listAllBucketFiles(adminClient, "pending-docs"),
      listAllBucketFiles(adminClient, "public-docs"),
      computeActiveStorageSets(adminClient),
    ]);
  } catch (err) {
    console.error("[scanStorageHygieneAction]", err);
    return {
      ok: false,
      message: "Could not complete storage scan because a database or bucket read failed. Please try again.",
      totalUsedBytes: 0,
      pendingBucketBytes: 0,
      pendingBucketCount: 0,
      publicBucketBytes: 0,
      publicBucketCount: 0,
      staleObjects: [],
    };
  }

  const staleObjects: StorageObjectSummary[] = [];
  const graceCutoffMs = Date.now() - 15 * 60 * 1000;
  const isWithinGraceWindow = (createdAt: string | null) => {
    if (!createdAt) return true;
    const ts = Date.parse(createdAt);
    return Number.isNaN(ts) || ts > graceCutoffMs;
  };

  for (const obj of pendingFiles) {
    if (!sets.activePendingPaths.has(obj.path)) {
      const reason = sets.finishedPendingPaths.has(obj.path)
        ? "rejected_or_approved"
        : "unreferenced";
      if (reason === "unreferenced" && isWithinGraceWindow(obj.created_at)) continue;
      staleObjects.push({
        bucket: "pending-docs",
        path: obj.path,
        size_bytes: obj.size_bytes,
        created_at: obj.created_at,
        reason,
      });
    }
  }

  for (const obj of publicFiles) {
    if (!sets.activePublicPaths.has(obj.path)) {
      const reason = sets.orphanedPublicPaths.has(obj.path)
        ? "orphaned_record"
        : "unreferenced";
      if (reason === "unreferenced" && isWithinGraceWindow(obj.created_at)) continue;
      staleObjects.push({
        bucket: "public-docs",
        path: obj.path,
        size_bytes: obj.size_bytes,
        created_at: obj.created_at,
        reason,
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

const hasControlChars = (value: string) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
};

const cleanupTargetsSchema = z
  .array(
    z.object({
      bucket: z.enum(["pending-docs", "public-docs"]),
      path: z
        .string()
        .min(1, "Invalid storage path.")
        .max(512, "Storage path is too long.")
        .refine(
          (p) =>
            p.trim().length > 0 &&
            !p.includes("..") &&
            !p.startsWith("/") &&
            !p.includes("\\") &&
            !hasControlChars(p),
          "Invalid storage path."
        ),
    })
  )
  .max(500, "Maximum 500 files can be cleaned up per batch.");

export async function cleanupOrphanStorageAction(
  targets: { bucket: "pending-docs" | "public-docs"; path: string }[]
): Promise<{ ok: boolean; message: string; removedCount: number }> {
  const admin = await requireMainAdmin();
  if (!isServiceRoleConfigured()) {
    return {
      ok: false,
      message: "Server storage configuration is missing.",
      removedCount: 0,
    };
  }
  const parsedTargets = cleanupTargetsSchema.safeParse(targets);
  if (!parsedTargets.success) {
    return {
      ok: false,
      message: parsedTargets.error.issues[0]?.message ?? "Invalid cleanup targets.",
      removedCount: 0,
    };
  }
  if (!parsedTargets.data.length) {
    return { ok: true, message: "No stale files selected.", removedCount: 0 };
  }

  const adminClient = createAdminSupabaseClient();
  const needsPendingList = parsedTargets.data.some((t) => t.bucket === "pending-docs");
  const needsPublicList = parsedTargets.data.some((t) => t.bucket === "public-docs");

  // Re-verify server-side that every requested target is genuinely unreferenced/orphaned
  // and outside the 15-minute grace window for in-flight uploads.
  let sets: Awaited<ReturnType<typeof computeActiveStorageSets>>;
  let pendingObjects: { path: string; size_bytes: number; created_at: string | null }[];
  let publicObjects: { path: string; size_bytes: number; created_at: string | null }[];
  try {
    [sets, pendingObjects, publicObjects] = await Promise.all([
      computeActiveStorageSets(adminClient),
      needsPendingList ? listAllBucketFiles(adminClient, "pending-docs") : Promise.resolve([]),
      needsPublicList ? listAllBucketFiles(adminClient, "public-docs") : Promise.resolve([]),
    ]);
  } catch (err) {
    console.error("[cleanupOrphanStorageAction:verify]", err);
    return {
      ok: false,
      message: "Aborted cleanup: could not verify active storage references. No files were deleted.",
      removedCount: 0,
    };
  }

  const pendingCreatedByPath = new Map(pendingObjects.map((o) => [o.path, o.created_at]));
  const publicCreatedByPath = new Map(publicObjects.map((o) => [o.path, o.created_at]));
  const graceCutoffMs = Date.now() - 15 * 60 * 1000;
  const isWithinGraceWindow = (createdAt: string | null | undefined) => {
    if (!createdAt) return true;
    const ts = Date.parse(createdAt);
    return Number.isNaN(ts) || ts > graceCutoffMs;
  };

  const byBucket = new Map<"pending-docs" | "public-docs", string[]>();
  for (const t of parsedTargets.data) {
    if (t.bucket === "pending-docs") {
      if (sets.activePendingPaths.has(t.path)) continue;
      if (!sets.finishedPendingPaths.has(t.path) && isWithinGraceWindow(pendingCreatedByPath.get(t.path))) {
        continue;
      }
    } else {
      if (sets.activePublicPaths.has(t.path)) continue;
      if (!sets.orphanedPublicPaths.has(t.path) && isWithinGraceWindow(publicCreatedByPath.get(t.path))) {
        continue;
      }
    }
    const list = byBucket.get(t.bucket) ?? [];
    list.push(t.path);
    byBucket.set(t.bucket, list);
  }

  let removedCount = 0;
  let storageBatchErrors = 0;
  const removedKeys = new Set<string>();
  for (const [bucket, paths] of byBucket.entries()) {
    const uniquePaths = Array.from(new Set(paths));
    for (let i = 0; i < uniquePaths.length; i += 100) {
      const chunk = uniquePaths.slice(i, i + 100);
      const { data, error } = await adminClient.storage.from(bucket).remove(chunk);
      if (error) {
        console.error("[cleanupOrphanStorageAction:remove]", error);
        storageBatchErrors += 1;
        continue;
      }
      const confirmedPaths = Array.isArray(data)
        ? data
            .map((entry) => entry?.name)
            .filter((name): name is string => typeof name === "string" && name.length > 0)
        : chunk;
      removedCount += confirmedPaths.length;
      for (const p of confirmedPaths) {
        removedKeys.add(`${bucket}:${p}`);
      }
    }
  }

  // Remove dangling documents rows for the storage objects that were actually removed
  let orphanDocErrors = 0;
  if (sets.orphanedDocs.length > 0 && removedKeys.size > 0) {
    const orphanIds = sets.orphanedDocs
      .filter((d) => removedKeys.has(`${d.bucket}:${d.storage_path}`))
      .map((d) => d.id);
    for (let i = 0; i < orphanIds.length; i += 200) {
      const { error: delOrphanErr } = await adminClient
        .from("documents")
        .delete()
        .in("id", orphanIds.slice(i, i + 200));
      if (delOrphanErr) {
        console.error("[cleanupOrphanStorageAction:deleteOrphanDocs]", delOrphanErr);
        orphanDocErrors += 1;
      }
    }
  }

  if (removedCount > 0 || storageBatchErrors === 0) {
    await writeAuditLog({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "storage_cleanup",
      entity_type: "storage",
      metadata: {
        removed_count: removedCount,
        storage_batch_errors: storageBatchErrors,
        orphan_doc_errors: orphanDocErrors,
      },
    });
  }

  revalidatePath("/admin/storage");

  if (storageBatchErrors > 0 || orphanDocErrors > 0) {
    return {
      ok: false,
      message: `Removed ${removedCount} file(s), but encountered errors cleaning some stale files or orphaned document records.`,
      removedCount,
    };
  }

  return {
    ok: true,
    message: `Removed ${removedCount} stale file(s) from Supabase Storage.`,
    removedCount,
  };
}
