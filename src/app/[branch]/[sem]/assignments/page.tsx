import { notFound } from "next/navigation";
import { AssignmentsView } from "@/components/student/assignments-view";
import { getAssignments, getStudentContext } from "@/lib/queries/student";
import { buildStudentHref } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AssignmentsPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const assignments = await getAssignments(ctx);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Assignments</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Last dates, professor&apos;s instructions, and step-by-step guides on how to make each assignment.
        </p>
      </div>
      <AssignmentsView
        assignments={assignments}
        subjects={ctx.subjects}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
      />
    </div>
  );
}

