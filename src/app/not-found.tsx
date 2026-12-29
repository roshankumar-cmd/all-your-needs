import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-16">
      <div className="surface-card page-enter max-w-md p-8 text-center">
        <span
          className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl"
          style={{
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent)",
          }}
        >
          <Compass className="h-5 w-5" />
        </span>
        <p
          className="mt-4 font-mono text-xs font-semibold tracking-wider uppercase"
          style={{ color: "var(--accent)" }}
        >
          404 · Not Found
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--fg-muted)" }}>
          The page you tried to open doesn&apos;t exist or may have moved.
        </p>
        <div className="mt-6 flex justify-center">
          <Link href="/" className="btn-primary text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
