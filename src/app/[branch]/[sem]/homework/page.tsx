import { notFound } from "next/navigation";
import { HomeworkView } from "@/components/student/homework-view";
import { getDailyUpdates, getStudentContext } from "@/lib/queries/student";
import { buildStudentHref } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomeworkPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const updates = await getDailyUpdates(ctx);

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
      />
    </div>
  );
}

