import { StructureManager } from "@/components/admin/structure-manager";
import { requireMainAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AcademicSession, Branch, Semester, Subject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminStructurePage() {
  await requireMainAdmin();
  const supabase = await createServerSupabaseClient();

  const [
    { data: branches },
    { data: semesters },
    { data: sessions },
    { data: subjects },
    { data: offerings },
  ] = await Promise.all([
    supabase.from("branches").select("*").order("sort_order"),
    supabase.from("semesters").select("*").order("number"),
    supabase.from("academic_sessions").select("*").order("is_current", { ascending: false }),
    supabase.from("subjects").select("*").order("code"),
    supabase.from("subject_offerings").select("*, branch:branches(short_label)"),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Branches, Semesters &amp; Subjects</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Configure shared common subjects across CSE, IT, ECE, and MECH, activate future semesters, and manage academic sessions.
        </p>
      </div>
      <StructureManager
        branches={(branches ?? []) as Branch[]}
        semesters={(semesters ?? []) as Semester[]}
        sessions={(sessions ?? []) as AcademicSession[]}
        subjects={(subjects ?? []) as Subject[]}
        offerings={offerings ?? []}
      />
    </div>
  );
}

