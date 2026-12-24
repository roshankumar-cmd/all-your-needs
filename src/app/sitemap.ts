import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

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
  if (!isSupabaseConfigured()) {
    return {
      branches: FALLBACK_BRANCHES,
      semesters: FALLBACK_SEMESTERS,
      supportEnabled: false,
    };
  }

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const [{ data: branchRows }, { data: semRows }, { data: siteRow }] =
      await Promise.all([
        supabase
          .from("branches")
          .select("code")
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
        supabase
          .from("semesters")
          .select("number")
          .eq("is_active", true)
          .order("number", { ascending: true }),
        supabase
          .from("site_settings")
          .select("support_enabled")
          .eq("id", "default")
          .maybeSingle(),
      ]);

    const branches =
      branchRows && branchRows.length > 0
        ? branchRows.map((b) => String(b.code).toLowerCase())
        : FALLBACK_BRANCHES;
    const semesters =
      semRows && semRows.length > 0
        ? semRows.map((s) => Number(s.number)).filter((n) => Number.isFinite(n))
        : FALLBACK_SEMESTERS;

    return {
      branches,
      semesters: semesters.length > 0 ? semesters : FALLBACK_SEMESTERS,
      supportEnabled: siteRow?.support_enabled === true,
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
