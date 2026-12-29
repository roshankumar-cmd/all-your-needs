import { ApprovalsQueue } from "@/components/admin/approvals-queue";
import { requireMainAdmin } from "@/lib/auth";
import { getCachedReferenceData } from "@/lib/queries/student";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ContentEntityType, PendingEdit } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const [, supabase, refData] = await Promise.all([
    requireMainAdmin(),
    createServerSupabaseClient(),
    getCachedReferenceData(),
  ]);

  const { data: rawEdits, count: totalPendingCount, error: editsError } = await supabase
    .from("pending_edits")
    .select("*, subject:subjects(*), branch:branches(*), semester:semesters(*)", {
      count: "exact",
    })
    .in("status", ["pending", "processing"])
    .order("created_at", { ascending: true })
    .limit(100);

  if (editsError) {
    console.error("[ApprovalsPage:pending_edits]", editsError);
    throw new Error("Failed to load pending approvals.");
  }

  const submitterIds = Array.from(
    new Set((rawEdits ?? []).map((e) => e.submitted_by).filter(Boolean))
  );

  // Group update/delete target IDs by entity type so we can fetch live records in parallel
  const byType = new Map<ContentEntityType, string[]>();
  for (const edit of rawEdits ?? []) {
    if ((edit.action === "update" || edit.action === "delete") && edit.target_id) {
      const list = byType.get(edit.entity_type as ContentEntityType) ?? [];
      list.push(edit.target_id);
      byType.set(edit.entity_type as ContentEntityType, list);
    }
  }

  const [profilesRes, ...liveResponses] = await Promise.all([
    submitterIds.length > 0
      ? supabase
          .from("admin_profiles")
          .select("user_id, full_name, email")
          .in("user_id", submitterIds)
      : Promise.resolve({
          data: [] as { user_id: string; full_name: string; email: string }[],
          error: null,
        }),
    ...Array.from(byType.entries()).map(([type, ids]) =>
      supabase.from(type).select("*").in("id", ids)
    ),
  ]);

  if (profilesRes.error) {
    console.error("[ApprovalsPage:admin_profiles]", profilesRes.error);
    throw new Error("Failed to load submitter profiles.");
  }
  const liveError = liveResponses.find((r) => r.error)?.error;
  if (liveError) {
    console.error("[ApprovalsPage:live_records]", liveError);
    throw new Error("Failed to load live records for approval diff.");
  }

  const submitterMap = new Map<string, { full_name: string; email: string }>();
  for (const p of profilesRes.data ?? []) {
    submitterMap.set(p.user_id, { full_name: p.full_name, email: p.email });
  }

  const edits = (rawEdits ?? []).map((e) => ({
    ...e,
    submitter: submitterMap.get(e.submitted_by) ?? null,
  }));

  const liveMap: Record<string, Record<string, unknown>> = {};
  for (const res of liveResponses) {
    for (const row of res.data ?? []) {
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
      {(totalPendingCount ?? 0) > edits.length && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
            color: "var(--status-warn)",
          }}
        >
          Showing the oldest {edits.length} of {totalPendingCount} pending submissions. Approve or reject items to reveal more.
        </div>
      )}
      <ApprovalsQueue
        edits={(edits ?? []) as PendingEdit[]}
        liveMap={liveMap}
        branches={refData.branches}
        semesters={refData.semesters}
        subjects={refData.subjects}
      />
    </div>
  );
}
