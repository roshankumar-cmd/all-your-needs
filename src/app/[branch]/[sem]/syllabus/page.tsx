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
    sectionDescription: "Unit-wise syllabus progress across ongoing, completed, and upcoming topics.",
    sectionPath: "syllabus",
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
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Syllabus Tracker
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--fg-muted)" }}>
          Track ongoing, completed, and upcoming topics across every subject.
        </p>
      </div>
      <SyllabusView topics={topics} subjects={ctx.subjects} />
    </div>
  );
}

