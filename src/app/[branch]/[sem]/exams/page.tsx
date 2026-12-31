import { notFound } from "next/navigation";
import { ExamsView } from "@/components/student/exams-view";
import { getExams, getStudentContext } from "@/lib/queries/student";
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
    sectionTitle: "Examinations",
    sectionDescription: "Upcoming exam schedule, timings, rooms, syllabus coverage, and guidelines.",
    sectionPath: "exams",
  });
}

export default async function ExamsPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const exams = await getExams(ctx);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Examinations</h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--fg-muted)" }}>
          Upcoming schedule, timings, rooms, syllabus covered, and exam instructions.
        </p>
      </div>
      <ExamsView
        exams={exams}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
      />
    </div>
  );
}

