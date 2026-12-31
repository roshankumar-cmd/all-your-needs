import { notFound } from "next/navigation";
import { StudentShell } from "@/components/student/student-shell";
import type { NotificationItem } from "@/components/ui/notification-bell";
import {
  getDirectoryOverview,
  getStudentContext,
  getStudentShellData,
} from "@/lib/queries/student";
import { getSupportEnabled } from "@/lib/queries/site";
import { buildStudentHref } from "@/lib/utils";

export const revalidate = 300;
export const dynamicParams = true;

function getSubjectShortName(subject: unknown): string | null {
  if (!subject) return null;
  if (Array.isArray(subject)) {
    const first = subject[0] as { short_name?: string } | undefined;
    return first?.short_name ?? null;
  }
  return (subject as { short_name?: string }).short_name ?? null;
}

export async function generateStaticParams() {
  try {
    const { branches, semesters, isPreviewMode } = await getDirectoryOverview();
    if (isPreviewMode) return [];
    const activeSemesters = semesters.filter((s) => s.is_active);
    const params: { branch: string; sem: string }[] = [];
    for (const branch of branches) {
      for (const sem of activeSemesters) {
        params.push({
          branch: branch.code.toLowerCase(),
          sem: `sem-${sem.number}`,
        });
      }
    }
    return params;
  } catch {
    return [];
  }
}

export default async function StudentLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const [
    { daily, notes, assignments, opportunities, announcements, syllabus, questions, exams },
    supportEnabled,
  ] = await Promise.all([getStudentShellData(ctx), getSupportEnabled()]);

  // Track latest created_at per tab for items posted within the last 24 hours
  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
  const pickFresh = (rows: { created_at?: string; updated_at?: string }[]): string | null => {
    let newest: number | null = null;
    for (const r of rows) {
      const ts = Date.parse(r.updated_at || r.created_at || "");
      if (!Number.isNaN(ts) && ts >= cutoffMs && (newest === null || ts > newest)) {
        newest = ts;
      }
    }
    return newest ? new Date(newest).toISOString() : null;
  };

  const freshByTab: Record<string, string> = {};
  const freshEntries: [string, string | null][] = [
    ["notes", pickFresh(notes)],
    ["homework", pickFresh(daily.filter((d) => Boolean(d.homework_text && d.homework_text.trim())))],
    ["assignments", pickFresh(assignments)],
    ["syllabus", pickFresh(syllabus)],
    ["questions", pickFresh(questions)],
    ["exams", pickFresh(exams)],
    ["opportunities", pickFresh(opportunities)],
    ["announcements", pickFresh(announcements)],
  ];
  for (const [key, ts] of freshEntries) {
    if (ts) freshByTab[key] = ts;
  }

  // Build automatic branch + semester academic notifications (newest first)
  const tabHref = (tab: string) =>
    buildStudentHref(ctx.branch.code, ctx.semester.number, tab);

  const rawNotifications: NotificationItem[] = [
    ...announcements.map((a) => ({
      id: `announcement:${a.id}`,
      category: "Announcement" as const,
      title: a.title,
      subtitle: a.priority === "urgent" ? "Urgent notice" : null,
      href: tabHref("announcements"),
      createdAt: a.created_at || a.updated_at || "",
      isUrgent: a.priority === "urgent",
    })),
    ...exams.map((e) => ({
      id: `exam:${e.id}`,
      category: "Exam" as const,
      title: e.title,
      subtitle: getSubjectShortName(e.subject),
      href: tabHref("exams"),
      createdAt: e.created_at || e.updated_at || "",
    })),
    ...assignments.map((a) => ({
      id: `assignment:${a.id}`,
      category: "Assignment" as const,
      title: a.title,
      subtitle: getSubjectShortName(a.subject),
      href: tabHref("assignments"),
      createdAt: a.created_at || a.updated_at || "",
    })),
    ...notes.map((n) => ({
      id: `note:${n.id}`,
      category: "Note" as const,
      title: n.title,
      subtitle: getSubjectShortName(n.subject),
      href: tabHref("notes"),
      createdAt: n.created_at || n.updated_at || "",
    })),
    ...questions.map((q) => ({
      id: `question:${q.id}`,
      category: "Question" as const,
      title: q.question_text,
      subtitle: getSubjectShortName(q.subject),
      href: tabHref("questions"),
      createdAt: q.created_at || q.updated_at || "",
    })),
    ...opportunities.map((o) => ({
      id: `opportunity:${o.id}`,
      category: "Opportunity" as const,
      title: o.title,
      subtitle: o.organizer || null,
      href: tabHref("opportunities"),
      createdAt: o.created_at || o.updated_at || "",
    })),
  ];

  const notifications = rawNotifications
    .filter((item) => Boolean(item.title) && !Number.isNaN(Date.parse(item.createdAt)))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 15);

  return (
    <StudentShell
      ctx={ctx}
      freshByTab={freshByTab}
      supportEnabled={supportEnabled}
      notifications={notifications}
    >
      {children}
    </StudentShell>
  );
}
