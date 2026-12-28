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
    sectionDescription: "Hackathons, workshops, scholarships, and registration deadlines for students.",
    sectionSlug: "opportunities",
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
  const renderedAt = new Date().toISOString();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Opportunities &amp; Hackathons
        </h1>
        <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
          Upcoming hackathons, internships, workshops, competitions, and direct registration links.
        </p>
      </div>
      <OpportunitiesView
        opportunities={opportunities}
        basePath={buildStudentHref(ctx.branch.code, ctx.semester.number)}
        renderedAt={renderedAt}
      />
    </div>
  );
}
