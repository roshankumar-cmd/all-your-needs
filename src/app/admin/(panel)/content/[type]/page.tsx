import { notFound } from "next/navigation";
import { ContentManager } from "@/components/admin/content-manager";
import { SyllabusManager } from "@/components/admin/syllabus-manager";
import { requireAdmin } from "@/lib/auth";
import { getCachedReferenceData } from "@/lib/queries/student";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ContentEntityType, DocumentAttachment } from "@/types/database";

export const dynamic = "force-dynamic";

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
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  if (!ALLOWED_TYPES.has(type as ContentEntityType)) {
    notFound();
  }
  const entityType = type as ContentEntityType;

  const [admin, supabase, refData] = await Promise.all([
    requireAdmin(),
    createServerSupabaseClient(),
    getCachedReferenceData(),
  ]);

  const { data: items } =
    entityType === "syllabus_topics"
      ? await supabase
          .from(entityType)
          .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)")
          .order("unit_number", { ascending: true })
          .limit(500)
      : await supabase
          .from(entityType)
          .select(
            entityType === "opportunities" || entityType === "announcements"
              ? "*, branch:branches(*), semester:semesters(*)"
              : "*, subject:subjects(*), branch:branches(*), semester:semesters(*)"
          )
          .order("sort_order", { ascending: true, nullsFirst: true })
          .order("created_at", { ascending: false })
          .limit(100);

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

  return (
    <ContentManager
      entityType={entityType}
      role={admin.profile.role}
      userId={admin.userId}
      items={hydratedItems}
      branches={refData.branches}
      semesters={refData.semesters}
      sessions={refData.sessions}
      subjects={refData.subjects}
    />
  );
}
