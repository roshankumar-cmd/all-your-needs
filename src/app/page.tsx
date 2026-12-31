import type { Metadata } from "next";
import { BranchPicker } from "@/components/student/branch-picker";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import {
  getDirectoryOverview,
  getHomepageAcademicNotifications,
} from "@/lib/queries/student";
import { getPublicHomepageUpdates, getSupportEnabled } from "@/lib/queries/site";
import { buildPublicPageMetadata } from "@/lib/seo";
import { buildStudentHref } from "@/lib/utils";

export const revalidate = 300;

export const metadata: Metadata = buildPublicPageMetadata({
  title: "All Your Needs — Academic Hub",
  description:
    "Daily class overviews, notes, homework, assignments, syllabus progress, professor-marked questions, exam schedules, opportunities, and announcements for CSE, IT, ECE, and MECH.",
  path: "",
});

export default async function HomePage() {
  const [{ branches, semesters, session, isPreviewMode }, supportEnabled, homepageUpdates] =
    await Promise.all([
      getDirectoryOverview(),
      getSupportEnabled(),
      getPublicHomepageUpdates(3),
    ]);

  const academicNotifications = await getHomepageAcademicNotifications(
    session,
    branches,
    semesters,
    isPreviewMode
  );

  const activeSemesters = semesters.filter((s) => s.is_active);
  const footerQuickLinks = branches.flatMap((branch) =>
    activeSemesters.map((sem) => ({
      label: `${branch.short_label} Sem ${sem.number}`,
      href: buildStudentHref(branch.code, sem.number),
    }))
  );

  return (
    <div className="flex min-h-screen flex-col">
      <PublicSiteHeader
        supportEnabled={supportEnabled}
        notifications={academicNotifications}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-4 sm:px-6 sm:py-16">
        {isPreviewMode && (
          <div
            className="mb-4 rounded-xl border px-4 py-3 text-xs sm:mb-6"
            style={{
              backgroundColor: "var(--status-warn-bg)",
              borderColor: "color-mix(in srgb, var(--status-warn) 25%, transparent)",
              color: "var(--status-warn)",
            }}
          >
            <strong>Preview Mode:</strong> Showing sample Semester 1 content. Add your Supabase keys in{" "}
            <code className="font-mono font-semibold">.env.local</code> to switch to live data and activate Admin login.
          </div>
        )}

        <div className="max-w-2xl">
          <p
            className="font-mono text-[11px] font-medium tracking-wider uppercase sm:text-xs"
            style={{ color: "var(--accent)" }}
          >
            UCET Hazaribagh · B.Tech Academic Hub
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:mt-3 sm:text-4xl">
            Your UCET semester, all in one place.
          </h1>
          <p
            className="mt-1.5 text-xs leading-snug sm:mt-3 sm:text-base sm:leading-relaxed"
            style={{ color: "var(--fg-muted)" }}
          >
            Daily class overviews, notes &amp; PDFs, homework, assignments, syllabus progress,
            professor-marked questions, exams, opportunities, and announcements.
          </p>
        </div>

        <div className="mt-4 sm:mt-8">
          <BranchPicker
            branches={branches}
            semesters={semesters}
            sessionLabel={session.label}
            updates={homepageUpdates}
          />
        </div>
      </main>

      <PublicSiteFooter quickLinks={footerQuickLinks} />
    </div>
  );
}
