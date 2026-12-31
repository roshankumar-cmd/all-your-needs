"use server";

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
import type { ContentEntityType, DocumentAttachment, PendingFileMeta } from "@/types/database";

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
  allowDirectPublic = false
) {
  if (!files.length) return;
  const adminClient = createAdminSupabaseClient();
  const stagingPathsToDelete: string[] = [];

  for (const rawFile of files) {
    const file = pendingFileMetaSchema.parse(rawFile);

    if (file.bucket === "public-docs") {
      if (!allowDirectPublic) {
        throw new Error("Direct public bucket references are not permitted for pending submissions.");
      }
      if (!isOwnedStoragePath(file.storage_path, uploadedBy)) {
        throw new Error(`Invalid file path for "${file.file_name}".`);
      }
      const { error: insertErr } = await adminClient.from("documents").insert({
        entity_type: entityType,
        entity_id: entityId,
        bucket: "public-docs",
        storage_path: file.storage_path,
        file_name: file.file_name,
        mime_type: file.mime_type,
        size_bytes: file.size_bytes,
        uploaded_by: uploadedBy,
      });
      if (insertErr) {
        console.error("[promotePendingFiles:publicInsert]", insertErr);
        throw new Error(`Could not attach file "${file.file_name}".`);
      }
      continue;
    }

    if (!isOwnedStoragePath(file.storage_path, uploadedBy)) {
      throw new Error(`Invalid staging file path for "${file.file_name}".`);
    }

    const rawName = file.storage_path.split("/").pop() ?? `file-${Date.now()}`;
    const safeFileName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || `file-${Date.now()}`;
    const destPath = `${entityType}/${entityId}/${Date.now()}-${safeFileName}`;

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

    const { error: insertErr } = await adminClient.from("documents").insert({
      entity_type: entityType,
      entity_id: entityId,
      bucket: "public-docs",
      storage_path: destPath,
      file_name: file.file_name,
      mime_type: file.mime_type,
      size_bytes: file.size_bytes,
      uploaded_by: uploadedBy,
    });

    if (insertErr) {
      console.error("[promotePendingFiles:insert]", insertErr);
      // Clean up newly uploaded public copy and keep staging copy intact
      await adminClient.storage.from("public-docs").remove([destPath]);
      throw new Error(`Could not save attachment record for "${file.file_name}".`);
    }

    // Defer staging cleanup until every file in the batch succeeds
    stagingPathsToDelete.push(file.storage_path);
  }

  if (stagingPathsToDelete.length > 0) {
    await adminClient.storage.from("pending-docs").remove(stagingPathsToDelete);
  }
}

async function removeLiveDocuments(
  documentIds: string[],
  scope?: { entityType: ContentEntityType; entityId: string }
) {
  const validIds = Array.from(new Set(documentIds.filter(isValidUuid)));
  if (!validIds.length) return;
  const adminClient = createAdminSupabaseClient();

  let selectQuery = adminClient
    .from("documents")
    .select("id, bucket, storage_path")
    .in("id", validIds);
  if (scope) {
    selectQuery = selectQuery
      .eq("entity_type", scope.entityType)
      .eq("entity_id", scope.entityId);
  }
  const { data: docs } = await selectQuery;

  if (docs && docs.length > 0) {
    const byBucket = new Map<"pending-docs" | "public-docs", string[]>();
    const verifiedDocIds: string[] = [];

    for (const d of docs) {
      verifiedDocIds.push(d.id as string);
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
      for (let i = 0; i < paths.length; i += 100) {
        await adminClient.storage.from(bucket).remove(paths.slice(i, i + 100));
      }
    }

    for (let i = 0; i < verifiedDocIds.length; i += 200) {
      let delQuery = adminClient
        .from("documents")
        .delete()
        .in("id", verifiedDocIds.slice(i, i + 200));
      if (scope) {
        delQuery = delQuery
          .eq("entity_type", scope.entityType)
          .eq("entity_id", scope.entityId);
      }
      await delQuery;
    }
  }
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  return code === "42P01" || code === "PGRST205";
}

function buildDeletedItemTitle(
  entityType: ContentEntityType,
  record: Record<string, unknown>,
  fallbackLabel?: string
): string {
  const pick = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const direct =
    pick(fallbackLabel) ??
    pick(record.title) ??
    pick(record.topic_title) ??
    pick(record.question_text) ??
    pick(record.unit_name) ??
    pick(record.class_overview) ??
    pick(record.homework_text);
  if (direct) return direct.slice(0, 200);
  if (entityType === "daily_updates" && pick(record.update_date)) {
    return `Class update (${pick(record.update_date)})`;
  }
  return "Deleted item";
}

function buildDeletedItemSubtitle(
  entityType: ContentEntityType,
  record: Record<string, unknown>,
  docsCount: number
): string | null {
  const parts: string[] = [];
  const pick = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  if (entityType === "daily_updates" && pick(record.update_date)) {
    parts.push(`Date: ${pick(record.update_date)}`);
  } else if (entityType === "class_notes" && pick(record.topic_date)) {
    parts.push(`Topic date: ${pick(record.topic_date)}`);
  } else if (entityType === "exams" && pick(record.exam_date)) {
    parts.push(`Exam date: ${pick(record.exam_date)}`);
  } else if (entityType === "announcements" && pick(record.announcement_date)) {
    parts.push(`Date: ${pick(record.announcement_date)}`);
  } else if (entityType === "syllabus_topics" && pick(record.unit_title)) {
    parts.push(`Unit ${String(record.unit_number ?? "")} · ${pick(record.unit_title)}`);
  }
  if (docsCount > 0) {
    parts.push(`${docsCount} attached file${docsCount === 1 ? "" : "s"}`);
  }
  return parts.length > 0 ? parts.join(" · ").slice(0, 240) : null;
}

async function archiveContentToTrash(params: {
  entityType: ContentEntityType;
  liveRecord: Record<string, unknown>;
  fallbackLabel?: string;
  actorId: string;
  actorEmail: string;
}): Promise<{ archived: boolean }> {
  const targetId = String(params.liveRecord.id ?? "");
  const client = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: docsData } = await client
    .from("documents")
    .select("*")
    .eq("entity_type", params.entityType)
    .eq("entity_id", targetId)
    .order("created_at", { ascending: true });

  const docs = (docsData ?? []) as DocumentAttachment[];
  const branchIds = normalizeScopeBranchIds({
    branch_id: (params.liveRecord.branch_id as string | null | undefined) ?? null,
    branch_ids: (params.liveRecord.branch_ids as string[] | null | undefined) ?? null,
  });

  const { error: insertErr } = await client.from("deleted_items").insert({
    item_kind: "content",
    entity_type: params.entityType,
    original_id: targetId,
    title: buildDeletedItemTitle(params.entityType, params.liveRecord, params.fallbackLabel),
    subtitle: buildDeletedItemSubtitle(params.entityType, params.liveRecord, docs.length),
    session_id: (params.liveRecord.session_id as string | null) ?? null,
    semester_id: (params.liveRecord.semester_id as string | null) ?? null,
    branch_id: (params.liveRecord.branch_id as string | null) ?? null,
    branch_ids: branchIds,
    subject_id: (params.liveRecord.subject_id as string | null) ?? null,
    record_data: params.liveRecord,
    documents_data: docs,
    deleted_by: params.actorId,
    deleted_by_email: params.actorEmail,
  });

  if (insertErr) {
    if (isMissingTableError(insertErr)) {
      if (docs.length > 0 && isServiceRoleConfigured()) {
        await removeLiveDocuments(
          docs.map((d) => d.id),
          { entityType: params.entityType, entityId: targetId }
        );
      }
      const { error: delErr } = await client.from(params.entityType).delete().eq("id", targetId);
      if (delErr) throw new Error("Could not delete item.");
      return { archived: false };
    }
    console.error("[archiveContentToTrash:insert]", insertErr);
    throw new Error("Could not move item to Recently Deleted.");
  }

  // Delete live documents rows only (keep Storage objects intact until permanent delete)
  if (docs.length > 0) {
    const docIds = docs.map((d) => d.id);
    for (let i = 0; i < docIds.length; i += 200) {
      await client
        .from("documents")
        .delete()
        .in("id", docIds.slice(i, i + 200))
        .eq("entity_type", params.entityType)
        .eq("entity_id", targetId);
    }
  }

  const { error: delErr } = await client.from(params.entityType).delete().eq("id", targetId);
  if (delErr) {
    console.error("[archiveContentToTrash:delete]", delErr);
    throw new Error("Could not delete target item.");
  }

  return { archived: true };
}

async function archiveDocumentsToTrash(params: {
  entityType: ContentEntityType;
  entityId: string;
  documentIds: string[];
  parentTitle?: string | null;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const validIds = Array.from(new Set(params.documentIds.filter(isValidUuid)));
  if (!validIds.length) return;

  const client = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: docsData } = await client
    .from("documents")
    .select("*")
    .in("id", validIds)
    .eq("entity_type", params.entityType)
    .eq("entity_id", params.entityId);

  const docs = (docsData ?? []) as DocumentAttachment[];
  if (!docs.length) return;

  const rowsToInsert = docs.map((doc) => ({
    item_kind: "document" as const,
    entity_type: params.entityType,
    original_id: doc.id,
    title: doc.file_name || "Attachment",
    subtitle: params.parentTitle
      ? `Removed attachment from ${params.parentTitle}`.slice(0, 240)
      : "Removed file attachment",
    record_data: {
      parent_entity_id: params.entityId,
      parent_title: params.parentTitle ?? null,
    },
    documents_data: [doc],
    deleted_by: params.actorId,
    deleted_by_email: params.actorEmail,
  }));

  const { error: insertErr } = await client.from("deleted_items").insert(rowsToInsert);
  if (insertErr) {
    if (isMissingTableError(insertErr)) {
      if (isServiceRoleConfigured()) {
        await removeLiveDocuments(validIds, {
          entityType: params.entityType,
          entityId: params.entityId,
        });
      }
      return;
    }
    console.error("[archiveDocumentsToTrash:insert]", insertErr);
    return;
  }

  for (let i = 0; i < docs.length; i += 200) {
    await client
      .from("documents")
      .delete()
      .in(
        "id",
        docs.slice(i, i + 200).map((d) => d.id)
      )
      .eq("entity_type", params.entityType)
      .eq("entity_id", params.entityId);
  }
}

async function removeStorageFilesIfUnreferenced(
  adminClient: ReturnType<typeof createAdminSupabaseClient>,
  docs: DocumentAttachment[],
  excludingTrashIds: string[]
): Promise<void> {
  if (!docs.length) return;

  const candidates = docs.filter(
    (d) =>
      (d.bucket === "public-docs" || d.bucket === "pending-docs") &&
      typeof d.storage_path === "string" &&
      isSafeStoragePath(d.storage_path)
  );
  if (!candidates.length) return;

  const candidatePaths = Array.from(new Set(candidates.map((d) => d.storage_path)));
  const stillReferenced = new Set<string>();

  for (let i = 0; i < candidatePaths.length; i += 200) {
    const { data: liveRefs } = await adminClient
      .from("documents")
      .select("storage_path")
      .in("storage_path", candidatePaths.slice(i, i + 200));
    for (const r of liveRefs ?? []) {
      if (typeof r.storage_path === "string") stillReferenced.add(r.storage_path);
    }
  }

  const excludeSet = new Set(excludingTrashIds);
  const remainingTrash = await fetchAllRows<{ id: string; documents_data: unknown }>((from, to) =>
    adminClient
      .from("deleted_items")
      .select("id, documents_data")
      .order("id", { ascending: true })
      .range(from, to)
  );
  for (const row of remainingTrash) {
    if (excludeSet.has(row.id)) continue;
    const rowDocs = Array.isArray(row.documents_data)
      ? (row.documents_data as DocumentAttachment[])
      : [];
    for (const d of rowDocs) {
      if (typeof d.storage_path === "string") stillReferenced.add(d.storage_path);
    }
  }

  const byBucket = new Map<"public-docs" | "pending-docs", string[]>();
  for (const doc of candidates) {
    if (stillReferenced.has(doc.storage_path)) continue;
    const bucket = doc.bucket as "public-docs" | "pending-docs";
    const list = byBucket.get(bucket) ?? [];
    if (!list.includes(doc.storage_path)) list.push(doc.storage_path);
    byBucket.set(bucket, list);
  }

  for (const [bucket, paths] of byBucket.entries()) {
    for (let i = 0; i < paths.length; i += 100) {
      await adminClient.storage.from(bucket).remove(paths.slice(i, i + 100));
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
    if (error || !data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return all;
}

async function cleanupCascadeDocuments(
  scopeColumn: "session_id" | "subject_id",
  scopeId: string
): Promise<number> {
  if (!isServiceRoleConfigured() || !isValidUuid(scopeId)) return 0;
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

  // 1. Delete live documents & public-docs files linked to child content rows (paginated)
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
      const { data: docs } = await adminClient
        .from("documents")
        .select("id")
        .eq("entity_type", table)
        .in("entity_id", chunk);
      for (const d of docs ?? []) {
        docIdSet.add(d.id as string);
      }
    }
  }

  if (docIdSet.size > 0) {
    await removeLiveDocuments(Array.from(docIdSet));
    removedCount += docIdSet.size;
  }

  // 2. Delete pending-docs staging files referenced by pending_edits in this scope (paginated)
  const edits = await fetchAllRows<{ pending_files: unknown }>((from, to) =>
    adminClient
      .from("pending_edits")
      .select("pending_files")
      .eq(scopeColumn, scopeId)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const pendingPaths: string[] = [];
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
        pendingPaths.push(f.storage_path);
      }
    }
  }
  if (pendingPaths.length > 0) {
    for (let i = 0; i < pendingPaths.length; i += 100) {
      await adminClient.storage.from("pending-docs").remove(pendingPaths.slice(i, i + 100));
    }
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

async function validateSyllabusSubjectOfferings(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  params: {
    sessionId: string;
    semesterId: string;
    subjectId: string;
    branchIds: string[] | null;
  }
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await supabase
    .from("subject_offerings")
    .select("branch_id")
    .eq("session_id", params.sessionId)
    .eq("semester_id", params.semesterId)
    .eq("subject_id", params.subjectId)
    .eq("is_active", true);

  if (error) {
    return { ok: false, message: "Could not verify subject offerings for this syllabus item." };
  }

  const offeredBranchIds = new Set(
    ((data ?? []) as Array<{ branch_id: string }>).map((row) => row.branch_id)
  );

  if (offeredBranchIds.size === 0) {
    return {
      ok: false,
      message:
        "This subject is not offered in the selected semester/session. Link it in Branches & Subjects first.",
    };
  }

  if (params.branchIds && params.branchIds.length > 0) {
    const invalidBranch = params.branchIds.find((branchId) => !offeredBranchIds.has(branchId));
    if (invalidBranch) {
      return {
        ok: false,
        message:
          "One or more selected branches do not offer this subject in this semester. Update Branches & Subjects first.",
      };
    }
  }

  return { ok: true, message: "" };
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

    // Ensure syllabus topics match active subject_offerings so orphaned topics cannot be created
    if (input.entityType === "syllabus_topics" && parsed.subject_id && parsed.semester_id && parsed.session_id) {
      const offeringCheck = await validateSyllabusSubjectOfferings(supabase, {
        sessionId: parsed.session_id,
        semesterId: parsed.semester_id,
        subjectId: parsed.subject_id,
        branchIds: normalizedBranchIds,
      });
      if (!offeringCheck.ok) {
        return { ok: false, message: offeringCheck.message };
      }
    }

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
    const trimmedSummaryNote = input.summaryNote?.trim() || null;

    if (admin.profile.role === "main_admin" && input.submitMode === "publish") {
      if (validFiles.some((f) => f.bucket === "pending-docs") && !isServiceRoleConfigured()) {
        return {
          ok: false,
          message: "Server storage configuration is missing to promote uploaded files.",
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
        if (error) {
          console.error("[saveContentAction:update]", error);
          return { ok: false, message: "Could not update item. Please try again." };
        }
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
        if (error || !data) {
          console.error("[saveContentAction:insert]", error);
          return { ok: false, message: "Could not publish item. Please try again." };
        }
        liveId = data.id;
      }

      if (removedIds.length > 0 && liveId) {
        await archiveDocumentsToTrash({
          entityType: input.entityType,
          entityId: liveId,
          documentIds: removedIds,
          parentTitle: buildDeletedItemTitle(input.entityType, parsed as Record<string, unknown>),
          actorId: admin.userId,
          actorEmail: admin.email,
        });
        revalidatePath("/admin/trash");
      }

      if (validFiles.length > 0 && liveId) {
        if (isServiceRoleConfigured()) {
          await promotePendingFiles(input.entityType, liveId, validFiles, admin.userId, true);
        } else {
          // Direct public-docs upload fallback when already in public-docs
          for (const file of validFiles) {
            if (file.bucket === "public-docs") {
              const { error: docErr } = await supabase.from("documents").insert({
                entity_type: input.entityType,
                entity_id: liveId,
                bucket: "public-docs",
                storage_path: file.storage_path,
                file_name: file.file_name,
                mime_type: file.mime_type,
                size_bytes: file.size_bytes,
                uploaded_by: admin.userId,
              });
              if (docErr) {
                console.error("[saveContentAction:docInsert]", docErr);
                return { ok: false, message: `Saved item, but failed to attach "${file.file_name}".` };
              }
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
            review_note: trimmedSummaryNote || "Published directly from draft.",
          })
          .eq("id", input.pendingEditId)
          .eq("submitted_by", admin.userId)
          .in("status", ["draft", "rejected"]);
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

  // Fetch full live row so Sub-Admin cannot spoof scope fields and Main Admin can archive to Recently Deleted
  const { data: liveRow, error: fetchErr } = await supabase
    .from(input.entityType)
    .select("*")
    .eq("id", input.targetId)
    .maybeSingle();

  if (fetchErr || !liveRow) {
    return { ok: false, message: "Item not found or already deleted." };
  }

  const liveRecord = liveRow as unknown as Record<string, unknown> & {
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
    try {
      const { archived } = await archiveContentToTrash({
        entityType: input.entityType,
        liveRecord,
        fallbackLabel: safeLabel,
        actorId: admin.userId,
        actorEmail: admin.email,
      });

      await writeAuditLog({
        actor_id: admin.userId,
        actor_email: admin.email,
        action: archived ? "move_to_trash" : "delete",
        entity_type: input.entityType,
        entity_id: input.targetId,
        metadata: { label: safeLabel },
      });

      revalidateContentEntity(input.entityType);
      revalidatePath("/admin/trash");
      return {
        ok: true,
        message: archived
          ? "Moved to Recently Deleted. You can recover it anytime from the Recently Deleted tab."
          : "Deleted from live portal.",
      };
    } catch (err: unknown) {
      unstable_rethrow(err);
      console.error("[deleteOrRequestDeleteAction:delete]", err);
      return {
        ok: false,
        message: err instanceof Error ? err.message : "Could not delete item.",
      };
    }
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

  // Atomically claim the pending submission so concurrent approvals cannot race
  const { data: edit, error: claimErr } = await adminClient
    .from("pending_edits")
    .update({ status: "processing" })
    .eq("id", pendingEditId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();

  if (claimErr) {
    console.error("[approvePendingEditAction:claim]", claimErr);
    return { ok: false, message: "Could not claim pending submission." };
  }
  if (!edit) {
    return { ok: false, message: "Pending submission not found or already processed." };
  }

  let createdLiveId: string | null = null;
  let resolvedEntityType: ContentEntityType | null = null;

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

    if (edit.action === "delete" && liveId) {
      const { data: targetRow } = await adminClient
        .from(entityType)
        .select("*")
        .eq("id", liveId)
        .maybeSingle();
      if (targetRow) {
        const deleteLabel =
          typeof (edit.payload as Record<string, unknown> | null)?._delete_label === "string"
            ? String((edit.payload as Record<string, unknown>)._delete_label)
            : undefined;
        await archiveContentToTrash({
          entityType,
          liveRecord: targetRow as Record<string, unknown>,
          fallbackLabel: deleteLabel,
          actorId: admin.userId,
          actorEmail: admin.email,
        });
        revalidatePath("/admin/trash");
      }
    } else if (edit.action === "update" && liveId) {
      const parsed = validatePayloadByType(entityType, edit.payload as Record<string, unknown>);
      const { data: updated, error } = await adminClient
        .from(entityType)
        .update({
          ...(parsed as Record<string, unknown>),
          approved_by: admin.userId,
        })
        .eq("id", liveId)
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[approvePendingEditAction:update]", error);
        throw new Error("Could not update live item.");
      }
      if (!updated) {
        // Original live row was deleted before approval; insert as a new live entry.
        const { data: inserted, error: insertErr } = await adminClient
          .from(entityType)
          .insert({
            ...(parsed as Record<string, unknown>),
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
      const parsed = validatePayloadByType(entityType, edit.payload as Record<string, unknown>);
      const { data: inserted, error } = await adminClient
        .from(entityType)
        .insert({
          ...(parsed as Record<string, unknown>),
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

    if (edit.action !== "delete" && liveId) {
      const removedIds = Array.isArray(edit.removed_document_ids)
        ? (edit.removed_document_ids as string[])
        : [];
      if (removedIds.length > 0) {
        await archiveDocumentsToTrash({
          entityType,
          entityId: liveId,
          documentIds: removedIds,
          parentTitle: buildDeletedItemTitle(
            entityType,
            (edit.payload as Record<string, unknown>) ?? {}
          ),
          actorId: admin.userId,
          actorEmail: admin.email,
        });
        revalidatePath("/admin/trash");
      }

      const files = Array.isArray(edit.pending_files)
        ? (edit.pending_files as PendingFileMeta[])
        : [];
      if (files.length > 0) {
        await promotePendingFiles(entityType, liveId, files, edit.submitted_by, false);
      }
    }

    const { error: finalErr } = await adminClient
      .from("pending_edits")
      .update({
        status: "approved",
        reviewed_by: admin.userId,
        reviewed_at: new Date().toISOString(),
        review_note: reviewNote?.trim() || null,
      })
      .eq("id", pendingEditId)
      .eq("status", "processing");

    if (finalErr) {
      console.error("[approvePendingEditAction:finalize]", finalErr);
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
        review_note: reviewNote?.trim() || null,
      },
    });

    revalidateContentEntity(entityType);
    return { ok: true, message: "Approved and published to the student portal." };
  } catch (err: unknown) {
    unstable_rethrow(err);
    // Roll back any newly inserted live row so a retry cannot create duplicates
    if (createdLiveId && resolvedEntityType) {
      try {
        const { data: partialDocs } = await adminClient
          .from("documents")
          .select("id")
          .eq("entity_type", resolvedEntityType)
          .eq("entity_id", createdLiveId);
        if (partialDocs && partialDocs.length > 0) {
          await removeLiveDocuments(
            partialDocs.map((d) => d.id),
            { entityType: resolvedEntityType, entityId: createdLiveId }
          );
        }
        await adminClient.from(resolvedEntityType).delete().eq("id", createdLiveId);
      } catch (rollbackErr) {
        console.error("[approvePendingEditAction:rollback]", rollbackErr);
      }
    }
    // Release claim back to pending on failure
    await adminClient
      .from("pending_edits")
      .update({ status: "pending" })
      .eq("id", pendingEditId)
      .eq("status", "processing");
    console.error("[approvePendingEditAction]", err);
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Approval failed.",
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

  const supabase = await createServerSupabaseClient();
  const { data: updated, error } = await supabase
    .from("pending_edits")
    .update({
      status: "rejected",
      reviewed_by: admin.userId,
      reviewed_at: new Date().toISOString(),
      review_note: reviewNote.trim().slice(0, 1000) || "Please revise and resubmit.",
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
    metadata: { review_note: reviewNote.trim() || null },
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

  if (error) {
    console.error("[deleteDraftAction]", error);
    return { ok: false, message: "Could not delete draft." };
  }

  // Clean up any leftover staging files owned by this admin in pending-docs
  const pendingFiles = Array.isArray(existing.pending_files)
    ? (existing.pending_files as PendingFileMeta[])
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
    await adminClient.storage.from("pending-docs").remove(stagingPaths);
  }

  revalidateTag("admin-badges");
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

  if (fetchError) {
    console.error("[clearReviewedSubmissionsAction:fetch]", fetchError);
    return { ok: false, message: "Could not load submissions." };
  }
  if (!rows || rows.length === 0) {
    return { ok: true, message: "Nothing to clear." };
  }

  const { error } = await supabase
    .from("pending_edits")
    .delete()
    .eq("submitted_by", admin.userId)
    .in("status", statuses);

  if (error) {
    console.error("[clearReviewedSubmissionsAction:delete]", error);
    return { ok: false, message: "Could not clear submissions." };
  }

  const stagingPaths: string[] = [];
  for (const row of rows) {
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
    for (let i = 0; i < stagingPaths.length; i += 100) {
      await adminClient.storage.from("pending-docs").remove(stagingPaths.slice(i, i + 100));
    }
  }

  revalidateTag("admin-badges");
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
  category?: "theory" | "sessional";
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
    category: z.enum(["theory", "sessional"]).optional().default("theory"),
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
    const { error: updErr } = await supabase
      .from("subjects")
      .update({
        code: normalizedCode,
        name: parsed.data.name,
        short_name: parsed.data.short_name,
        credits: parsed.data.credits ?? null,
        category: parsed.data.category,
      })
      .eq("id", subjectId);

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

    await supabase
      .from("subject_offerings")
      .delete()
      .eq("subject_id", subjectId)
      .eq("semester_id", parsed.data.semesterId)
      .eq("session_id", parsed.data.sessionId)
      .not("branch_id", "in", `(${parsed.data.branchIds.join(",")})`);
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from("subjects")
      .insert({
        code: normalizedCode,
        name: parsed.data.name,
        short_name: parsed.data.short_name,
        credits: parsed.data.credits ?? null,
        category: parsed.data.category,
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

  if (offErr) {
    console.error("[createSubjectAction:offerings]", offErr);
    return { ok: false, message: "Could not link subject to selected branches." };
  }

  await writeAuditLog({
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
  await requireMainAdmin();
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
      return { ok: false, message: `Session ${clean} added, but could not be marked current.` };
    }
  }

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

  const removedFiles = await cleanupCascadeDocuments("session_id", sessionId);

  const { error } = await supabase
    .from("academic_sessions")
    .delete()
    .eq("id", sessionId);
  if (error) {
    console.error("[deleteSessionAction:delete]", error);
    return { ok: false, message: "Could not delete session." };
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

  const removedFiles = await cleanupCascadeDocuments("subject_id", subjectId);

  const { error } = await supabase.from("subjects").delete().eq("id", subjectId);
  if (error) {
    console.error("[deleteSubjectAction]", error);
    return { ok: false, message: "Could not delete subject." };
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
    await adminClient.auth.admin.deleteUser(created.user.id);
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
      },
    });

    revalidatePath("/admin/team");
    return { ok: true, message: "Permissions updated." };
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

    let switchedToScoped = false;
    if (target.has_all_access && data.switchToScoped) {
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
    let insertedCount = 0;
    let updatedCount = 0;

    if (data.replaceExisting) {
      const { error: delErr } = await supabase
        .from("admin_scopes")
        .delete()
        .eq("user_id", data.userId);
      if (delErr) {
        console.error("[addAdminScopeAction:replaceDelete]", delErr);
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
        return { ok: false, message: "Could not assign scope rule." };
      }
      insertedCount = rowsToInsert.length;
    } else {
      const { data: existingScopes, error: existingErr } = await supabase
        .from("admin_scopes")
        .select("id, branch_id, semester_id, subject_id")
        .eq("user_id", data.userId);
      if (existingErr) {
        console.error("[addAdminScopeAction:existing]", existingErr);
        return { ok: false, message: "Could not check existing scope rules." };
      }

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
        const match = (existingScopes ?? []).find(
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
    console.error("[deleteSubAdminAction:deleteUser]", delAuthErr);
    return {
      ok: false,
      message: "Profile removed, but Auth account deletion failed. Check Supabase Auth.",
    };
  }

  await writeAuditLog({
    actor_id: mainAdmin.userId,
    actor_email: mainAdmin.email,
    action: "sub_admin_delete",
    entity_type: "admin_profiles",
    entity_id: input.userId,
    metadata: { email: target.email, full_name: target.full_name },
  });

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

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: "main_admin_password_change",
      entity_type: "admin_profiles",
      entity_id: mainAdmin.userId,
      metadata: { email: mainAdmin.email },
    });

    return {
      ok: true,
      message: "Main Admin password updated. Other active sessions have been signed out.",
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

    await writeAuditLog({
      actor_id: mainAdmin.userId,
      actor_email: mainAdmin.email,
      action: "sub_admin_password_reset",
      entity_type: "admin_profiles",
      entity_id: input.userId,
      metadata: { target_email: target.email, target_name: target.full_name },
    });

    return {
      ok: true,
      message: `Password reset for ${target.full_name}. Their previous sessions have been signed out.`,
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
    summary_note: `Mark "${topic.topic_title}" as ${parsedStatus.data}`,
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
  const offeringCheck = await validateSyllabusSubjectOfferings(supabase, {
    sessionId: parsed.data.session_id,
    semesterId: parsed.data.semester_id,
    subjectId: parsed.data.subject_id,
    branchIds: normalizedBranchIds,
  });
  if (!offeringCheck.ok) {
    return { ok: false, message: offeringCheck.message };
  }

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
  const { data: existing } = await existingQuery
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
    summary_note: `Unit ${parsed.data.unit_number}: ${topicTitle.slice(0, 120)}`,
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

export async function importSyllabusFromBranchAction(input: {
  session_id: string;
  subject_id: string;
  source_semester_id: string;
  source_branch_id: string;
  target_semester_id: string;
  target_branch_ids: string[];
  reset_status: boolean;
  skip_duplicates: boolean;
}): Promise<{ ok: boolean; message: string; importedCount?: number; skippedCount?: number }> {
  const admin = await requireAdmin();

  const schema = z.object({
    session_id: z.string().uuid("Select an academic session."),
    subject_id: z.string().uuid("Select a subject."),
    source_semester_id: z.string().uuid("Select a source semester."),
    source_branch_id: z.string().uuid("Select a source branch."),
    target_semester_id: z.string().uuid("Select a target semester."),
    target_branch_ids: z
      .array(z.string().uuid())
      .min(1, "Select at least one target branch."),
    reset_status: z.boolean(),
    skip_duplicates: z.boolean(),
  });

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const targetBranchIds = Array.from(new Set(parsed.data.target_branch_ids));

  if (
    parsed.data.source_semester_id === parsed.data.target_semester_id &&
    targetBranchIds.includes(parsed.data.source_branch_id)
  ) {
    return {
      ok: false,
      message: "Source and target cannot be the same branch in the same semester.",
    };
  }

  if (
    !canAdminManageBranches(
      admin,
      "syllabus_topics",
      targetBranchIds,
      parsed.data.target_semester_id,
      parsed.data.subject_id
    )
  ) {
    return {
      ok: false,
      message: "You do not have permission to import syllabus into the selected target branch/semester.",
    };
  }

  const supabase = await createServerSupabaseClient();

  const offeringCheck = await validateSyllabusSubjectOfferings(supabase, {
    sessionId: parsed.data.session_id,
    semesterId: parsed.data.target_semester_id,
    subjectId: parsed.data.subject_id,
    branchIds: targetBranchIds,
  });
  if (!offeringCheck.ok) {
    return { ok: false, message: offeringCheck.message };
  }

  const { data: sourceCandidates, error: sourceError } = await supabase
    .from("syllabus_topics")
    .select(
      "id, unit_number, unit_title, topic_title, notes, status, sort_order, branch_id, branch_ids, created_at"
    )
    .eq("session_id", parsed.data.session_id)
    .eq("semester_id", parsed.data.source_semester_id)
    .eq("subject_id", parsed.data.subject_id)
    .order("unit_number", { ascending: true })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (sourceError) {
    console.error("[importSyllabusFromBranchAction:source]", sourceError);
    return { ok: false, message: "Could not load syllabus topics from the source branch." };
  }

  const matchesBranch = (
    row: { branch_id: string | null; branch_ids: string[] | null },
    branchId: string
  ) => {
    if (Array.isArray(row.branch_ids) && row.branch_ids.length > 0) {
      return row.branch_ids.includes(branchId);
    }
    if (row.branch_id) return row.branch_id === branchId;
    return true;
  };

  type SourceRow = {
    id: string;
    unit_number: number;
    unit_title: string;
    topic_title: string;
    notes: string | null;
    status: "upcoming" | "ongoing" | "completed";
    sort_order: number;
    branch_id: string | null;
    branch_ids: string[] | null;
    created_at: string;
  };

  const sourceTopics = ((sourceCandidates ?? []) as SourceRow[]).filter((row) =>
    matchesBranch(row, parsed.data.source_branch_id)
  );

  if (sourceTopics.length === 0) {
    return {
      ok: false,
      message: "No syllabus topics found in the selected source branch and semester.",
    };
  }

  // Deduplicate source topics by unit_number + normalized topic_title in case source has overlaps
  const dedupedSource: SourceRow[] = [];
  const seenSourceKeys = new Set<string>();
  for (const row of sourceTopics) {
    const key = `${row.unit_number}::${row.topic_title.trim().toLowerCase()}`;
    if (seenSourceKeys.has(key)) continue;
    seenSourceKeys.add(key);
    dedupedSource.push(row);
  }

  // Optionally skip topics that already exist in any target branch for the target semester
  const existingTargetKeys = new Set<string>();
  if (parsed.data.skip_duplicates) {
    const { data: targetCandidates } = await supabase
      .from("syllabus_topics")
      .select("unit_number, topic_title, branch_id, branch_ids")
      .eq("session_id", parsed.data.session_id)
      .eq("semester_id", parsed.data.target_semester_id)
      .eq("subject_id", parsed.data.subject_id);

    for (const row of (targetCandidates ?? []) as Array<{
      unit_number: number;
      topic_title: string;
      branch_id: string | null;
      branch_ids: string[] | null;
    }>) {
      const overlapsTarget = targetBranchIds.some((bid) => matchesBranch(row, bid));
      if (overlapsTarget) {
        existingTargetKeys.add(`${row.unit_number}::${row.topic_title.trim().toLowerCase()}`);
      }
    }
  }

  const topicsToImport = parsed.data.skip_duplicates
    ? dedupedSource.filter(
        (row) =>
          !existingTargetKeys.has(`${row.unit_number}::${row.topic_title.trim().toLowerCase()}`)
      )
    : dedupedSource;

  const skippedCount = dedupedSource.length - topicsToImport.length;

  if (topicsToImport.length === 0) {
    return {
      ok: false,
      message: `All ${dedupedSource.length} topic(s) already exist in the target branch.`,
      importedCount: 0,
      skippedCount,
    };
  }

  const singleBranchId = targetBranchIds.length === 1 ? targetBranchIds[0] : null;

  if (admin.profile.role === "main_admin") {
    const rows = topicsToImport.map((topic, idx) => ({
      session_id: parsed.data.session_id,
      semester_id: parsed.data.target_semester_id,
      branch_id: singleBranchId,
      branch_ids: targetBranchIds,
      subject_id: parsed.data.subject_id,
      unit_number: topic.unit_number,
      unit_title: topic.unit_title,
      topic_title: topic.topic_title.slice(0, 240),
      notes: topic.notes,
      status: parsed.data.reset_status ? "upcoming" : topic.status,
      sort_order: topic.sort_order ?? idx + 1,
      published_by: admin.userId,
      approved_by: admin.userId,
    }));

    const { error } = await supabase.from("syllabus_topics").insert(rows);
    if (error) {
      console.error("[importSyllabusFromBranchAction:insert]", error);
      return { ok: false, message: "Could not import syllabus topics." };
    }

    await writeAuditLog({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "syllabus_import_branch",
      entity_type: "syllabus_topics",
      metadata: {
        subject_id: parsed.data.subject_id,
        source_branch_id: parsed.data.source_branch_id,
        source_semester_id: parsed.data.source_semester_id,
        target_branch_ids: targetBranchIds,
        target_semester_id: parsed.data.target_semester_id,
        imported_count: rows.length,
        skipped_count: skippedCount,
      },
    });

    revalidateContentEntity("syllabus_topics");
    const skipNote = skippedCount > 0 ? ` (${skippedCount} duplicate(s) skipped)` : "";
    return {
      ok: true,
      message: `Imported ${rows.length} syllabus topic(s)${skipNote}.`,
      importedCount: rows.length,
      skippedCount,
    };
  }

  const pendingRows = topicsToImport.map((topic, idx) => ({
    entity_type: "syllabus_topics",
    action: "create",
    target_id: null,
    session_id: parsed.data.session_id,
    semester_id: parsed.data.target_semester_id,
    branch_id: singleBranchId,
    branch_ids: targetBranchIds,
    subject_id: parsed.data.subject_id,
    payload: {
      session_id: parsed.data.session_id,
      semester_id: parsed.data.target_semester_id,
      branch_id: singleBranchId,
      branch_ids: targetBranchIds,
      subject_id: parsed.data.subject_id,
      unit_number: topic.unit_number,
      unit_title: topic.unit_title,
      topic_title: topic.topic_title.slice(0, 240),
      notes: topic.notes,
      status: parsed.data.reset_status ? "upcoming" : topic.status,
      sort_order: topic.sort_order ?? idx + 1,
    },
    pending_files: [],
    removed_document_ids: [],
    summary_note: `Import Unit ${topic.unit_number}: ${topic.topic_title.slice(0, 110)}`,
    status: "pending",
    submitted_by: admin.userId,
    submitted_at: new Date().toISOString(),
  }));

  const { error } = await supabase.from("pending_edits").insert(pendingRows);
  if (error) {
    console.error("[importSyllabusFromBranchAction:pending]", error);
    return { ok: false, message: "Could not submit imported syllabus topics." };
  }

  revalidateTag("admin-badges");
  revalidatePath("/admin", "layout");
  const skipNote = skippedCount > 0 ? ` (${skippedCount} duplicate(s) skipped)` : "";
  return {
    ok: true,
    message: `Submitted ${pendingRows.length} imported topic(s) for Main Admin approval${skipNote}.`,
    importedCount: pendingRows.length,
    skippedCount,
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
    if (error || !data || data.length === 0) break;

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
  const [liveDocs, allEdits, teamRows, siteRows, trashedRows] = await Promise.all([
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
    fetchAllRows<{ documents_data: unknown }>((from, to) =>
      adminClient
        .from("deleted_items")
        .select("documents_data")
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

  const trashedPublicPaths: string[] = [];
  const trashedPendingPaths: string[] = [];
  for (const row of trashedRows) {
    const docs = Array.isArray(row.documents_data)
      ? (row.documents_data as DocumentAttachment[])
      : [];
    for (const d of docs) {
      if (typeof d.storage_path !== "string" || !d.storage_path) continue;
      if (d.bucket === "public-docs") trashedPublicPaths.push(d.storage_path);
      else if (d.bucket === "pending-docs") trashedPendingPaths.push(d.storage_path);
    }
  }

  const activePublicPaths = new Set([
    ...activeDocs
      .filter((d) => d.bucket === "public-docs")
      .map((d) => d.storage_path),
    ...trashedPublicPaths,
    ...teamRows
      .map((t) => t.photo_path)
      .filter((p): p is string => Boolean(p)),
    ...siteRows
      .map((s) => s.support_qr_path)
      .filter((p): p is string => Boolean(p)),
  ]);

  const activePendingPaths = new Set<string>(trashedPendingPaths);
  const finishedPendingPaths = new Set<string>();

  for (const edit of allEdits) {
    const files = Array.isArray(edit.pending_files)
      ? (edit.pending_files as PendingFileMeta[])
      : [];
    for (const f of files) {
      if (f.bucket !== "pending-docs") continue;
      if (edit.status === "draft" || edit.status === "pending" || edit.status === "processing") {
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
  const [pendingFiles, publicFiles, sets] = await Promise.all([
    listAllBucketFiles(adminClient, "pending-docs"),
    listAllBucketFiles(adminClient, "public-docs"),
    computeActiveStorageSets(adminClient),
  ]);

  const staleObjects: StorageObjectSummary[] = [];

  for (const obj of pendingFiles) {
    if (!sets.activePendingPaths.has(obj.path)) {
      staleObjects.push({
        bucket: "pending-docs",
        path: obj.path,
        size_bytes: obj.size_bytes,
        created_at: obj.created_at,
        reason: sets.finishedPendingPaths.has(obj.path)
          ? "rejected_or_approved"
          : "unreferenced",
      });
    }
  }

  for (const obj of publicFiles) {
    if (!sets.activePublicPaths.has(obj.path)) {
      staleObjects.push({
        bucket: "public-docs",
        path: obj.path,
        size_bytes: obj.size_bytes,
        created_at: obj.created_at,
        reason: sets.orphanedPublicPaths.has(obj.path)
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
      message: "Server storage configuration is missing.",
      removedCount: 0,
    };
  }
  if (!targets.length) {
    return { ok: true, message: "No stale files selected.", removedCount: 0 };
  }

  const adminClient = createAdminSupabaseClient();

  // Re-verify server-side that every requested target is genuinely unreferenced/orphaned
  const sets = await computeActiveStorageSets(adminClient);

  const byBucket = new Map<"pending-docs" | "public-docs", string[]>();
  for (const t of targets) {
    if (t.bucket !== "pending-docs" && t.bucket !== "public-docs") continue;
    if (!t.path || t.path.includes("..") || t.path.startsWith("/") || t.path.includes("\\") || t.path.includes("\0")) {
      continue;
    }
    if (t.bucket === "pending-docs" && sets.activePendingPaths.has(t.path)) {
      continue;
    }
    if (t.bucket === "public-docs" && sets.activePublicPaths.has(t.path)) {
      continue;
    }
    const list = byBucket.get(t.bucket) ?? [];
    list.push(t.path);
    byBucket.set(t.bucket, list);
  }

  let removedCount = 0;
  for (const [bucket, paths] of byBucket.entries()) {
    const uniquePaths = Array.from(new Set(paths));
    for (let i = 0; i < uniquePaths.length; i += 100) {
      const chunk = uniquePaths.slice(i, i + 100);
      const { data, error } = await adminClient.storage.from(bucket).remove(chunk);
      if (error) {
        console.error("[cleanupOrphanStorageAction:remove]", error);
        return { ok: false, message: "Could not remove some stale files.", removedCount };
      }
      removedCount += data?.length ?? chunk.length;
    }
  }

  // Remove any dangling documents rows whose parent was deleted
  if (sets.orphanedDocs.length > 0) {
    const orphanIds = sets.orphanedDocs.map((d) => d.id);
    for (let i = 0; i < orphanIds.length; i += 200) {
      await adminClient
        .from("documents")
        .delete()
        .in("id", orphanIds.slice(i, i + 200));
    }
  }

  await writeAuditLog({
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

export async function restoreDeletedItemAction(
  deletedItemId: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  if (!isValidUuid(deletedItemId)) {
    return { ok: false, message: "Invalid item identifier." };
  }

  const client = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: trashRow, error: fetchErr } = await client
    .from("deleted_items")
    .select("*")
    .eq("id", deletedItemId)
    .maybeSingle();

  if (fetchErr || !trashRow) {
    return { ok: false, message: "Deleted item not found or already recovered." };
  }

  const entityType = trashRow.entity_type as ContentEntityType;
  if (!VALID_ENTITY_TYPES.includes(entityType)) {
    return { ok: false, message: "Unsupported item type." };
  }

  const docs = Array.isArray(trashRow.documents_data)
    ? (trashRow.documents_data as DocumentAttachment[])
    : [];

  if (trashRow.item_kind === "document") {
    const doc = docs[0];
    if (!doc) {
      return { ok: false, message: "Attachment metadata is missing and cannot be restored." };
    }
    const parentId =
      doc.entity_id ||
      String((trashRow.record_data as Record<string, unknown> | null)?.parent_entity_id ?? "");
    if (!isValidUuid(parentId)) {
      return { ok: false, message: "Parent item reference is invalid." };
    }
    const { data: parentRow } = await client
      .from(entityType)
      .select("id")
      .eq("id", parentId)
      .maybeSingle();
    if (!parentRow) {
      return {
        ok: false,
        message:
          "The parent entry for this attachment is also deleted. Restore the parent entry first.",
      };
    }

    const { error: docRestoreErr } = await client.from("documents").upsert(
      {
        id: doc.id,
        entity_type: entityType,
        entity_id: parentId,
        bucket: doc.bucket,
        storage_path: doc.storage_path,
        file_name: doc.file_name,
        mime_type: doc.mime_type,
        size_bytes: doc.size_bytes,
        uploaded_by:
          (doc as unknown as { uploaded_by?: string | null }).uploaded_by ?? admin.userId,
        created_at: doc.created_at,
      },
      { onConflict: "id" }
    );
    if (docRestoreErr) {
      console.error("[restoreDeletedItemAction:doc]", docRestoreErr);
      return { ok: false, message: "Could not recover attachment." };
    }

    await client.from("deleted_items").delete().eq("id", deletedItemId);

    await writeAuditLog({
      actor_id: admin.userId,
      actor_email: admin.email,
      action: "restore",
      entity_type: entityType,
      entity_id: parentId,
      metadata: { restored_document_id: doc.id, file_name: doc.file_name },
    });

    revalidateContentEntity(entityType);
    revalidatePath("/admin/trash");
    return { ok: true, message: `Recovered "${doc.file_name}" back to its entry.` };
  }

  // Restore full content row + any attached documents
  const record = (trashRow.record_data ?? {}) as Record<string, unknown>;
  if (!record.id) {
    return { ok: false, message: "Saved record snapshot is incomplete." };
  }

  const { error: restoreErr } = await client.from(entityType).insert(record);
  if (restoreErr) {
    console.error("[restoreDeletedItemAction:content]", restoreErr);
    return {
      ok: false,
      message:
        "Could not recover this item. Its branch, semester, subject, or session may have been deleted, or the item already exists.",
    };
  }

  if (docs.length > 0) {
    const docRows = docs.map((doc) => ({
      id: doc.id,
      entity_type: entityType,
      entity_id: String(record.id),
      bucket: doc.bucket,
      storage_path: doc.storage_path,
      file_name: doc.file_name,
      mime_type: doc.mime_type,
      size_bytes: doc.size_bytes,
      uploaded_by:
        (doc as unknown as { uploaded_by?: string | null }).uploaded_by ?? admin.userId,
      created_at: doc.created_at,
    }));
    const { error: docsErr } = await client
      .from("documents")
      .upsert(docRows, { onConflict: "id" });
    if (docsErr) {
      console.error("[restoreDeletedItemAction:docs]", docsErr);
    }
  }

  await client.from("deleted_items").delete().eq("id", deletedItemId);

  await writeAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "restore",
    entity_type: entityType,
    entity_id: String(record.id),
    metadata: { title: trashRow.title, restored_files: docs.length },
  });

  revalidateContentEntity(entityType);
  revalidatePath("/admin/trash");
  return { ok: true, message: `Recovered "${trashRow.title}" to the live portal.` };
}

export async function permanentlyDeleteItemAction(
  deletedItemId: string
): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  if (!isValidUuid(deletedItemId)) {
    return { ok: false, message: "Invalid item identifier." };
  }

  const client = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const { data: trashRow, error: fetchErr } = await client
    .from("deleted_items")
    .select("*")
    .eq("id", deletedItemId)
    .maybeSingle();

  if (fetchErr || !trashRow) {
    return { ok: false, message: "Item not found or already permanently deleted." };
  }

  const docs = Array.isArray(trashRow.documents_data)
    ? (trashRow.documents_data as DocumentAttachment[])
    : [];

  if (docs.length > 0 && isServiceRoleConfigured()) {
    await removeStorageFilesIfUnreferenced(createAdminSupabaseClient(), docs, [deletedItemId]);
  }

  const { error: delErr } = await client.from("deleted_items").delete().eq("id", deletedItemId);
  if (delErr) {
    console.error("[permanentlyDeleteItemAction]", delErr);
    return { ok: false, message: "Could not permanently delete item." };
  }

  await writeAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "permanent_delete",
    entity_type: String(trashRow.entity_type),
    entity_id: String(trashRow.original_id),
    metadata: { title: trashRow.title, removed_files: docs.length },
  });

  revalidateTag("admin-badges");
  revalidatePath("/admin/trash");
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Permanently deleted "${trashRow.title}".` };
}

export async function emptyTrashAction(): Promise<{ ok: boolean; message: string }> {
  const admin = await requireMainAdmin();
  const client = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const rows = await fetchAllRows<{ id: string; documents_data: unknown }>((from, to) =>
    client
      .from("deleted_items")
      .select("id, documents_data")
      .order("id", { ascending: true })
      .range(from, to)
  );

  if (!rows.length) {
    return { ok: true, message: "Recently Deleted is already empty." };
  }

  const allIds = rows.map((r) => r.id);
  const allDocs: DocumentAttachment[] = [];
  for (const r of rows) {
    if (Array.isArray(r.documents_data)) {
      allDocs.push(...(r.documents_data as DocumentAttachment[]));
    }
  }

  if (allDocs.length > 0 && isServiceRoleConfigured()) {
    await removeStorageFilesIfUnreferenced(createAdminSupabaseClient(), allDocs, allIds);
  }

  for (let i = 0; i < allIds.length; i += 200) {
    const { error: delErr } = await client
      .from("deleted_items")
      .delete()
      .in("id", allIds.slice(i, i + 200));
    if (delErr) {
      console.error("[emptyTrashAction]", delErr);
      return { ok: false, message: "Could not clear all items from Recently Deleted." };
    }
  }

  await writeAuditLog({
    actor_id: admin.userId,
    actor_email: admin.email,
    action: "empty_trash",
    entity_type: "deleted_items",
    metadata: { removed_items: allIds.length, removed_files: allDocs.length },
  });

  revalidateTag("admin-badges");
  revalidatePath("/admin/trash");
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message: `Permanently deleted ${allIds.length} item${allIds.length === 1 ? "" : "s"} from Recently Deleted.`,
  };
}
