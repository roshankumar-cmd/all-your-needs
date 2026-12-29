import type { MetadataRoute } from "next";
import { getSupportEnabled } from "@/lib/queries/site";
import { getDirectoryOverview } from "@/lib/queries/student";
import { getSiteUrl } from "@/lib/seo";

export const revalidate = 300;

const SECTION_PATHS = [
  "",
  "/notes",
  "/homework",
  "/assignments",
  "/syllabus",
  "/questions",
  "/exams",
  "/opportunities",
  "/announcements",
];

async function getActiveSitemapTargets(): Promise<{
  branches: string[];
  semesters: number[];
  supportEnabled: boolean;
}> {
  const directoryPromise = getDirectoryOverview();
  const supportPromise = getSupportEnabled().catch(() => false);
  const [{ session, branches: branchRows, semesters: semRows, isPreviewMode }, supportEnabled] =
    await Promise.all([directoryPromise, supportPromise]);

  if (isPreviewMode || !session?.is_current) {
    return {
      branches: [],
      semesters: [],
      supportEnabled,
    };
  }

  const branches = branchRows.map((b) => String(b.code).toLowerCase());
  const activeSems = semRows
    .filter((s) => s.is_active)
    .map((s) => Number(s.number))
    .filter((n) => Number.isFinite(n));

  return {
    branches,
    semesters: activeSems,
    supportEnabled,
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const { branches, semesters, supportEnabled } = await getActiveSitemapTargets();

  const staticRoutes = ["", "/about", "/contact", ...(supportEnabled ? ["/support"] : [])];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${siteUrl}${route || "/"}`,
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.7,
  }));

  for (const branch of branches) {
    for (const sem of semesters) {
      for (const section of SECTION_PATHS) {
        entries.push({
          url: `${siteUrl}/${branch}/sem-${sem}${section}`,
          changeFrequency: "daily",
          priority: section === "" ? 0.9 : 0.6,
        });
      }
    }
  }

  return entries;
}
