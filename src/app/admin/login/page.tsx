import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LoginForm } from "@/components/admin/login-form";
import { BrandLogo } from "@/components/ui/brand-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Sign In",
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const configured = isSupabaseConfigured();
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;

  return (
    <div className="flex min-h-screen flex-col">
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
          <BrandLogo size={44} />
          <h1 className="mt-4 text-xl font-semibold tracking-tight">Admin Sign In</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
            Main Admin &amp; Sub-Admins only. Students do not need to sign in.
          </p>

          <div className="mt-6">
            <LoginForm isConfigured={configured} nextParam={rawNext} />
          </div>

          <p
            className="mt-5 border-t pt-4 text-xs leading-relaxed"
            style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
          >
            Sub-admins: forgot your password? Contact the main admin to reset your account credentials.
          </p>
        </div>
      </main>
    </div>
  );
}

