import type { Metadata } from "next";
import { getStudentContext } from "@/lib/queries/student";

export async function buildStudentSectionMetadata({
  branch,
  sem,
  sectionTitle,
  sectionDescription,
}: {
  branch: string;
  sem: string;
  sectionTitle: string;
  sectionDescription: string;
}): Promise<Metadata> {
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) {
    return {
      title: `${sectionTitle} | All Your Needs`,
      description: sectionDescription,
    };
  }

  const scopeLabel = `${ctx.branch.short_label} ${ctx.semester.label}`;
  return {
    title: `${sectionTitle} — ${scopeLabel} | All Your Needs`,
    description: `${sectionDescription} (${ctx.branch.name}, ${ctx.semester.label}, ${ctx.session.label}).`,
  };
}
