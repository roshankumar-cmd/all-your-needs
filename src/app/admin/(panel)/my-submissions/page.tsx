import { SubmissionsList } from "@/components/admin/submissions-list";
import { requireAdmin } from "@/lib/auth";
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

  const { data: edits } = await supabase
    .from("pending_edits")
    .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)")
    .eq("submitted_by", admin.userId)
    .order("updated_at", { ascending: false })
    .limit(50);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My Submissions</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Edit saved drafts, fix rejected submissions, track pending approvals, and view feedback notes.
        </p>
      </div>
      <SubmissionsList
        edits={(edits ?? []) as PendingEdit[]}
        role={admin.profile.role}
        userId={admin.userId}
        branches={refData.branches}
        semesters={refData.semesters}
        sessions={refData.sessions}
        subjects={refData.subjects}
      />
    </div>
  );
}
