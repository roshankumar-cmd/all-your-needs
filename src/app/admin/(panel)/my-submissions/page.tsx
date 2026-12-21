import { SubmissionsList } from "@/components/admin/submissions-list";
import { requireAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  AcademicSession,
  Branch,
  PendingEdit,
  Semester,
  Subject,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function MySubmissionsPage() {
  const admin = await requireAdmin();
  const supabase = await createServerSupabaseClient();

  const [
    { data: edits },
    { data: branches },
    { data: semesters },
    { data: sessions },
    { data: subjects },
  ] = await Promise.all([
    supabase
      .from("pending_edits")
      .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)")
      .eq("submitted_by", admin.userId)
      .order("updated_at", { ascending: false })
      .limit(50),
    supabase.from("branches").select("*").order("sort_order"),
    supabase.from("semesters").select("*").order("number"),
    supabase.from("academic_sessions").select("*").order("is_current", { ascending: false }),
    supabase.from("subjects").select("*").order("short_name"),
  ]);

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
        branches={(branches ?? []) as Branch[]}
        semesters={(semesters ?? []) as Semester[]}
        sessions={(sessions ?? []) as AcademicSession[]}
        subjects={(subjects ?? []) as Subject[]}
      />
    </div>
  );
}
