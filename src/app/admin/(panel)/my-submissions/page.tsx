import { SubmissionsList } from "@/components/admin/submissions-list";
import { getAdminAllowedScopeIds, requireAdmin } from "@/lib/auth";
import { getCachedReferenceData } from "@/lib/queries/student";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PendingEdit } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function MySubmissionsPage() {
  const [admin, supabase, refData] = await Promise.all([
    requireAdmin(),
    createServerSupabaseClient(),
    getCachedReferenceData(),
  ]);

  const [editsRes, approvedRes, rejectedRes] = await Promise.all([
    supabase
      .from("pending_edits")
      .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)", {
        count: "exact",
      })
      .eq("submitted_by", admin.userId)
      .order("updated_at", { ascending: false })
      .limit(50),
    supabase
      .from("pending_edits")
      .select("id", { count: "exact", head: true })
      .eq("submitted_by", admin.userId)
      .eq("status", "approved"),
    supabase
      .from("pending_edits")
      .select("id", { count: "exact", head: true })
      .eq("submitted_by", admin.userId)
      .eq("status", "rejected"),
  ]);

  if (editsRes.error || approvedRes.error || rejectedRes.error) {
    console.error(
      "[MySubmissionsPage]",
      editsRes.error ?? approvedRes.error ?? rejectedRes.error
    );
    throw new Error("Failed to load your submissions.");
  }

  const edits = editsRes.data ?? [];
  const totalSubmissionsCount = editsRes.count ?? edits.length;
  const totalApprovedCount = approvedRes.count;
  const totalRejectedCount = rejectedRes.count;
  const allowedScope = getAdminAllowedScopeIds(admin);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My Submissions</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Edit saved drafts, fix rejected submissions, track pending approvals, and view feedback notes.
        </p>
      </div>
      {totalSubmissionsCount > edits.length && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
            color: "var(--status-warn)",
          }}
        >
          Showing your {edits.length} most recent submissions out of {totalSubmissionsCount}. Clear reviewed history to view older entries.
        </div>
      )}
      <SubmissionsList
        edits={(edits ?? []) as PendingEdit[]}
        totalApprovedCount={totalApprovedCount ?? undefined}
        totalRejectedCount={totalRejectedCount ?? undefined}
        role={admin.profile.role}
        userId={admin.userId}
        branches={refData.branches}
        semesters={refData.semesters}
        sessions={refData.sessions}
        subjects={refData.subjects}
        allowedScope={allowedScope}
      />
    </div>
  );
}
