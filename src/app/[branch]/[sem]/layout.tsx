import { notFound } from "next/navigation";
import { StudentShell } from "@/components/student/student-shell";
import {
  getDirectoryOverview,
  getStudentContext,
  getStudentShellData,
} from "@/lib/queries/student";
import { getSupportEnabled } from "@/lib/queries/site";
import { getTodayISO } from "@/lib/utils";

export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  try {
    const { branches, semesters, session, isPreviewMode } = await getDirectoryOverview();
    if (isPreviewMode || !session || !session.is_current) return [];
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
  const nowMs = Date.now();
  const cutoffMs = nowMs - 24 * 60 * 60 * 1000;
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

  const today = getTodayISO();
  const activeAnnouncements = announcements.filter(
    (a) => !a.expires_on || a.expires_on >= today
  );
  const openOpportunities = opportunities.filter((o) => {
    if (!o.registration_deadline) return true;
    const raw = o.registration_deadline.trim();
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59+05:30` : raw;
    const deadlineMs = Date.parse(normalized);
    return Number.isNaN(deadlineMs) || deadlineMs >= nowMs;
  });

  const freshByTab: Record<string, string> = {};
  const freshEntries: [string, string | null][] = [
    ["notes", pickFresh(notes)],
    ["homework", pickFresh(daily.filter((d) => Boolean(d.homework_text && d.homework_text.trim())))],
    ["assignments", pickFresh(assignments)],
    ["syllabus", pickFresh(syllabus)],
    ["questions", pickFresh(questions)],
    ["exams", pickFresh(exams)],
    ["opportunities", pickFresh(openOpportunities)],
    ["announcements", pickFresh(activeAnnouncements)],
  ];
  for (const [key, ts] of freshEntries) {
    if (ts) freshByTab[key] = ts;
  }

  return (
    <StudentShell
      ctx={ctx}
      freshByTab={freshByTab}
      supportEnabled={supportEnabled}
    >
      {children}
    </StudentShell>
  );
}

