import { notFound } from "next/navigation";
import {
  DailyOverviewFeed,
  type AttachedNoteRef,
} from "@/components/student/daily-overview-feed";
import {
  LiveOverviewDate,
  PinnedAnnouncementBanner,
} from "@/components/student/live-overview-helpers";
import {
  getAnnouncements,
  getClassNotes,
  getDailyUpdates,
  getStudentContext,
} from "@/lib/queries/student";
import { buildStudentSectionMetadata } from "@/lib/seo";
import { buildStudentHref } from "@/lib/utils";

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
  const renderedAt = new Date().toISOString();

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

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div
        className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between"
        style={{ borderColor: "var(--border)" }}
      >
        <div>
          <p className="font-mono text-xs font-medium uppercase" style={{ color: "var(--accent)" }}>
            {ctx.branch.name} · {ctx.semester.label}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Today&apos;s Overview
          </h1>
          <LiveOverviewDate renderedAt={renderedAt} subjectCount={ctx.subjects.length} />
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

      <PinnedAnnouncementBanner
        announcements={announcements}
        basePath={basePath}
        renderedAt={renderedAt}
      />

      <DailyOverviewFeed
        updates={daily}
        attachedNoteByKey={attachedNoteByKey}
        basePath={basePath}
        emptyBranchLabel={`${ctx.branch.short_label} Sem ${ctx.semester.number}`}
        renderedAt={renderedAt}
      />
    </div>
  );
}
