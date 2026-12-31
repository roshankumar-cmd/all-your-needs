import type { Metadata } from "next";
import { BranchPicker } from "@/components/student/branch-picker";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import type { NotificationItem } from "@/components/ui/notification-bell";
import { getDirectoryOverview } from "@/lib/queries/student";
import {
  getPublicHomepageUpdates,
  getPublicNotifications,
  getSupportEnabled,
} from "@/lib/queries/site";
import { buildPublicPageMetadata } from "@/lib/seo";
import { buildStudentHref } from "@/lib/utils";
import type { Branch } from "@/types/database";

export const revalidate = 300;

export const metadata: Metadata = buildPublicPageMetadata({
  title: "All Your Needs — Academic Hub",
  description:
    "Daily class overviews, notes, homework, assignments, syllabus progress, professor-marked questions, exam schedules, opportunities, and announcements for CSE, IT, ECE, and MECH.",
  path: "",
});

export default async function HomePage() {
  const [
    { branches, semesters, session, isPreviewMode },
    supportEnabled,
    homepageUpdates,
    rawNotifications,
  ] = await Promise.all([
    getDirectoryOverview(),
    getSupportEnabled(),
    getPublicHomepageUpdates(3),
    getPublicNotifications(30),
  ]);

  const branchById = new Map(branches.map((b) => [b.id, b]));
  const semById = new Map(semesters.map((s) => [s.id, s]));

  const customNotifications: NotificationItem[] = rawNotifications.map((n) => {
    const matchedBranches = (n.branch_ids ?? [])
      .map((id) => branchById.get(id))
      .filter((b): b is Branch => Boolean(b));
    const isAllBranches =
      matchedBranches.length === 0 || matchedBranches.length >= branches.length;
    const branchCodes = isAllBranches
      ? null
      : matchedBranches.map((b) => b.code.toLowerCase());
    const matchedSem = n.semester_id ? semById.get(n.semester_id) : undefined;
    const semesterNumber = matchedSem ? matchedSem.number : null;

    let audienceLabel = "All Students";
    if (!isAllBranches && semesterNumber !== null) {
      audienceLabel = `${matchedBranches.map((b) => b.short_label).join(", ")} · Sem ${semesterNumber}`;
    } else if (!isAllBranches) {
      audienceLabel = matchedBranches.map((b) => b.short_label).join(", ");
    } else if (semesterNumber !== null) {
      audienceLabel = `All Branches · Sem ${semesterNumber}`;
    }

    return {
      id: n.id,
      badge: n.badge,
      title: n.title,
      message: n.message,
      href: n.link_url,
      branchCodes,
      semesterNumber,
      audienceLabel,
      isPinned: n.is_pinned,
      createdAt: n.created_at,
    };
  });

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
        notifications={customNotifications}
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
