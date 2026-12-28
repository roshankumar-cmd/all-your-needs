"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, Home, RefreshCw } from "lucide-react";

export default function StudentSectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[StudentSectionError]", error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4 py-12">
      <div className="surface-card page-enter max-w-md p-8 text-center">
        <span
          className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl"
          style={{
            backgroundColor: "var(--status-danger-bg)",
            color: "var(--status-danger)",
          }}
        >
          <AlertCircle className="h-5 w-5" />
        </span>
        <h1 className="mt-4 text-2xl font-semibold">Section failed to load</h1>
        <p className="mt-2 text-sm" style={{ color: "var(--fg-muted)" }}>
          A temporary network or server issue interrupted this section. Try again or return home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button type="button" onClick={reset} className="btn-primary text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
          <Link href="/" className="btn-secondary text-xs">
            <Home className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
