import { TeamManager } from "@/components/admin/team-manager";
import { requireMainAdmin } from "@/lib/auth";
import { getCachedReferenceData } from "@/lib/queries/student";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AdminProfile, AdminScope } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminTeamPage() {
  const [, supabase, refData] = await Promise.all([
    requireMainAdmin(),
    createServerSupabaseClient(),
    getCachedReferenceData(),
  ]);

  const [profilesRes, scopesRes] = await Promise.all([
    supabase.from("admin_profiles").select("*").order("role").order("full_name").limit(200),
    supabase
      .from("admin_scopes")
      .select("*, branch:branches(*), semester:semesters(*), subject:subjects(*)")
      .limit(500),
  ]);

  if (profilesRes.error || scopesRes.error) {
    console.error("[AdminTeamPage]", profilesRes.error ?? scopesRes.error);
    throw new Error("Failed to load team members and permissions.");
  }

  const profiles = profilesRes.data;
  const scopes = scopesRes.data;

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
        branches={refData.branches}
        semesters={refData.semesters}
        subjects={refData.subjects}
      />
    </div>
  );
}
