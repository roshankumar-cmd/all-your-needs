import { notFound } from "next/navigation";
import { NotesView } from "@/components/student/notes-view";
import { getClassNotes, getStudentContext, getSyllabusTopics } from "@/lib/queries/student";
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
    sectionTitle: "Class Notes & PDFs",
    sectionDescription: "Daily lecture notes, compiled chapter PDFs, and study materials.",
    sectionSlug: "notes",
  });
}

export default async function NotesPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const [notes, syllabusTopics] = await Promise.all([
    getClassNotes(ctx),
    getSyllabusTopics(ctx),
  ]);

  const unitTitleByKey: Record<string, string> = {};
  for (const topic of syllabusTopics) {
    const key = `${topic.subject_id}:${topic.unit_number}`;
    const title = topic.unit_title?.trim();
    if (title && !unitTitleByKey[key]) {
      unitTitleByKey[key] = title;
    }
  }

  const renderedAt = new Date().toISOString();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Class Notes & PDFs</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Today&apos;s lecture notes plus a searchable archive of previous classes for{" "}
          {ctx.branch.short_label} · {ctx.semester.label}.
        </p>
      </div>
      <NotesView
        notes={notes}
        subjects={ctx.subjects}
        unitTitleByKey={unitTitleByKey}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
        renderedAt={renderedAt}
      />
    </div>
  );
}

