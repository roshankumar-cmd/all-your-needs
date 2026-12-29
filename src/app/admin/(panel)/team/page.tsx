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

  const PAGE_SIZE = 500;
  const profiles: AdminProfile[] = [];
  let profileFrom = 0;
  while (true) {
    const { data, error } = await supabase
      .from("admin_profiles")
      .select("*")
      .order("role")
      .order("full_name")
      .order("user_id")
      .range(profileFrom, profileFrom + PAGE_SIZE - 1);
    if (error) {
      if (error.code === "PGRST103" && profileFrom > 0) break;
      console.error("[AdminTeamPage:profiles]", error);
      throw new Error("Failed to load team members and permissions.");
    }
    if (!data || data.length === 0) break;
    profiles.push(...(data as AdminProfile[]));
    if (data.length < PAGE_SIZE) break;
    profileFrom += PAGE_SIZE;
  }

  const scopes: AdminScope[] = [];
  let scopeFrom = 0;
  while (true) {
    const { data, error } = await supabase
      .from("admin_scopes")
      .select("*, branch:branches(*), semester:semesters(*), subject:subjects(*)")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(scopeFrom, scopeFrom + PAGE_SIZE - 1);
    if (error) {
      if (error.code === "PGRST103" && scopeFrom > 0) break;
      console.error("[AdminTeamPage:scopes]", error);
      throw new Error("Failed to load team members and permissions.");
    }
    if (!data || data.length === 0) break;
    scopes.push(...(data as AdminScope[]));
    if (data.length < PAGE_SIZE) break;
    scopeFrom += PAGE_SIZE;
  }

  const totalProfiles = profiles.length;
  const totalScopes = scopes.length;
  const profilesTruncated = false;
  const scopesTruncated = false;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Team &amp; Permissions</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Add sub-admins and assign whatever combination of branches, semesters, subjects, and sections you want.
        </p>
      </div>
      {(profilesTruncated || scopesTruncated) && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
            color: "var(--status-warn)",
          }}
        >
          {profilesTruncated &&
            `Showing the first ${profiles.length} of ${totalProfiles} admin profiles. `}
          {scopesTruncated &&
            `Showing the latest ${scopes.length} of ${totalScopes} scope rules.`}
        </div>
      )}
      <TeamManager
        profiles={profiles}
        scopes={scopes}
        branches={refData.branches}
        semesters={refData.semesters}
        subjects={refData.subjects}
      />
    </div>
  );
}
