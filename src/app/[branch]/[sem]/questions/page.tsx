import { notFound } from "next/navigation";
import { QuestionsView } from "@/components/student/questions-view";
import { getImportantQuestions, getStudentContext } from "@/lib/queries/student";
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
    sectionTitle: "Important Questions",
    sectionDescription: "Exam-focused and professor-marked important questions with answer hints.",
    sectionPath: "questions",
  });
}

export default async function QuestionsPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const questions = await getImportantQuestions(ctx);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Important Questions</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          High-yield questions with a quick filter for those marked directly by professors.
        </p>
      </div>
      <QuestionsView
        questions={questions}
        subjects={ctx.subjects}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
      />
    </div>
  );
}

