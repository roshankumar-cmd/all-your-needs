import Link from "next/link";
import { ArrowRight, CheckSquare, FolderKanban, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { canAdminSeeEntitySection, getPendingApprovalsCount, requireAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ENTITY_LABELS } from "@/lib/constants";
import { formatShortDate } from "@/lib/utils";
import type { ContentEntityType } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const admin = await requireAdmin();
  const supabase = await createServerSupabaseClient();
  const isMain = admin.profile.role === "main_admin";

  const [notesRes, assignRes, qRes, examRes, pendingRes, recentLogsRes] = await Promise.all([
    supabase.from("class_notes").select("id", { count: "exact", head: true }),
    supabase.from("assignments").select("id", { count: "exact", head: true }),
    supabase.from("important_questions").select("id", { count: "exact", head: true }),
    supabase.from("exams").select("id", { count: "exact", head: true }),
    isMain
      ? getPendingApprovalsCount().then((count) => ({ count, error: null }))
      : supabase
          .from("pending_edits")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          .eq("submitted_by", admin.userId),
    isMain
      ? supabase
          .from("audit_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const dashboardError =
    notesRes.error ??
    assignRes.error ??
    qRes.error ??
    examRes.error ??
    pendingRes.error ??
    recentLogsRes.error;
  if (dashboardError) {
    console.error("[AdminDashboardPage]", dashboardError);
    throw new Error("Failed to load admin dashboard statistics.");
  }

  const notesCount = notesRes.count;
  const assignCount = assignRes.count;
  const qCount = qRes.count;
  const examCount = examRes.count;
  const pendingCount = pendingRes.count ?? 0;
  const recentLogs = recentLogsRes.data;

  const allSections: ContentEntityType[] = [
    "daily_updates",
    "class_notes",
    "assignments",
    "syllabus_topics",
    "important_questions",
    "exams",
    "opportunities",
    "announcements",
  ];
  const sections = allSections.filter((type) => canAdminSeeEntitySection(admin, type));

  return (
    <div className="space-y-8">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={isMain ? "accent" : "neutral"}>
            {isMain ? "Main Admin" : "Sub-Admin"}
          </Badge>
          {!isMain && admin.profile.has_all_access && (
            <Badge tone="warn">All Access</Badge>
          )}
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Welcome back, {admin.profile.full_name}
        </h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          {isMain
            ? "Publish updates directly, review sub-admin approvals, and manage branches, semesters, and team permissions."
            : "Submit notes, homework, assignments, syllabus, questions, and exams. Main Admin approves changes before students see them."}
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="surface-card p-4">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            Pending Queue
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold" style={{ color: (pendingCount ?? 0) > 0 ? "var(--status-warn)" : "var(--fg)" }}>
            {pendingCount ?? 0}
          </p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            Live Notes
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold">{notesCount ?? 0}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            Assignments
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold">{assignCount ?? 0}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            Important Qs
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold">{qCount ?? 0}</p>
        </div>
        <div className="surface-card p-4">
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            Exams
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold">{examCount ?? 0}</p>
        </div>
      </section>

      {isMain && (
        <section className="grid gap-3 sm:grid-cols-3">
          <Link href="/admin/approvals" className="surface-card flex items-center justify-between p-4 hover:bg-[var(--surface-muted)]">
            <div className="flex items-center gap-3">
              <CheckSquare className="h-5 w-5" style={{ color: "var(--accent)" }} />
              <div>
                <p className="text-sm font-semibold">Pending Approvals</p>
                <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                  {pendingCount ?? 0} waiting review
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4" style={{ color: "var(--fg-muted)" }} />
          </Link>

          <Link href="/admin/structure" className="surface-card flex items-center justify-between p-4 hover:bg-[var(--surface-muted)]">
            <div className="flex items-center gap-3">
              <FolderKanban className="h-5 w-5" style={{ color: "var(--accent)" }} />
              <div>
                <p className="text-sm font-semibold">Branches &amp; Subjects</p>
                <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                  Shared offerings &amp; semesters
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4" style={{ color: "var(--fg-muted)" }} />
          </Link>

          <Link href="/admin/team" className="surface-card flex items-center justify-between p-4 hover:bg-[var(--surface-muted)]">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5" style={{ color: "var(--accent)" }} />
              <div>
                <p className="text-sm font-semibold">Team &amp; Permissions</p>
                <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                  Assign custom scopes
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4" style={{ color: "var(--fg-muted)" }} />
          </Link>
        </section>
      )}

      <section>
        <h2 className="text-base font-semibold">Manage Content</h2>
        {sections.length === 0 ? (
          <div className="surface-card mt-3 p-5 text-sm" style={{ color: "var(--fg-muted)" }}>
            No content sections are assigned to your account yet. Contact the Main Admin to assign a scope rule.
          </div>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sections.map((type) => (
              <Link
                key={type}
                href={`/admin/content/${type}`}
                className="surface-card flex items-center justify-between p-4 transition-colors hover:bg-[var(--surface-muted)]"
              >
                <span className="text-sm font-medium">{ENTITY_LABELS[type]}</span>
                <ArrowRight className="h-4 w-4" style={{ color: "var(--fg-muted)" }} />
              </Link>
            ))}
          </div>
        )}
      </section>

      {isMain && recentLogs && recentLogs.length > 0 && (
        <section className="surface-card p-5">
          <h2 className="text-sm font-semibold">Recent Activity Log</h2>
          <ul className="mt-3 divide-y divide-[var(--border)] text-xs" style={{ borderColor: "var(--border)" }}>
            {recentLogs.map((log: any) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <Badge tone="neutral" className="mr-2 font-mono uppercase">
                    {log.action}
                  </Badge>
                  <span className="font-medium">{log.entity_type}</span>
                  <span className="ml-2" style={{ color: "var(--fg-muted)" }}>
                    by {log.actor_email ?? "admin"}
                  </span>
                </div>
                <span className="font-mono" style={{ color: "var(--fg-muted)" }}>
                  {formatShortDate(log.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

