import { notFound } from "next/navigation";
import { HomeworkView } from "@/components/student/homework-view";
import { getDailyUpdates, getStudentContext } from "@/lib/queries/student";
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
    sectionTitle: "Homework",
    sectionDescription: "Tomorrow's homework, upcoming tasks, and past class homework archive.",
    sectionSlug: "homework",
  });
}

export default async function HomeworkPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const updates = await getDailyUpdates(ctx);
  const renderedAt = new Date().toISOString();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Homework</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Tomorrow&apos;s homework and past archive. Checkboxes stay saved privately on your device.
        </p>
      </div>
      <HomeworkView
        updates={updates}
        subjects={ctx.subjects}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
        renderedAt={renderedAt}
      />
    </div>
  );
}

