import { notFound } from "next/navigation";
import { ContentManager } from "@/components/admin/content-manager";
import { SyllabusManager } from "@/components/admin/syllabus-manager";
import { requireAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  AcademicSession,
  Branch,
  ContentEntityType,
  DocumentAttachment,
  Semester,
  Subject,
} from "@/types/database";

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

  const admin = await requireAdmin();
  const supabase = await createServerSupabaseClient();

  const [
    { data: branches },
    { data: semesters },
    { data: sessions },
    { data: subjects },
    { data: items },
  ] = await Promise.all([
    supabase.from("branches").select("*").order("sort_order"),
    supabase.from("semesters").select("*").order("number"),
    supabase.from("academic_sessions").select("*").order("is_current", { ascending: false }),
    supabase.from("subjects").select("*").order("code"),
    entityType === "syllabus_topics"
      ? supabase
          .from(entityType)
          .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)")
          .order("unit_number", { ascending: true })
          .limit(500)
      : supabase
          .from(entityType)
          .select(
            entityType === "opportunities" || entityType === "announcements"
              ? "*, branch:branches(*), semester:semesters(*)"
              : "*, subject:subjects(*), branch:branches(*), semester:semesters(*)"
          )
          .order("sort_order", { ascending: true, nullsFirst: true })
          .order("created_at", { ascending: false })
          .limit(100),
  ]);

  let hydratedItems = (items ?? []) as any[];
  if (hydratedItems.length > 0) {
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
        branches={(branches ?? []) as Branch[]}
        semesters={(semesters ?? []) as Semester[]}
        sessions={(sessions ?? []) as AcademicSession[]}
        subjects={(subjects ?? []) as Subject[]}
      />
    );
  }

  return (
    <ContentManager
      entityType={entityType}
      role={admin.profile.role}
      userId={admin.userId}
      items={hydratedItems}
      branches={(branches ?? []) as Branch[]}
      semesters={(semesters ?? []) as Semester[]}
      sessions={(sessions ?? []) as AcademicSession[]}
      subjects={(subjects ?? []) as Subject[]}
    />
  );
}

