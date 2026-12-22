import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://allyourneeds.site";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const staticRoutes = ["", "/about", "/contact"];
  const branches = ["cse", "it", "ece", "mech"];
  const sectionPaths = [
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

  const entries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${SITE_URL}${route}`,
    lastModified: now,
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.7,
  }));

  for (const branch of branches) {
    for (const section of sectionPaths) {
      entries.push({
        url: `${SITE_URL}/${branch}/sem-1${section}`,
        lastModified: now,
        changeFrequency: "daily",
        priority: section === "" ? 0.9 : 0.6,
      });
    }
  }

  return entries;
}
