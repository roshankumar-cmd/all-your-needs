import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";

export default function SupportLoading() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicSiteHeader />
      <main
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12"
        aria-busy="true"
        aria-label="Loading support page"
      >
        <div className="mx-auto max-w-lg space-y-3 text-center">
          <div className="skeleton mx-auto h-3.5 w-20" />
          <div className="skeleton mx-auto h-10 w-64" />
          <div className="skeleton mx-auto h-4 w-72" />
        </div>

        <div className="surface-card mx-auto mt-8 max-w-lg p-6 sm:p-8">
          <div className="flex flex-col items-center">
            <div className="skeleton h-56 w-56 rounded-xl sm:h-64 sm:w-64" />
            <div className="skeleton mt-3 h-3.5 w-52" />
          </div>
          <div
            className="mt-6 space-y-3 border-t pt-6"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="skeleton h-14 w-full rounded-lg" />
            <div className="skeleton h-14 w-full rounded-lg" />
          </div>
        </div>
      </main>
      <PublicSiteFooter />
    </div>
  );
}
