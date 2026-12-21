import { TeamManager } from "@/components/admin/team-manager";
import { requireMainAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AdminProfile, AdminScope, Branch, Semester, Subject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminTeamPage() {
  await requireMainAdmin();
  const supabase = await createServerSupabaseClient();

  const [
    { data: profiles },
    { data: scopes },
    { data: branches },
    { data: semesters },
    { data: subjects },
  ] = await Promise.all([
    supabase.from("admin_profiles").select("*").order("role").order("full_name"),
    supabase
      .from("admin_scopes")
      .select("*, branch:branches(*), semester:semesters(*), subject:subjects(*)"),
    supabase.from("branches").select("*").order("sort_order"),
    supabase.from("semesters").select("*").order("number"),
    supabase.from("subjects").select("*").order("code"),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Team &amp; Permissions</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Add sub-admins and assign whatever combination of branches, semesters, subjects, and sections you want.
        </p>
      </div>
      <TeamManager
        profiles={(profiles ?? []) as AdminProfile[]}
        scopes={(scopes ?? []) as AdminScope[]}
        branches={(branches ?? []) as Branch[]}
        semesters={(semesters ?? []) as Semester[]}
        subjects={(subjects ?? []) as Subject[]}
      />
    </div>
  );
}

