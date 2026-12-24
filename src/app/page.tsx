import { BranchPicker } from "@/components/student/branch-picker";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import { getDirectoryOverview } from "@/lib/queries/student";
import { getSupportEnabled } from "@/lib/queries/site";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ branches, semesters, session, isPreviewMode }, supportEnabled] =
    await Promise.all([getDirectoryOverview(), getSupportEnabled()]);

  return (
    <div className="flex min-h-screen flex-col">
      <PublicSiteHeader supportEnabled={supportEnabled} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        {isPreviewMode && (
          <div
            className="mb-6 rounded-xl border px-4 py-3 text-xs"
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
            className="stagger-1 font-mono text-xs font-medium tracking-wider uppercase"
            style={{ color: "var(--accent)" }}
          >
            B.Tech Academic Hub · CSE · IT · ECE · MECH
          </p>
          <h1 className="stagger-2 mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Everything for today&apos;s classes, in one calm place.
          </h1>
          <p
            className="stagger-3 mt-3 text-base leading-relaxed"
            style={{ color: "var(--fg-muted)" }}
          >
            Daily class overviews, notes &amp; PDFs, homework, assignments, syllabus progress,
            professor-marked questions, exams, opportunities, and announcements.
          </p>
        </div>

        <div className="stagger-4 mt-8">
          <BranchPicker
            branches={branches}
            semesters={semesters}
            sessionLabel={session.label}
          />
        </div>
      </main>

      <PublicSiteFooter />
    </div>
  );
}
