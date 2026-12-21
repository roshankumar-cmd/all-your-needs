import { notFound } from "next/navigation";
import { NotesView } from "@/components/student/notes-view";
import { getClassNotes, getStudentContext } from "@/lib/queries/student";
import { buildStudentHref } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function NotesPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const notes = await getClassNotes(ctx);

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
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
      />
    </div>
  );
}

