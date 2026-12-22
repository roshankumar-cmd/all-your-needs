import {
  PublicSiteFooter,
  PublicSiteHeader,
} from "@/components/student/public-site-shell";

export default function ContactLoading() {
  return (
    <div className="flex min-h-screen flex-col" style={{ backgroundColor: "var(--bg)" }}>
      <PublicSiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12" aria-busy="true" aria-label="Loading contact page">
        <div className="space-y-3">
          <div className="skeleton h-3.5 w-20" />
          <div className="skeleton h-10 w-56" />
          <div className="skeleton h-4 w-full max-w-xl" />
        </div>
        <div className="mt-8 grid gap-6 lg:grid-cols-5">
          <div className="surface-card space-y-4 p-6 lg:col-span-2">
            <div className="skeleton h-6 w-36" />
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-10 w-full" />
          </div>
          <div className="surface-card space-y-4 p-6 lg:col-span-3">
            <div className="skeleton h-6 w-40" />
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-28 w-full" />
          </div>
        </div>
      </main>
      <PublicSiteFooter />
    </div>
  );
}
