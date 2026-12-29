import { StructureManager } from "@/components/admin/structure-manager";
import { requireMainAdmin } from "@/lib/auth";
import { getCachedReferenceData } from "@/lib/queries/student";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminStructurePage() {
  const [, supabase, refData] = await Promise.all([
    requireMainAdmin(),
    createServerSupabaseClient(),
    getCachedReferenceData(),
  ]);

  const { data: offerings } = await supabase
    .from("subject_offerings")
    .select("*, branch:branches(short_label)")
    .limit(500);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Branches, Semesters &amp; Subjects</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Configure shared common subjects across CSE, IT, ECE, and MECH, activate future semesters, and manage academic sessions.
        </p>
      </div>
      <StructureManager
        branches={refData.branches}
        semesters={refData.semesters}
        sessions={refData.sessions}
        subjects={refData.subjects}
        offerings={offerings ?? []}
      />
    </div>
  );
}
