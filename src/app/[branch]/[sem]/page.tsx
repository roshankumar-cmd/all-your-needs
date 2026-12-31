import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Megaphone } from "lucide-react";
import {
  DailyOverviewFeed,
  type AttachedNoteRef,
} from "@/components/student/daily-overview-feed";
import {
  getAnnouncements,
  getClassNotes,
  getDailyUpdates,
  getStudentContext,
} from "@/lib/queries/student";
import { buildStudentSectionMetadata } from "@/lib/seo";
import { buildStudentHref, formatShortDate, getTodayISO } from "@/lib/utils";

export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  return buildStudentSectionMetadata({
    branch,
    sem,
    sectionTitle: "Daily Overview",
    sectionDescription: "Today's class updates, lecture notes, homework, and announcements.",
  });
}

export default async function StudentDashboardPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const [daily, notes, announcements] = await Promise.all([
    getDailyUpdates(ctx),
    getClassNotes(ctx),
    getAnnouncements(ctx),
  ]);

  const basePath = buildStudentHref(ctx.branch.code, ctx.semester.number);
  const today = getTodayISO();

  const attachedNoteByKey: Record<string, AttachedNoteRef> = {};
  const notesByKey = new Map<string, typeof notes>();
  for (const note of notes) {
    if ((note.documents?.length ?? 0) === 0) continue;
    const key = `${note.subject_id}:${note.topic_date}`;
    const list = notesByKey.get(key) ?? [];
    list.push(note);
    notesByKey.set(key, list);
  }
  for (const [key, matching] of notesByKey.entries()) {
    const preferred = matching.find((n) => !n.is_chapter_complete) ?? matching[0];
    attachedNoteByKey[key] = {
      id: preferred.id,
      fileCount: preferred.documents?.length ?? 0,
    };
  }

  const pinnedAnnouncements = announcements
    .filter((a) => (!a.expires_on || a.expires_on >= today) && (a.is_pinned || a.priority === "urgent"))
    .slice(0, 1);

  const sessionalCount = ctx.subjects.filter((s) => s.category === "sessional").length;
  const theoryCount = ctx.subjects.length - sessionalCount;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header summary */}
      <div
        className="flex flex-col gap-3 border-b pb-3.5 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:pb-5"
        style={{ borderColor: "var(--border)" }}
      >
        <div>
          <p className="font-mono text-[11px] font-medium uppercase sm:text-xs" style={{ color: "var(--accent)" }}>
            {ctx.branch.name} · {ctx.semester.label}
          </p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight sm:mt-1 sm:text-2xl">
            Today&apos;s Overview
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--fg-muted)" }}>
            {formatShortDate(today)} ·{" "}
            {sessionalCount > 0
              ? `${theoryCount} ${theoryCount === 1 ? "subject" : "subjects"} · ${sessionalCount} ${sessionalCount === 1 ? "sessional" : "sessionals"}`
              : `${ctx.subjects.length} active subjects`}
          </p>
        </div>
      </div>

      {!ctx.semester.is_active && (
        <div
          role="status"
          className="surface-card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
          style={{
            borderColor: "var(--accent-border)",
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent)",
          }}
        >
          <p className="font-medium">
            {ctx.branch.short_label} · {ctx.semester.label} is coming soon — notes and updates will appear here once this semester starts.
          </p>
        </div>
      )}

      {pinnedAnnouncements.map((notice) => (
        <Link
          key={notice.id}
          href={`${basePath}/announcements`}
          className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-muted)]"
          style={{
            borderColor:
              notice.priority === "urgent"
                ? "color-mix(in srgb, var(--status-danger) 40%, var(--border))"
                : "var(--accent-border)",
          }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Megaphone
              className="h-4 w-4 shrink-0"
              style={{
                color: notice.priority === "urgent" ? "var(--status-danger)" : "var(--status-warn)",
              }}
            />
            <span className="truncate text-sm font-medium">{notice.title}</span>
          </div>
          <span
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium"
            style={{ color: "var(--accent)" }}
          >
            Read notice
            <ArrowRight className="h-3 w-3" />
          </span>
        </Link>
      ))}

      <DailyOverviewFeed
        updates={daily}
        attachedNoteByKey={attachedNoteByKey}
        basePath={basePath}
        emptyBranchLabel={`${ctx.branch.short_label} Sem ${ctx.semester.number}`}
      />
    </div>
  );
}
