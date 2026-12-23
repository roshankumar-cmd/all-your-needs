"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Home, Info, Lock, Mail, Menu } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { NavDrawer } from "@/components/ui/nav-drawer";

const PUBLIC_LINKS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/about", label: "About", icon: Info },
  { href: "/contact", label: "Contact", icon: Mail },
] as const;

export function PublicSiteHeader() {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const brandMark = (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
      style={{ backgroundColor: "var(--accent)", color: "var(--accent-fg)" }}
    >
      <BookOpen className="h-4 w-4" />
    </span>
  );

  return (
    <>
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md transition-colors"
        style={{
          backgroundColor: "color-mix(in srgb, var(--surface) 84%, transparent)",
          borderColor: "var(--border)",
        }}
      >
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            {brandMark}
            <span className="text-sm font-semibold tracking-tight">
              All Your Needs
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              aria-haspopup="dialog"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
              style={{ borderColor: "var(--border)", color: "var(--fg)" }}
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      </header>

      <NavDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        title="All Your Needs"
        headerIcon={
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-fg)" }}
          >
            <BookOpen className="h-3.5 w-3.5" />
          </span>
        }
        footer={
          <Link
            href="/admin"
            onClick={closeDrawer}
            className="flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)]"
            style={{ borderColor: "var(--border)", color: "var(--fg)" }}
          >
            <Lock className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
            Admin Login
          </Link>
        }
      >
        <p
          className="mb-1.5 px-3 font-mono text-[10px] font-medium tracking-wider uppercase"
          style={{ color: "var(--fg-muted)" }}
        >
          Menu
        </p>
        <div className="space-y-0.5">
          {PUBLIC_LINKS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeDrawer}
                aria-current={active ? "page" : undefined}
                className="relative flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--surface-muted)]"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : undefined,
                  color: active ? "var(--accent)" : "var(--fg-muted)",
                }}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="nav-active-bar absolute top-2 bottom-2 left-0 w-0.5 rounded-full"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </NavDrawer>
    </>
  );
}

export function PublicSiteFooter() {
  return (
    <footer
      className="mt-12 border-t py-6 text-xs"
      style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
    >
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6">
        <span>All Your Needs · B.Tech Academic Hub</span>
        <div className="flex items-center gap-4">
          <Link href="/" className="underline-offset-4 hover:underline">
            Home
          </Link>
          <Link href="/about" className="underline-offset-4 hover:underline">
            About
          </Link>
          <Link href="/contact" className="underline-offset-4 hover:underline">
            Contact
          </Link>
        </div>
      </div>
    </footer>
  );
}
