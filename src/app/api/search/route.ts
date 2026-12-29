import { NextResponse } from "next/server";
import type { SearchIndexItem } from "@/components/student/student-shell";
import { getStudentContext, getStudentShellData } from "@/lib/queries/student";
import { buildStudentHref, formatShortDate } from "@/lib/utils";

function truncate(text: string | null | undefined, max: number): string {
  if (!text) return "";
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const branch = searchParams.get("branch")?.trim() ?? "";
  const sem = searchParams.get("sem")?.trim() ?? "";

  if (!branch || !sem) {
    return NextResponse.json(
      { items: [] },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const ctx = await getStudentContext(branch, sem);
  if (!ctx) {
    return NextResponse.json(
      { items: [] },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { daily, notes, assignments, opportunities, announcements, syllabus, questions, exams } =
    await getStudentShellData(ctx);

  const basePath = buildStudentHref(ctx.branch.code, ctx.semester.number);

  const items: SearchIndexItem[] = [
    ...notes.map((n) => ({
      id: n.id,
      category: "Note" as const,
      title: truncate(n.title, 120),
      subtitle: truncate(`${n.subject?.short_name ?? ""} · ${formatShortDate(n.topic_date)}`, 100),
      href: `${basePath}/notes?note=${encodeURIComponent(n.id)}`,
    })),
    ...assignments.map((a) => ({
      id: a.id,
      category: "Assignment" as const,
      title: truncate(a.title, 120),
      subtitle: truncate(`${a.subject?.short_name ?? ""} · Due ${formatShortDate(a.due_at)}`, 100),
      href: `${basePath}/assignments?item=${encodeURIComponent(a.id)}`,
    })),
    ...opportunities.map((o) => ({
      id: o.id,
      category: "Opportunity" as const,
      title: truncate(o.title, 120),
      subtitle: truncate(
        `${o.organizer ?? o.opportunity_type}${o.registration_deadline ? ` · Closes ${formatShortDate(o.registration_deadline)}` : ""}`,
        100
      ),
      href: `${basePath}/opportunities?item=${encodeURIComponent(o.id)}`,
    })),
    ...announcements.map((an) => ({
      id: an.id,
      category: "Announcement" as const,
      title: truncate(an.title, 120),
      subtitle: truncate(`${an.priority} · ${formatShortDate(an.announcement_date)}`, 100),
      href: `${basePath}/announcements?item=${encodeURIComponent(an.id)}`,
    })),
    ...daily
      .filter((d) => d.homework_text)
      .map((d) => ({
        id: d.id,
        category: "Homework" as const,
        title: truncate(d.homework_text, 120),
        subtitle: truncate(
          `${d.subject?.short_name ?? ""} · Due ${formatShortDate(d.homework_due_date ?? d.update_date)}`,
          100
        ),
        href: `${basePath}/homework?hw=${encodeURIComponent(d.id)}`,
      })),
    ...questions.map((q) => ({
      id: q.id,
      category: "Question" as const,
      title: truncate(q.question_text, 120),
      subtitle: truncate(`${q.subject?.short_name ?? ""}${q.marks ? ` · ${q.marks}` : ""}`, 100),
      href: `${basePath}/questions?item=${encodeURIComponent(q.id)}`,
      badge: q.is_professor_marked ? "Prof. Marked" : undefined,
    })),
    ...syllabus.map((t) => ({
      id: t.id,
      category: "Syllabus" as const,
      title: truncate(t.topic_title, 120),
      subtitle: truncate(`${t.subject?.short_name ?? ""} · Unit ${t.unit_number} (${t.status})`, 100),
      href: `${basePath}/syllabus?item=${encodeURIComponent(t.id)}`,
    })),
    ...exams.map((e) => ({
      id: e.id,
      category: "Exam" as const,
      title: truncate(e.title, 120),
      subtitle: truncate(`${e.subject?.short_name ?? ""} · ${formatShortDate(e.exam_date)}`, 100),
      href: `${basePath}/exams?item=${encodeURIComponent(e.id)}`,
    })),
  ];

  return NextResponse.json(
    { items },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    }
  );
}
