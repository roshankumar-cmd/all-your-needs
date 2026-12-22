import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";

export default function AboutLoading() {
  return (
    <div className="flex min-h-screen flex-col" style={{ backgroundColor: "var(--bg)" }}>
      <PublicSiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12" aria-busy="true" aria-label="Loading about page">
        <div className="space-y-3">
          <div className="skeleton h-3.5 w-20" />
          <div className="skeleton h-10 w-2/3" />
          <div className="skeleton h-4 w-full max-w-xl" />
          <div className="skeleton h-4 w-5/6 max-w-lg" />
        </div>
        <div className="surface-card mt-10 flex flex-col gap-6 p-6 sm:flex-row sm:p-8">
          <div className="skeleton h-36 w-36 shrink-0 rounded-xl sm:h-44 sm:w-44" />
          <div className="flex-1 space-y-3">
            <div className="skeleton h-7 w-48" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-4/5" />
          </div>
        </div>
      </main>
      <PublicSiteFooter />
    </div>
  );
}
