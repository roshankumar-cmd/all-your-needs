"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileText,
  Heart,
  HelpCircle,
  Info,
  LayoutDashboard,
  Lock,
  Mail,
  Megaphone,
  Menu,
  NotebookPen,
  Search,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { STUDENT_NAV_ITEMS } from "@/lib/constants";
import { buildStudentHref, cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/components/ui/brand-logo";
import { NavDrawer } from "@/components/ui/nav-drawer";
import { startNavigationProgress } from "@/components/ui/navigation-progress";
import { GlobalSearchModal } from "@/components/student/global-search";
import type { StudentContextData } from "@/types/database";

type StudentNavKey = (typeof STUDENT_NAV_ITEMS)[number]["key"];

const NAV_ICONS: Record<StudentNavKey, LucideIcon> = {
  overview: LayoutDashboard,
  notes: FileText,
  homework: NotebookPen,
  assignments: ClipboardList,
  syllabus: BookOpen,
  questions: HelpCircle,
  exams: CalendarDays,
  opportunities: Trophy,
  announcements: Megaphone,
};

export interface SearchIndexItem {
  id: string;
  category:
    | "Note"
    | "Homework"
    | "Assignment"
    | "Opportunity"
    | "Announcement"
    | "Syllabus"
    | "Question"
    | "Exam";
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
}

export function StudentShell({
  ctx,
  freshByTab = {},
  supportEnabled = true,
  children,
}: {
  ctx: StudentContextData;
  freshByTab?: Record<string, string>;
  supportEnabled?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [seenMap, setSeenMap] = useState<Record<string, string>>({});

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const seenStorageKey = `ayn:tab-seen:${ctx.branch.code}:sem-${ctx.semester.number}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(seenStorageKey);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const clean: Record<string, string> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === "string") clean[k] = v;
          }
          setSeenMap(clean);
          return;
        }
      }
      setSeenMap({});
    } catch {
      setSeenMap({});
    }
  }, [seenStorageKey]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        "ayn:last-selection",
        JSON.stringify({ branch: ctx.branch.code, sem: ctx.semester.number })
      );
    } catch {
      // Ignore
    }
  }, [ctx.branch.code, ctx.semester.number]);

  const basePath = buildStudentHref(ctx.branch.code, ctx.semester.number);

  const activeItem =
    STUDENT_NAV_ITEMS.find((item) => {
      const href = buildStudentHref(ctx.branch.code, ctx.semester.number, item.href);
      return item.href === "" ? pathname === basePath : pathname.startsWith(href);
    }) ?? STUDENT_NAV_ITEMS[0];

  // Mark the currently visited tab as seen so its "New" dot clears cleanly
  useEffect(() => {
    const latest = freshByTab[activeItem.key];
    if (!latest) return;
    setSeenMap((prev) => {
      if (prev[activeItem.key] === latest) return prev;
      const next = { ...prev, [activeItem.key]: latest };
      try {
        localStorage.setItem(seenStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, [activeItem.key, freshByTab, seenStorageKey]);

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const switchSelection = (nextBranch: string, nextSem: number) => {
    const targetSem = ctx.semesters.find((s) => s.number === nextSem);
    if (!targetSem || !targetSem.is_active) return;
    if (nextBranch === ctx.branch.code && nextSem === ctx.semester.number) return;
    const suffix = pathname.startsWith(basePath)
      ? pathname.slice(basePath.length)
      : "";
    setDrawerOpen(false);
    startNavigationProgress();
    router.push(buildStudentHref(nextBranch, nextSem, suffix));
  };

  const hasFreshUpdate = (key: StudentNavKey, active: boolean) => {
    const freshTs = freshByTab[key];
    return Boolean(
      freshTs && !active && (!seenMap[key] || seenMap[key] < freshTs)
    );
  };

  const anyFreshUpdate = STUDENT_NAV_ITEMS.some((item) => {
    const href = buildStudentHref(ctx.branch.code, ctx.semester.number, item.href);
    const active = item.href === "" ? pathname === basePath : pathname.startsWith(href);
    return hasFreshUpdate(item.key, active);
  });

  const renderNavLinks = (onNavigate?: () => void, roomy = false) => (
    <div className="space-y-0.5">
      {STUDENT_NAV_ITEMS.map((item) => {
        const Icon = NAV_ICONS[item.key];
        const href = buildStudentHref(ctx.branch.code, ctx.semester.number, item.href);
        const active =
          item.href === "" ? pathname === basePath : pathname.startsWith(href);
        const showNewDot = hasFreshUpdate(item.key, active);

        return (
          <Link
            key={item.key}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex items-center justify-between gap-2.5 rounded-lg px-3 font-medium transition-colors hover:bg-[var(--surface-muted)]",
              roomy ? "py-2.5 text-sm" : "py-2 text-sm"
            )}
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
            <span className="flex items-center gap-2.5">
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </span>
            {showNewDot && (
              <span className="flex items-center gap-1.5">
                <span className="sr-only">New update</span>
                <span
                  aria-hidden="true"
                  title="Updated in the last 24 hours"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--status-warn)" }}
                />
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );

  const brandMark = <BrandLogo size={28} />;

  return (
    <div className="min-h-screen">
      {ctx.isPreviewMode && (
        <div
          className="border-b px-4 py-2 text-center text-xs"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "color-mix(in srgb, var(--status-warn) 25%, transparent)",
            color: "var(--status-warn)",
          }}
        >
          Preview Mode — showing sample Semester 1 data. Connect Supabase in{" "}
          <code className="font-mono font-semibold">.env.local</code> to load live updates and enable Admin login.
        </div>
      )}

      <div className="min-h-screen lg:flex">
        {/* Desktop persistent left sidebar */}
        <aside
          className="hidden backdrop-blur-md lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-r"
          style={{
            backgroundColor: "color-mix(in srgb, var(--surface) 88%, transparent)",
            borderColor: "var(--border)",
          }}
        >
          <div
            className="flex h-14 items-center border-b px-4"
            style={{ borderColor: "var(--border)" }}
          >
            <Link
              href="/"
              className="flex items-center gap-2 font-semibold tracking-tight whitespace-nowrap"
            >
              {brandMark}
              <span className="text-sm">All Your Needs</span>
            </Link>
          </div>

          <nav
            aria-label="Academic sections"
            className="flex-1 overflow-y-auto px-3 py-4"
          >
            <p
              className="mb-2 px-3 font-mono text-[10px] font-medium tracking-wider uppercase"
              style={{ color: "var(--fg-muted)" }}
            >
              Sections
            </p>
            {renderNavLinks()}

            <div
              className="mt-5 border-t pt-4"
              style={{ borderColor: "var(--border)" }}
            >
              <p
                className="mb-1.5 px-3 font-mono text-[10px] font-medium tracking-wider uppercase"
                style={{ color: "var(--fg-muted)" }}
              >
                Info
              </p>
              <div className="space-y-0.5">
                <Link
                  href="/about"
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-[var(--surface-muted)]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <Info className="h-4 w-4 shrink-0" />
                  <span>About</span>
                </Link>
                <Link
                  href="/contact"
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-[var(--surface-muted)]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <Mail className="h-4 w-4 shrink-0" />
                  <span>Contact</span>
                </Link>
                {supportEnabled && (
                  <Link
                    href="/support"
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-[var(--surface-muted)]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <Heart className="h-4 w-4 shrink-0" />
                    <span>Support</span>
                  </Link>
                )}
              </div>
            </div>
          </nav>

          <div
            className="border-t p-4 text-xs"
            style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium" style={{ color: "var(--fg)" }}>
                {ctx.branch.short_label} · Sem {ctx.semester.number}
              </span>
              <Badge tone="neutral" className="font-mono">
                {ctx.session.label}
              </Badge>
            </div>
            <Link
              href="/"
              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium underline-offset-4 hover:underline"
              style={{ color: "var(--accent)" }}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Switch batch
            </Link>
          </div>
        </aside>

        {/* Main column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header
            className="sticky top-0 z-30 border-b backdrop-blur-md"
            style={{
              backgroundColor: "color-mix(in srgb, var(--surface) 88%, transparent)",
              borderColor: "var(--border)",
            }}
          >
            <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
              <div className="flex min-w-0 items-center gap-2.5">
                {/* Three-lines menu trigger for mobile & tablet */}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label={
                    anyFreshUpdate
                      ? "Open navigation menu — new updates available"
                      : "Open navigation menu"
                  }
                  aria-expanded={drawerOpen}
                  aria-haspopup="dialog"
                  className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)] lg:hidden"
                  style={{ borderColor: "var(--border)", color: "var(--fg)" }}
                >
                  <Menu className="h-4.5 w-4.5" />
                  {anyFreshUpdate && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full"
                      style={{ backgroundColor: "var(--status-warn)" }}
                    />
                  )}
                </button>

                {/* Active section title on small screens */}
                <div className="flex min-w-0 items-center gap-2 sm:hidden">
                  <span className="truncate text-sm font-semibold tracking-tight">
                    {activeItem.label}
                  </span>
                </div>

                {/* Branch + Semester compact switcher (sm+ in header; also inside mobile drawer) */}
                <div className="hidden items-center gap-1.5 sm:flex">
                  <label htmlFor="branch-switcher" className="visually-hidden">
                    Select branch
                  </label>
                  <select
                    id="branch-switcher"
                    value={ctx.branch.code}
                    onChange={(e) => switchSelection(e.target.value, ctx.semester.number)}
                    className="rounded-md border px-2 py-1 font-mono text-xs font-medium"
                    style={{
                      backgroundColor: "var(--surface-muted)",
                      borderColor: "var(--border)",
                      color: "var(--fg)",
                    }}
                  >
                    {ctx.branches.map((b) => (
                      <option key={b.id} value={b.code}>
                        {b.short_label}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="sem-switcher" className="visually-hidden">
                    Select semester
                  </label>
                  <select
                    id="sem-switcher"
                    value={ctx.semester.number}
                    onChange={(e) => switchSelection(ctx.branch.code, Number(e.target.value))}
                    className="rounded-md border px-2 py-1 font-mono text-xs font-medium"
                    style={{
                      backgroundColor: "var(--surface-muted)",
                      borderColor: "var(--border)",
                      color: "var(--fg)",
                    }}
                  >
                    {ctx.semesters.map((s) => (
                      <option key={s.id} value={s.number} disabled={!s.is_active}>
                        {s.is_active ? `Sem ${s.number}` : `Sem ${s.number} (Soon)`}
                      </option>
                    ))}
                  </select>

                  <Badge tone="neutral" className="hidden font-mono md:inline-flex">
                    {ctx.session.label}
                  </Badge>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="Search portal"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)]"
                  style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
                >
                  <Search className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Search</span>
                  <kbd
                    className="hidden rounded border px-1 py-0.5 font-mono text-[10px] md:inline"
                    style={{ borderColor: "var(--border)" }}
                  >
                    ⌘K
                  </kbd>
                </button>

                <ThemeToggle />
              </div>
            </div>
          </header>

          <main className="mx-auto w-full min-w-0 max-w-5xl flex-1 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div key={pathname} className="page-enter min-w-0">
              {children}
            </div>
          </main>

          <footer
            className="mt-auto border-t py-6 text-center text-xs"
            style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
          >
            <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6 lg:px-8">
              <span>
                All Your Needs · {ctx.branch.short_label} · Semester {ctx.semester.number} · Session{" "}
                <span className="font-mono">{ctx.session.label}</span>
              </span>
              <div className="flex items-center gap-4">
                <Link href="/about" className="underline-offset-4 hover:underline">
                  About
                </Link>
                <Link href="/contact" className="underline-offset-4 hover:underline">
                  Contact
                </Link>
                <Link href="/" className="underline-offset-4 hover:underline">
                  Switch branch or semester
                </Link>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Swipeable three-lines drawer (mobile & tablet) */}
      <NavDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        title="All Your Needs"
        headerIcon={brandMark}
        footer={
          <div className="flex items-center justify-between gap-2 text-xs">
            <Link
              href="/"
              onClick={closeDrawer}
              className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
              style={{ color: "var(--accent)" }}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Switch batch
            </Link>
            <Link
              href="/admin"
              onClick={closeDrawer}
              className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
              style={{ color: "var(--fg-muted)" }}
            >
              <Lock className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              Admin Login
            </Link>
          </div>
        }
      >
        <div
          className="mb-3 rounded-lg border p-2.5"
          style={{
            backgroundColor: "var(--surface-muted)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-mono text-[10px] font-medium tracking-wider uppercase"
              style={{ color: "var(--fg-muted)" }}
            >
              Your Batch
            </span>
            <Badge tone="neutral" className="font-mono">
              {ctx.session.label}
            </Badge>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <label htmlFor="drawer-branch-switcher" className="visually-hidden">
              Select branch
            </label>
            <select
              id="drawer-branch-switcher"
              value={ctx.branch.code}
              onChange={(e) => switchSelection(e.target.value, ctx.semester.number)}
              className="rounded-md border px-2 py-1.5 font-mono text-xs font-medium"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--fg)",
              }}
            >
              {ctx.branches.map((b) => (
                <option key={b.id} value={b.code}>
                  {b.short_label}
                </option>
              ))}
            </select>

            <label htmlFor="drawer-sem-switcher" className="visually-hidden">
              Select semester
            </label>
            <select
              id="drawer-sem-switcher"
              value={ctx.semester.number}
              onChange={(e) => switchSelection(ctx.branch.code, Number(e.target.value))}
              className="rounded-md border px-2 py-1.5 font-mono text-xs font-medium"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--fg)",
              }}
            >
              {ctx.semesters.map((s) => (
                <option key={s.id} value={s.number} disabled={!s.is_active}>
                  {s.is_active ? `Sem ${s.number}` : `Sem ${s.number} (Soon)`}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p
          className="mb-1.5 px-3 font-mono text-[10px] font-medium tracking-wider uppercase"
          style={{ color: "var(--fg-muted)" }}
        >
          Sections
        </p>
        {renderNavLinks(closeDrawer, true)}

        <div
          className="mt-4 border-t pt-3"
          style={{ borderColor: "var(--border)" }}
        >
          <p
            className="mb-1.5 px-3 font-mono text-[10px] font-medium tracking-wider uppercase"
            style={{ color: "var(--fg-muted)" }}
          >
            Info
          </p>
          <div className="space-y-0.5">
            <Link
              href="/about"
              onClick={closeDrawer}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--surface-muted)]"
              style={{ color: "var(--fg-muted)" }}
            >
              <Info className="h-4 w-4 shrink-0" />
              <span>About</span>
            </Link>
            <Link
              href="/contact"
              onClick={closeDrawer}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--surface-muted)]"
              style={{ color: "var(--fg-muted)" }}
            >
              <Mail className="h-4 w-4 shrink-0" />
              <span>Contact</span>
            </Link>
            {supportEnabled && (
              <Link
                href="/support"
                onClick={closeDrawer}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--surface-muted)]"
                style={{ color: "var(--fg-muted)" }}
              >
                <Heart className="h-4 w-4 shrink-0" />
                <span>Support</span>
              </Link>
            )}
          </div>
        </div>
      </NavDrawer>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        branchCode={ctx.branch.code}
        semNumber={ctx.semester.number}
      />
    </div>
  );
}
