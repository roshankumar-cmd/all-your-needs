import { notFound } from "next/navigation";
import { OpportunitiesView } from "@/components/student/opportunities-view";
import { getOpportunities, getStudentContext } from "@/lib/queries/student";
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
    sectionTitle: "Opportunities & Hackathons",
    sectionDescription: "Hackathons, internships, workshops, competitions, and registration links.",
    sectionPath: "opportunities",
  });
}

export default async function OpportunitiesPage({
  params,
}: {
  params: Promise<{ branch: string; sem: string }>;
}) {
  const { branch, sem } = await params;
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) notFound();

  const opportunities = await getOpportunities(ctx);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Opportunities &amp; Hackathons
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--fg-muted)" }}>
          Upcoming hackathons, internships, workshops, competitions, and direct registration links.
        </p>
      </div>
      <OpportunitiesView
        opportunities={opportunities}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
      />
    </div>
  );
}
