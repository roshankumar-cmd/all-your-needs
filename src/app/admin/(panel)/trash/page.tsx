import { TrashManager } from "@/components/admin/trash-manager";
import { requireMainAdmin } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { DeletedItem } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminTrashPage() {
  await requireMainAdmin();

  const client = isServiceRoleConfigured()
    ? createAdminSupabaseClient()
    : await createServerSupabaseClient();

  const [trashRes, branchesRes, semestersRes, subjectsRes] = await Promise.all([
    client
      .from("deleted_items")
      .select("*")
      .order("deleted_at", { ascending: false })
      .limit(200),
    client.from("branches").select("id, short_label"),
    client.from("semesters").select("id, label"),
    client.from("subjects").select("id, short_name, name"),
  ]);

  const migrationMissing = Boolean(
    trashRes.error &&
      (trashRes.error.code === "42P01" || trashRes.error.code === "PGRST205")
  );

  const branchLabels: Record<string, string> = {};
  for (const b of branchesRes.data ?? []) {
    branchLabels[b.id as string] = String(b.short_label ?? "");
  }

  const semesterLabels: Record<string, string> = {};
  for (const s of semestersRes.data ?? []) {
    semesterLabels[s.id as string] = String(s.label ?? "");
  }

  const subjectLabels: Record<string, string> = {};
  for (const subj of subjectsRes.data ?? []) {
    subjectLabels[subj.id as string] = String(subj.short_name || subj.name || "");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Recently Deleted</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Recover accidentally deleted notes, assignment PDFs, today&apos;s classes, or other entries — or delete them permanently to free storage.
        </p>
      </div>

      <TrashManager
        initialItems={(trashRes.data ?? []) as DeletedItem[]}
        branchLabels={branchLabels}
        semesterLabels={semesterLabels}
        subjectLabels={subjectLabels}
        migrationMissing={migrationMissing}
      />
    </div>
  );
}
