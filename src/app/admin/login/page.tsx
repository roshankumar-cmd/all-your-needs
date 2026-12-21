import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { LoginForm } from "@/components/admin/login-form";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default function AdminLoginPage() {
  const configured = isSupabaseConfigured();

  return (
    <div className="flex min-h-screen flex-col" style={{ backgroundColor: "var(--bg)" }}>
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
          style={{ color: "var(--fg-muted)" }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Student Portal
        </Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="surface-card w-full max-w-md p-6 sm:p-8">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
          >
            <Shield className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">Admin Sign In</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
            Main Admin &amp; Sub-Admins only. Students do not need to sign in.
          </p>

          <div className="mt-6">
            <Suspense fallback={null}>
              <LoginForm isConfigured={configured} />
            </Suspense>
          </div>
        </div>
      </main>
    </div>
  );
}

