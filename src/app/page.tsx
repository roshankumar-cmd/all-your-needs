import { BranchPicker } from "@/components/student/branch-picker";
import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";
import { ArchivalFolio3D } from "@/components/ui/archival-folio-3d";
import { ArchitecturalBackground } from "@/components/ui/architectural-background";
import { getDirectoryOverview } from "@/lib/queries/student";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { branches, semesters, session, isPreviewMode } = await getDirectoryOverview();

  return (
    <div
      className="relative flex min-h-screen flex-col overflow-x-clip"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <ArchitecturalBackground />

      <div className="relative z-10 flex min-h-screen flex-col">
        <PublicSiteHeader />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-14">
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

          {/* Editorial Monograph Hero + Interactive 3D Stacked Folio */}
          <section className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <div className="hero-rise inline-flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="h-4 w-0.5 rounded-full"
                  style={{ backgroundColor: "var(--accent)" }}
                />
                <p
                  className="font-mono text-xs font-medium tracking-wider uppercase"
                  style={{ color: "var(--accent)" }}
                >
                  B.Tech Academic Hub · CSE · IT · ECE · MECH
                </p>
              </div>

              <h1 className="hero-rise hero-rise-delay-1 mt-4 text-3xl leading-[1.12] font-semibold tracking-tight sm:text-5xl">
                Everything for today&apos;s classes, in one calm place.
              </h1>

              <p
                className="hero-rise hero-rise-delay-2 mt-4 max-w-xl text-base leading-relaxed sm:text-[17px]"
                style={{ color: "var(--fg-muted)" }}
              >
                Daily class overviews, notes &amp; PDFs, homework, assignments, syllabus progress,
                professor-marked questions, exams, opportunities, and announcements.
              </p>

              {/* Quiet typographic ledger strip */}
              <div
                className="hero-rise hero-rise-delay-2 mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-4 font-mono text-[11px]"
                style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
              >
                <span>
                  <strong style={{ color: "var(--fg)" }}>4</strong> Branches
                </span>
                <span>
                  <strong style={{ color: "var(--fg)" }}>Sem 1–8</strong> Ready
                </span>
                <span>
                  Session <strong style={{ color: "var(--fg)" }}>{session.label}</strong>
                </span>
              </div>
            </div>

            <div className="hero-rise hero-rise-delay-2 lg:col-span-5">
              <ArchivalFolio3D />
            </div>
          </section>

          <div className="hero-rise hero-rise-delay-3 mt-10 sm:mt-12">
            <BranchPicker
              branches={branches}
              semesters={semesters}
              sessionLabel={session.label}
            />
          </div>
        </main>

        <PublicSiteFooter />
      </div>
    </div>
  );
}
