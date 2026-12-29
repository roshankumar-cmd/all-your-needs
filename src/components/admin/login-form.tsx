"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({ isConfigured }: { isConfigured: boolean }) {
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") || "";
  const isSafeAdminPath =
    (rawNext === "/admin" || rawNext.startsWith("/admin/")) &&
    !rawNext.startsWith("//") &&
    !rawNext.includes("\\") &&
    !rawNext.startsWith("/admin/login");
  const nextPath = isSafeAdminPath ? rawNext : "/admin";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfigured) {
      setError("Supabase credentials are missing in .env.local.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInErr) {
        setError(signInErr.message);
        setLoading(false);
        return;
      }

      // Hard navigation bypasses Next.js's client Router Cache (which can cache
      // a pre-login /admin -> /admin/login redirect) in a single server request.
      window.location.assign(nextPath);
    } catch (err: any) {
      setError(err?.message ?? "Could not sign in.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!isConfigured && (
        <div
          className="rounded-lg border px-3.5 py-2.5 text-xs"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "color-mix(in srgb, var(--status-warn) 25%, transparent)",
            color: "var(--status-warn)",
          }}
        >
          Supabase is not connected yet. Copy{" "}
          <code className="font-mono font-semibold">.env.local.example</code> to{" "}
          <code className="font-mono font-semibold">.env.local</code>, add your project keys, and restart the dev server.
        </div>
      )}

      <div>
        <label htmlFor="admin-email" className="mb-1.5 block text-xs font-medium">
          Admin Email <span aria-hidden="true">*</span>
        </label>
        <input
          id="admin-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="admin@college.edu"
          className="field-input"
        />
      </div>

      <div>
        <label htmlFor="admin-password" className="mb-1.5 block text-xs font-medium">
          Password <span aria-hidden="true">*</span>
        </label>
        <div className="relative">
          <input
            id="admin-password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            enterKeyHint="done"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="field-input pr-10"
          />
          <button
            type="button"
            aria-pressed={showPassword}
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((v) => !v)}
            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1"
            style={{ color: "var(--fg-muted)" }}
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            backgroundColor: "var(--status-danger-bg)",
            borderColor: "color-mix(in srgb, var(--status-danger) 25%, transparent)",
            color: "var(--status-danger)",
          }}
        >
          {error}
        </p>
      )}

      <button type="submit" disabled={loading || !isConfigured} className="btn-primary w-full py-2.5">
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Signing in...
          </>
        ) : (
          <>
            <Lock className="h-4 w-4" />
            Sign in to Admin Panel
          </>
        )}
      </button>
    </form>
  );
}

