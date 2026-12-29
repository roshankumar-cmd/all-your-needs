import type { Metadata } from "next";
import { getStudentContext } from "@/lib/queries/student";
import { buildStudentHref } from "@/lib/utils";

const DEFAULT_SITE_URL = "https://allyourneeds.site";

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim() || DEFAULT_SITE_URL;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function buildPublicPageMetadata({
  title,
  description,
  path,
  noIndex = false,
}: {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}): Metadata {
  const siteUrl = getSiteUrl();
  const normalizedPath = path === "" || path.startsWith("/") ? path : `/${path}`;
  const canonicalUrl = `${siteUrl}${normalizedPath || "/"}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      siteName: "All Your Needs",
      type: "website",
      images: [
        {
          url: "/og-image.png",
          width: 1200,
          height: 630,
          alt: "All Your Needs — Academic Hub",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og-image.png"],
    },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}

export async function buildStudentSectionMetadata({
  branch,
  sem,
  sectionTitle,
  sectionDescription,
  sectionPath = "",
}: {
  branch: string;
  sem: string;
  sectionTitle: string;
  sectionDescription: string;
  sectionPath?: string;
}): Promise<Metadata> {
  const ctx = await getStudentContext(branch, sem);
  if (!ctx || ctx.isPreviewMode || !ctx.semester.is_active) {
    return {
      title: `${sectionTitle} — All Your Needs`,
      robots: { index: false, follow: false },
    };
  }

  const basePath = buildStudentHref(ctx.branch.code, ctx.semester.number);
  const fullPath = sectionPath ? `${basePath}/${sectionPath.replace(/^\/+/, "")}` : basePath;
  const label = `${ctx.branch.short_label} Sem ${ctx.semester.number}`;
  const title = `${sectionTitle} — ${label} | All Your Needs`;
  const description = `${sectionDescription} (${ctx.branch.name}, ${ctx.semester.label}, Session ${ctx.session.label}).`;

  return buildPublicPageMetadata({
    title,
    description,
    path: fullPath,
  });
}
