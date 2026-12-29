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
    supabase
      .from("admin_profiles")
      .select("*", { count: "exact" })
      .order("role")
      .order("full_name")
      .order("user_id")
      .limit(200),
    supabase
      .from("admin_scopes")
      .select("*, branch:branches(*), semester:semesters(*), subject:subjects(*)", {
        count: "exact",
      })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(500),
  ]);

  if (profilesRes.error || scopesRes.error) {
    console.error("[AdminTeamPage]", profilesRes.error ?? scopesRes.error);
    throw new Error("Failed to load team members and permissions.");
  }

  const profiles = (profilesRes.data ?? []) as AdminProfile[];
  const scopes = (scopesRes.data ?? []) as AdminScope[];
  const totalProfiles = profilesRes.count ?? profiles.length;
  const totalScopes = scopesRes.count ?? scopes.length;
  const profilesTruncated = totalProfiles > profiles.length;
  const scopesTruncated = totalScopes > scopes.length;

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
