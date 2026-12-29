import { NextResponse } from "next/server";
import type { SearchIndexItem } from "@/components/student/student-shell";
import { ANNOUNCEMENT_PRIORITY_LABELS } from "@/lib/constants";
import { getStudentContext, getStudentShellData } from "@/lib/queries/student";
import { buildStudentHref, formatShortDate, getTodayISO } from "@/lib/utils";

function truncate(text: string | null | undefined, max: number): string {
  if (!text) return "";
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function formatEnumLabel(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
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

  try {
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
    const todayISO = getTodayISO();

    const items: SearchIndexItem[] = [
      ...notes.map((n) => ({
        id: n.id,
        category: "Note" as const,
        title: truncate(n.title, 120),
        subtitle: truncate(
          [
            n.subject?.short_name ?? "",
            n.unit_name?.trim() || (n.unit_number ? `Unit ${n.unit_number}` : ""),
            formatShortDate(n.topic_date),
          ]
            .filter(Boolean)
            .join(" · "),
          100
        ),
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
          `${o.organizer?.trim() || formatEnumLabel(o.opportunity_type)}${o.registration_deadline ? ` · Closes ${formatShortDate(o.registration_deadline)}` : ""}`,
          100
        ),
        href: `${basePath}/opportunities?item=${encodeURIComponent(o.id)}`,
      })),
      ...announcements
        .filter((an) => !an.expires_on || an.expires_on >= todayISO)
        .map((an) => ({
          id: an.id,
          category: "Announcement" as const,
          title: truncate(an.title, 120),
          subtitle: truncate(
            `${ANNOUNCEMENT_PRIORITY_LABELS[an.priority as keyof typeof ANNOUNCEMENT_PRIORITY_LABELS] ?? formatEnumLabel(an.priority)} · ${formatShortDate(an.announcement_date)}`,
            100
          ),
          href: `${basePath}/announcements?item=${encodeURIComponent(an.id)}`,
        })),
      ...daily
        .filter((d) => Boolean(d.homework_text?.trim()))
        .map((d) => ({
          id: d.id,
          category: "Homework" as const,
          title: truncate(d.homework_text, 120),
          subtitle: truncate(
            [
              d.subject?.short_name ?? "",
              d.unit_name?.trim() || "",
              `Due ${formatShortDate(d.homework_due_date ?? d.update_date)}`,
            ]
              .filter(Boolean)
              .join(" · "),
            100
          ),
          href: `${basePath}/homework?hw=${encodeURIComponent(d.id)}`,
        })),
      ...questions.map((q) => ({
        id: q.id,
        category: "Question" as const,
        title: truncate(q.question_text, 120),
        subtitle: truncate(
          [
            q.subject?.short_name ?? "",
            q.chapter_name?.trim() || (q.unit_number ? `Unit ${q.unit_number}` : ""),
            q.marks ?? "",
          ]
            .filter(Boolean)
            .join(" · "),
          100
        ),
        href: `${basePath}/questions?item=${encodeURIComponent(q.id)}`,
        badge: q.is_professor_marked ? "Prof. Marked" : undefined,
      })),
      ...syllabus.map((t) => ({
        id: t.id,
        category: "Syllabus" as const,
        title: truncate(t.topic_title, 120),
        subtitle: truncate(
          `${t.subject?.short_name ?? ""} · Unit ${t.unit_number}${t.unit_title ? `: ${t.unit_title}` : ""} (${formatEnumLabel(t.status)})`,
          100
        ),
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
          "Cache-Control": ctx.isPreviewMode
            ? "no-store"
            : "public, max-age=0, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  } catch (err) {
    console.error("[api/search]", err);
    return NextResponse.json(
      { items: [], error: "Search index temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
