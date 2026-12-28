import { notFound } from "next/navigation";
import { SyllabusView } from "@/components/student/syllabus-view";
import { getStudentContext, getSyllabusTopics } from "@/lib/queries/student";
import { buildStudentSectionMetadata } from "@/lib/seo";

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
    sectionTitle: "Syllabus Tracker",
    sectionDescription: "Unit-by-unit syllabus progress across ongoing, completed, and upcoming topics.",
    sectionSlug: "syllabus",
  });
}

export default async function SyllabusPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const topics = await getSyllabusTopics(ctx);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Syllabus Tracker</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Track ongoing, completed, and upcoming topics across every subject.
        </p>
      </div>
      <SyllabusView topics={topics} subjects={ctx.subjects} />
    </div>
  );
}

