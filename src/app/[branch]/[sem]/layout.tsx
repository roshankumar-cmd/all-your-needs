import { notFound } from "next/navigation";
import { StudentShell, type SearchIndexItem } from "@/components/student/student-shell";
import {
  getDirectoryOverview,
  getStudentContext,
  getStudentShellData,
} from "@/lib/queries/student";
import { getSupportEnabled } from "@/lib/queries/site";
import { buildStudentHref, formatShortDate } from "@/lib/utils";

export const revalidate = 300;
export const dynamicParams = true;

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

  const basePath = buildStudentHref(ctx.branch.code, ctx.semester.number);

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

  const searchItems: SearchIndexItem[] = [
    ...notes.map((n) => ({
      id: n.id,
      category: "Note" as const,
      title: n.title,
      subtitle: `${n.subject?.short_name ?? ""} · ${formatShortDate(n.topic_date)}`,
      href: `${basePath}/notes`,
    })),
    ...assignments.map((a) => ({
      id: a.id,
      category: "Assignment" as const,
      title: a.title,
      subtitle: `${a.subject?.short_name ?? ""} · Due ${formatShortDate(a.due_at)}`,
      href: `${basePath}/assignments`,
    })),
    ...opportunities.map((o) => ({
      id: o.id,
      category: "Opportunity" as const,
      title: o.title,
      subtitle: `${o.organizer ?? o.opportunity_type}${o.registration_deadline ? ` · Closes ${formatShortDate(o.registration_deadline)}` : ""}`,
      href: `${basePath}/opportunities`,
    })),
    ...announcements.map((an) => ({
      id: an.id,
      category: "Announcement" as const,
      title: an.title,
      subtitle: `${an.priority} · ${formatShortDate(an.announcement_date)}`,
      href: `${basePath}/announcements`,
    })),
    ...daily
      .filter((d) => d.homework_text)
      .map((d) => ({
        id: d.id,
        category: "Homework" as const,
        title: d.homework_text ?? "",
        subtitle: `${d.subject?.short_name ?? ""} · Due ${formatShortDate(d.homework_due_date ?? d.update_date)}`,
        href: `${basePath}/homework`,
      })),
    ...questions.map((q) => ({
      id: q.id,
      category: "Question" as const,
      title: q.question_text,
      subtitle: `${q.subject?.short_name ?? ""}${q.marks ? ` · ${q.marks}` : ""}`,
      href: `${basePath}/questions`,
      badge: q.is_professor_marked ? "Prof. Marked" : undefined,
    })),
    ...syllabus.map((t) => ({
      id: t.id,
      category: "Syllabus" as const,
      title: t.topic_title,
      subtitle: `${t.subject?.short_name ?? ""} · Unit ${t.unit_number} (${t.status})`,
      href: `${basePath}/syllabus`,
    })),
    ...exams.map((e) => ({
      id: e.id,
      category: "Exam" as const,
      title: e.title,
      subtitle: `${e.subject?.short_name ?? ""} · ${formatShortDate(e.exam_date)}`,
      href: `${basePath}/exams`,
    })),
  ];

  return (
    <StudentShell
      ctx={ctx}
      searchItems={searchItems}
      freshByTab={freshByTab}
      supportEnabled={supportEnabled}
    >
      {children}
    </StudentShell>
  );
}

