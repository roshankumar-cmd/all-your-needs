import { ApprovalsQueue } from "@/components/admin/approvals-queue";
import { requireMainAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Branch, ContentEntityType, PendingEdit } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  await requireMainAdmin();
  const supabase = await createServerSupabaseClient();

  const [{ data: rawEdits }, { data: branches }] = await Promise.all([
    supabase
      .from("pending_edits")
      .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)")
      .eq("status", "pending")
      .order("created_at", { ascending: true }),
    supabase.from("branches").select("*").order("sort_order"),
  ]);

  const submitterIds = Array.from(
    new Set((rawEdits ?? []).map((e) => e.submitted_by).filter(Boolean))
  );
  const submitterMap = new Map<string, { full_name: string; email: string }>();
  if (submitterIds.length > 0) {
    const { data: profiles } = await supabase
      .from("admin_profiles")
      .select("user_id, full_name, email")
      .in("user_id", submitterIds);
    for (const p of profiles ?? []) {
      submitterMap.set(p.user_id, { full_name: p.full_name, email: p.email });
    }
  }

  const edits = (rawEdits ?? []).map((e) => ({
    ...e,
    submitter: submitterMap.get(e.submitted_by) ?? null,
  }));

  // Fetch currently live records for update comparisons
  const liveMap: Record<string, Record<string, unknown>> = {};
  const byType = new Map<ContentEntityType, string[]>();
  for (const edit of edits ?? []) {
    if (edit.action === "update" && edit.target_id) {
      const list = byType.get(edit.entity_type as ContentEntityType) ?? [];
      list.push(edit.target_id);
      byType.set(edit.entity_type as ContentEntityType, list);
    }
  }

  for (const [type, ids] of byType.entries()) {
    const { data: rows } = await supabase.from(type).select("*").in("id", ids);
    for (const row of rows ?? []) {
      liveMap[row.id] = row as Record<string, unknown>;
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pending Approvals</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Review sub-admin submissions and PDF attachments before publishing live. Existing approved posts remain untouched until you approve.
        </p>
      </div>
      <ApprovalsQueue
        edits={(edits ?? []) as PendingEdit[]}
        liveMap={liveMap}
        branches={(branches ?? []) as Branch[]}
      />
    </div>
  );
}
