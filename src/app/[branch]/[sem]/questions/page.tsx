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
    sectionTitle: "Important Qs / PYQs",
    sectionDescription:
      "Exam-focused important questions, professor-marked topics, and previous year question papers (PYQs).",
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
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Important Qs / PYQs</h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--fg-muted)" }}>
          High-yield important questions and previous year question papers (PYQs) organized by subject.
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

