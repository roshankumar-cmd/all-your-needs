import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ContentManager } from "@/components/admin/content-manager";
import { SyllabusManager } from "@/components/admin/syllabus-manager";
import {
  canAdminManageBranches,
  canAdminSeeEntitySection,
  getAdminAllowedScopeIds,
  requireAdmin,
} from "@/lib/auth";
import { ENTITY_LABELS } from "@/lib/constants";
import { getCachedReferenceData } from "@/lib/queries/student";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ContentEntityType, DocumentAttachment } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

const ALLOWED_TYPES = new Set<ContentEntityType>([
  "daily_updates",
  "class_notes",
  "assignments",
  "syllabus_topics",
  "important_questions",
  "exams",
  "opportunities",
  "announcements",
]);

export default async function AdminContentPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ page?: string; tab?: string }>;
}) {
  const [{ type }, resolvedSearch] = await Promise.all([params, searchParams]);
  if (!ALLOWED_TYPES.has(type as ContentEntityType)) {
    notFound();
  }
  const entityType = type as ContentEntityType;
  const notesTab: "daily" | "chapters" =
    entityType === "class_notes" && resolvedSearch.tab === "chapters" ? "chapters" : "daily";

  const rawPage = Number(resolvedSearch.page ?? "1");
  const currentPage =
    Number.isFinite(rawPage) && rawPage >= 1
      ? Math.min(Math.floor(rawPage), Number.MAX_SAFE_INTEGER)
      : 1;
  const rangeFrom = (currentPage - 1) * PAGE_SIZE;
  const rangeTo = rangeFrom + PAGE_SIZE - 1;

  const admin = await requireAdmin();
  if (!canAdminSeeEntitySection(admin, entityType)) {
    return (
      <div className="surface-card mx-auto max-w-lg p-6 text-center">
        <h1 className="text-lg font-semibold">No Permission for {ENTITY_LABELS[entityType]}</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--fg-muted)" }}>
          Your current scope rules do not include access to {ENTITY_LABELS[entityType]}. Ask the Main Admin if you need permission for this section.
        </p>
        <div className="mt-4">
          <Link href="/admin" className="btn-secondary inline-flex">
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const [supabase, refData] = await Promise.all([
    createServerSupabaseClient(),
    getCachedReferenceData(),
  ]);

  let items: unknown[] | null = null;
  let totalCount = 0;
  let classNoteTabCounts: { daily: number; chapters: number } | undefined;

  if (entityType === "syllabus_topics") {
    const res = await supabase
      .from(entityType)
      .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)", {
        count: "exact",
      })
      .order("unit_number", { ascending: true })
      .limit(500);
    if (res.error) {
      console.error("[AdminContentPage:syllabus_topics]", res.error);
      throw new Error("Failed to load syllabus topics.");
    }
    items = res.data;
    totalCount = res.count ?? res.data?.length ?? 0;
  } else if (entityType === "class_notes") {
    const [dailyCountRes, chapterCountRes] = await Promise.all([
      supabase
        .from("class_notes")
        .select("id", { count: "exact", head: true })
        .eq("is_chapter_complete", false),
      supabase
        .from("class_notes")
        .select("id", { count: "exact", head: true })
        .eq("is_chapter_complete", true),
    ]);
    if (dailyCountRes.error || chapterCountRes.error) {
      console.error("[AdminContentPage:class_notes:count]", dailyCountRes.error ?? chapterCountRes.error);
      throw new Error("Failed to load class notes.");
    }
    classNoteTabCounts = {
      daily: dailyCountRes.count ?? 0,
      chapters: chapterCountRes.count ?? 0,
    };
    totalCount = notesTab === "chapters" ? classNoteTabCounts.chapters : classNoteTabCounts.daily;
    const preTotalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
    if (currentPage > preTotalPages) {
      redirect(`/admin/content/${entityType}?page=${preTotalPages}&tab=${notesTab}`);
    }
    const res = await supabase
      .from("class_notes")
      .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)", {
        count: "exact",
      })
      .eq("is_chapter_complete", notesTab === "chapters")
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("created_at", { ascending: false })
      .range(rangeFrom, rangeTo);
    if (res.error) {
      if (res.error.code === "PGRST103") {
        const safeTotalPages = Math.max(1, Math.ceil((res.count ?? totalCount) / PAGE_SIZE));
        redirect(`/admin/content/${entityType}?page=${safeTotalPages}&tab=${notesTab}`);
      }
      console.error("[AdminContentPage:class_notes]", res.error);
      throw new Error("Failed to load class notes.");
    }
    items = res.data;
    totalCount = res.count ?? res.data?.length ?? totalCount;
  } else {
    const countRes = await supabase
      .from(entityType)
      .select("id", { count: "exact", head: true });
    if (countRes.error) {
      console.error(`[AdminContentPage:${entityType}:count]`, countRes.error);
      throw new Error(`Failed to load ${entityType.replace("_", " ")}.`);
    }
    totalCount = countRes.count ?? 0;
    const preTotalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
    if (currentPage > preTotalPages) {
      redirect(`/admin/content/${entityType}?page=${preTotalPages}`);
    }
    const res = await supabase
      .from(entityType)
      .select(
        entityType === "opportunities" || entityType === "announcements"
          ? "*, branch:branches(*), semester:semesters(*)"
          : "*, subject:subjects(*), branch:branches(*), semester:semesters(*)",
        { count: "exact" }
      )
      .order("sort_order", { ascending: true, nullsFirst: true })
      .order("created_at", { ascending: false })
      .range(rangeFrom, rangeTo);
    if (res.error) {
      if (res.error.code === "PGRST103") {
        const safeTotalPages = Math.max(1, Math.ceil((res.count ?? totalCount) / PAGE_SIZE));
        redirect(`/admin/content/${entityType}?page=${safeTotalPages}`);
      }
      console.error(`[AdminContentPage:${entityType}]`, res.error);
      throw new Error(`Failed to load ${entityType.replace("_", " ")}.`);
    }
    items = res.data;
    totalCount = res.count ?? res.data?.length ?? totalCount;
  }

  let hydratedItems = (items ?? []) as any[];
  if (entityType !== "syllabus_topics" && hydratedItems.length > 0) {
    const { data: docs, error: docsError } = await supabase
      .from("documents")
      .select("*")
      .eq("entity_type", entityType)
      .in(
        "entity_id",
        hydratedItems.map((i) => i.id)
      );
    if (docsError) {
      console.error("[AdminContentPage:documents]", docsError);
      throw new Error("Failed to load document attachments.");
    }
    const grouped = new Map<string, DocumentAttachment[]>();
    for (const doc of (docs ?? []) as DocumentAttachment[]) {
      const list = grouped.get(doc.entity_id) ?? [];
      list.push(doc);
      grouped.set(doc.entity_id, list);
    }
    hydratedItems = hydratedItems.map((item) => ({
      ...item,
      documents: grouped.get(item.id) ?? [],
    }));
  }

  const allowedScope = getAdminAllowedScopeIds(admin, entityType);
  hydratedItems = hydratedItems.map((item) => {
    const itemBranchIds: string[] | null =
      Array.isArray(item.branch_ids) && item.branch_ids.length > 0
        ? item.branch_ids
        : item.branch_id
          ? [item.branch_id]
          : null;
    return {
      ...item,
      _canManage: canAdminManageBranches(
        admin,
        entityType,
        itemBranchIds,
        item.semester_id ?? null,
        item.subject_id ?? null
      ),
    };
  });

  if (entityType === "syllabus_topics") {
    return (
      <div className="space-y-4">
        {totalCount > hydratedItems.length && (
          <div
            role="status"
            className="rounded-lg border px-4 py-2.5 text-xs font-medium"
            style={{
              backgroundColor: "var(--status-warn-bg)",
              borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
              color: "var(--status-warn)",
            }}
          >
            Showing the first {hydratedItems.length} of {totalCount} syllabus topics.
          </div>
        )}
        <SyllabusManager
          role={admin.profile.role}
          items={hydratedItems}
          branches={refData.branches}
          semesters={refData.semesters}
          sessions={refData.sessions}
          subjects={refData.subjects}
          allowedScope={allowedScope}
        />
      </div>
    );
  }

  let unitSuggestionsBySubject: Record<string, string[]> | undefined;
  let unitTitleByKey: Record<string, string> | undefined;
  let syllabusSuggestionsTruncated: { shown: number; total: number } | null = null;

  if (entityType === "class_notes" || entityType === "daily_updates") {
    const {
      data: syllabusRows,
      count: syllabusTotalCount,
      error: syllabusError,
    } = await supabase
      .from("syllabus_topics")
      .select("subject_id, unit_number, unit_title", { count: "exact" })
      .order("unit_number", { ascending: true })
      .order("id", { ascending: true })
      .limit(1000);
    if (syllabusError) {
      console.error("[AdminContentPage:unitSuggestions]", syllabusError);
      throw new Error("Failed to load syllabus unit suggestions.");
    }
    if ((syllabusTotalCount ?? 0) > (syllabusRows?.length ?? 0)) {
      syllabusSuggestionsTruncated = {
        shown: syllabusRows?.length ?? 0,
        total: syllabusTotalCount ?? 0,
      };
    }

    const suggestionsMap = new Map<string, Map<string, string>>();
    const titleMap: Record<string, string> = {};

    const addSuggestion = (subjectId: string, rawTitle: string | null | undefined) => {
      const title = rawTitle?.trim();
      if (!subjectId || !title) return;
      const existing = suggestionsMap.get(subjectId) ?? new Map<string, string>();
      const norm = title.toLowerCase();
      if (!existing.has(norm)) {
        existing.set(norm, title);
      }
      suggestionsMap.set(subjectId, existing);
    };

    for (const row of (syllabusRows ?? []) as Array<{
      subject_id: string;
      unit_number: number;
      unit_title: string | null;
    }>) {
      addSuggestion(row.subject_id, row.unit_title);
      const key = `${row.subject_id}:${row.unit_number}`;
      const title = row.unit_title?.trim();
      if (title && !titleMap[key]) {
        titleMap[key] = title;
      }
    }

    for (const note of hydratedItems) {
      addSuggestion(note.subject_id, note.unit_name);
    }

    unitSuggestionsBySubject = {};
    for (const [subjectId, map] of suggestionsMap.entries()) {
      unitSuggestionsBySubject[subjectId] = Array.from(map.values());
    }
    unitTitleByKey = titleMap;
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const tabQuery = entityType === "class_notes" ? `&tab=${notesTab}` : "";
  if (currentPage > totalPages) {
    redirect(`/admin/content/${entityType}?page=${totalPages}${tabQuery}`);
  }

  return (
    <div className="space-y-4">
      {syllabusSuggestionsTruncated && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
            color: "var(--status-warn)",
          }}
        >
          Unit name autocomplete is loaded from the first {syllabusSuggestionsTruncated.shown} of{" "}
          {syllabusSuggestionsTruncated.total} syllabus topics.
        </div>
      )}
      <ContentManager
        entityType={entityType}
        role={admin.profile.role}
        userId={admin.userId}
        items={hydratedItems}
        reorderOffset={rangeFrom}
        allowedScope={allowedScope}
        initialNotesTab={notesTab}
        classNoteTabCounts={classNoteTabCounts}
        branches={refData.branches}
        semesters={refData.semesters}
        sessions={refData.sessions}
        subjects={refData.subjects}
        unitSuggestionsBySubject={unitSuggestionsBySubject}
        unitTitleByKey={unitTitleByKey}
      />
      {totalPages > 1 && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--surface)",
          }}
        >
          <span style={{ color: "var(--fg-muted)" }}>
            Showing {rangeFrom + 1}–{Math.min(rangeTo + 1, totalCount)} of {totalCount} items (Page{" "}
            {currentPage} of {totalPages})
          </span>
          <div className="flex items-center gap-2">
            {currentPage > 1 ? (
              <Link
                href={`/admin/content/${entityType}?page=${currentPage - 1}${tabQuery}`}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: "var(--border)" }}
              >
                Previous
              </Link>
            ) : (
              <span
                className="rounded-lg border px-3 py-1.5 text-xs opacity-40"
                style={{ borderColor: "var(--border)" }}
              >
                Previous
              </span>
            )}
            {currentPage < totalPages ? (
              <Link
                href={`/admin/content/${entityType}?page=${currentPage + 1}${tabQuery}`}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: "var(--border)" }}
              >
                Next
              </Link>
            ) : (
              <span
                className="rounded-lg border px-3 py-1.5 text-xs opacity-40"
                style={{ borderColor: "var(--border)" }}
              >
                Next
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
