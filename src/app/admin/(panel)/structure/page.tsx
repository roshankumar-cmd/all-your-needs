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

  const allOfferings: Array<{
    id: string;
    subject_id: string;
    branch_id: string;
    semester_id: string;
    session_id: string;
    professor_name?: string | null;
    branch?: { short_label: string } | null;
  }> = [];
  const PAGE_SIZE = 1000;
  let from = 0;

  while (true) {
    const { data: page, error: offeringsErr } = await supabase
      .from("subject_offerings")
      .select("*, branch:branches(short_label)")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (offeringsErr) {
      if (offeringsErr.code === "PGRST103" && from > 0) break;
      throw new Error(`Could not load subject offerings: ${offeringsErr.message}`);
    }
    if (!page || page.length === 0) break;
    allOfferings.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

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
        offerings={allOfferings}
      />
    </div>
  );
}
