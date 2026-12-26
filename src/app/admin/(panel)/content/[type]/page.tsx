import Link from "next/link";
import { notFound } from "next/navigation";
import { ContentManager } from "@/components/admin/content-manager";
import { SyllabusManager } from "@/components/admin/syllabus-manager";
import { requireAdmin } from "@/lib/auth";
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
  searchParams: Promise<{ page?: string }>;
}) {
  const [{ type }, resolvedSearch] = await Promise.all([params, searchParams]);
  if (!ALLOWED_TYPES.has(type as ContentEntityType)) {
    notFound();
  }
  const entityType = type as ContentEntityType;

  const rawPage = Number(resolvedSearch.page ?? "1");
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const rangeFrom = (currentPage - 1) * PAGE_SIZE;
  const rangeTo = rangeFrom + PAGE_SIZE - 1;

  const [admin, supabase, refData] = await Promise.all([
    requireAdmin(),
    createServerSupabaseClient(),
    getCachedReferenceData(),
  ]);

  let items: unknown[] | null = null;
  let totalCount = 0;

  if (entityType === "syllabus_topics") {
    const res = await supabase
      .from(entityType)
      .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)")
      .order("unit_number", { ascending: true })
      .limit(500);
    items = res.data;
    totalCount = res.data?.length ?? 0;
  } else {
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
    items = res.data;
    totalCount = res.count ?? res.data?.length ?? 0;
  }

  let hydratedItems = (items ?? []) as any[];
  if (entityType !== "syllabus_topics" && hydratedItems.length > 0) {
    const { data: docs } = await supabase
      .from("documents")
      .select("*")
      .eq("entity_type", entityType)
      .in(
        "entity_id",
        hydratedItems.map((i) => i.id)
      );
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

  if (entityType === "syllabus_topics") {
    return (
      <SyllabusManager
        role={admin.profile.role}
        items={hydratedItems}
        branches={refData.branches}
        semesters={refData.semesters}
        sessions={refData.sessions}
        subjects={refData.subjects}
      />
    );
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <ContentManager
        entityType={entityType}
        role={admin.profile.role}
        userId={admin.userId}
        items={hydratedItems}
        reorderOffset={rangeFrom}
        branches={refData.branches}
        semesters={refData.semesters}
        sessions={refData.sessions}
        subjects={refData.subjects}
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
                href={`/admin/content/${entityType}?page=${currentPage - 1}`}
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
                href={`/admin/content/${entityType}?page=${currentPage + 1}`}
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
