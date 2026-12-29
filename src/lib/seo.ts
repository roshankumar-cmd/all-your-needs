import type { Metadata } from "next";
import { getStudentContext } from "@/lib/queries/student";
import { buildStudentHref } from "@/lib/utils";

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://allyourneeds.site";
  return raw.replace(/\/+$/, "");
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
  const canonicalUrl = `${getSiteUrl()}${path}`;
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
          alt: title,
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
  sectionSlug = "",
}: {
  branch: string;
  sem: string;
  sectionTitle: string;
  sectionDescription: string;
  sectionSlug?: string;
}): Promise<Metadata> {
  const ctx = await getStudentContext(branch, sem);
  if (!ctx) {
    return {
      title: `${sectionTitle} | All Your Needs`,
      description: sectionDescription,
      robots: { index: false, follow: false },
    };
  }

  const scopeLabel = `${ctx.branch.short_label} ${ctx.semester.label}`;
  const title = `${sectionTitle} — ${scopeLabel} | All Your Needs`;
  const description = `${sectionDescription} (${ctx.branch.name}, ${ctx.semester.label}, ${ctx.session.label}).`;
  const basePath = buildStudentHref(ctx.branch.code, ctx.semester.number);
  const canonicalPath = sectionSlug ? `${basePath}/${sectionSlug}` : basePath;
  const shouldNoIndex = ctx.isPreviewMode || !ctx.semester.is_active;

  return buildPublicPageMetadata({
    title,
    description,
    path: canonicalPath,
    noIndex: shouldNoIndex,
  });
}
