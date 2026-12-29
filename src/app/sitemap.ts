import type { MetadataRoute } from "next";
import { getSupportEnabled } from "@/lib/queries/site";
import { getDirectoryOverview } from "@/lib/queries/student";

export const revalidate = 300;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://allyourneeds.site";
const FALLBACK_BRANCHES = ["cse", "it", "ece", "mech"];
const FALLBACK_SEMESTERS = [1];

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
  try {
    const [{ branches: branchRows, semesters: semRows, isPreviewMode }, supportEnabled] =
      await Promise.all([getDirectoryOverview(), getSupportEnabled()]);

    if (isPreviewMode) {
      return {
        branches: FALLBACK_BRANCHES,
        semesters: FALLBACK_SEMESTERS,
        supportEnabled: false,
      };
    }

    const branches =
      branchRows.length > 0
        ? branchRows.map((b) => String(b.code).toLowerCase())
        : FALLBACK_BRANCHES;
    const activeSems = semRows
      .filter((s) => s.is_active)
      .map((s) => Number(s.number))
      .filter((n) => Number.isFinite(n));

    return {
      branches,
      semesters: activeSems.length > 0 ? activeSems : FALLBACK_SEMESTERS,
      supportEnabled,
    };
  } catch {
    return {
      branches: FALLBACK_BRANCHES,
      semesters: FALLBACK_SEMESTERS,
      supportEnabled: false,
    };
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const { branches, semesters, supportEnabled } = await getActiveSitemapTargets();

  const staticRoutes = ["", "/about", "/contact", ...(supportEnabled ? ["/support"] : [])];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${SITE_URL}${route}`,
    lastModified: now,
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.7,
  }));

  for (const branch of branches) {
    for (const sem of semesters) {
      for (const section of SECTION_PATHS) {
        entries.push({
          url: `${SITE_URL}/${branch}/sem-${sem}${section}`,
          lastModified: now,
          changeFrequency: "daily",
          priority: section === "" ? 0.9 : 0.6,
        });
      }
    }
  }

  return entries;
}
