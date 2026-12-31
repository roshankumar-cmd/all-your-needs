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
    sectionDescription: "Lecture notes, complete chapter PDFs, and searchable class archive.",
    sectionPath: "notes",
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

  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Class Notes & PDFs</h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--fg-muted)" }}>
          Today&apos;s lecture notes plus a searchable archive of previous classes for{" "}
          {ctx.branch.short_label} · {ctx.semester.label}.
        </p>
      </div>
      <NotesView
        notes={notes}
        subjects={ctx.subjects}
        unitTitleByKey={unitTitleByKey}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
      />
    </div>
  );
}

