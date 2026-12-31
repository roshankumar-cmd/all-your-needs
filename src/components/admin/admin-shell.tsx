"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderKanban,
  HardDrive,
  HelpCircle,
  Info,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  NotebookPen,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/components/ui/brand-logo";
import { NavDrawer } from "@/components/ui/nav-drawer";
import { signOutAction } from "@/lib/actions/admin";
import type { AdminProfile, ContentEntityType } from "@/types/database";

export function AdminShell({
  profile,
  allowedEntityTypes,
  pendingCount,
  unreadMessagesCount = 0,
  deletedCount = 0,
  children,
}: {
  profile: AdminProfile;
  allowedEntityTypes: ContentEntityType[];
  pendingCount: number;
  unreadMessagesCount?: number;
  deletedCount?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const isMain = profile.role === "main_admin";
  const allowedSet = new Set<ContentEntityType>(allowedEntityTypes);

  type NavItemDef = {
    label: string;
    href: string;
    icon: typeof LayoutDashboard;
    show: boolean;
    badge?: number;
  };

  const navGroups: { title: string; items: NavItemDef[] }[] = [
    {
      title: "Overview",
      items: [
        { label: "Dashboard", href: "/admin", icon: LayoutDashboard, show: true },
        {
          label: "Pending Approvals",
          href: "/admin/approvals",
          icon: CheckSquare,
          show: isMain,
          badge: pendingCount > 0 ? pendingCount : undefined,
        },
        {
          label: "My Submissions",
          href: "/admin/my-submissions",
          icon: Send,
          show: true,
        },
      ],
    },
    {
      title: "Academic Content",
      items: [
        {
          label: "Daily Overview & HW",
          href: "/admin/content/daily_updates",
          icon: NotebookPen,
          show: allowedSet.has("daily_updates"),
        },
        {
          label: "Class Notes",
          href: "/admin/content/class_notes",
          icon: FileText,
          show: allowedSet.has("class_notes"),
        },
        {
          label: "Assignments",
          href: "/admin/content/assignments",
          icon: ClipboardList,
          show: allowedSet.has("assignments"),
        },
        {
          label: "Syllabus",
          href: "/admin/content/syllabus_topics",
          icon: BookOpen,
          show: allowedSet.has("syllabus_topics"),
        },
        {
          label: "Important Qs / PYQs",
          href: "/admin/content/important_questions",
          icon: HelpCircle,
          show: allowedSet.has("important_questions"),
        },
        {
          label: "Examinations",
          href: "/admin/content/exams",
          icon: CalendarDays,
          show: allowedSet.has("exams"),
        },
        {
          label: "Opportunities",
          href: "/admin/content/opportunities",
          icon: Trophy,
          show: allowedSet.has("opportunities"),
        },
        {
          label: "Announcements",
          href: "/admin/content/announcements",
          icon: Megaphone,
          show: allowedSet.has("announcements"),
        },
      ],
    },
    {
      title: "System & Recovery",
      items: [
        {
          label: "Branches & Subjects",
          href: "/admin/structure",
          icon: FolderKanban,
          show: isMain,
        },
        {
          label: "Team & Permissions",
          href: "/admin/team",
          icon: Users,
          show: isMain,
        },
        {
          label: "Notifications",
          href: "/admin/notifications",
          icon: Bell,
          show: isMain,
        },
        {
          label: "What's New",
          href: "/admin/whats-new",
          icon: Sparkles,
          show: isMain,
        },
        {
          label: "Site & Support",
          href: "/admin/site",
          icon: Info,
          show: isMain,
          badge: unreadMessagesCount > 0 ? unreadMessagesCount : undefined,
        },
        {
          label: "Recently Deleted",
          href: "/admin/trash",
          icon: Trash2,
          show: isMain,
          badge: deletedCount > 0 ? deletedCount : undefined,
        },
        {
          label: "Storage Hygiene",
          href: "/admin/storage",
          icon: HardDrive,
          show: isMain,
        },
      ],
    },
  ]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.show),
    }))
    .filter((group) => group.items.length > 0);

  const navItems = navGroups.flatMap((g) => g.items);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const activeItem =
    navItems.find((item) =>
      item.href === "/admin"
        ? pathname === "/admin"
        : pathname.startsWith(item.href)
    ) ?? navItems[0];

  const handleLogout = async () => {
    setDrawerOpen(false);
    await signOutAction();
    router.push("/admin/login");
    router.refresh();
  };

  const brandMark = <BrandLogo size={28} />;

  const renderNavLinks = (onNavigate?: () => void, roomy = false) => (
    <div className="space-y-4">
      {navGroups.map((group, groupIdx) => (
        <div
          key={group.title}
          className={groupIdx > 0 ? "border-t pt-3.5" : undefined}
          style={groupIdx > 0 ? { borderColor: "var(--border)" } : undefined}
        >
          <p
            className="mb-1.5 px-3 font-mono text-[10px] font-medium tracking-wider uppercase"
            style={{ color: "var(--fg-muted)" }}
          >
            {group.title}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/admin"
                  ? pathname === "/admin"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 font-medium transition-colors hover:bg-[var(--surface-muted)] ${
                    roomy ? "py-2.5 text-sm" : "py-2 text-sm"
                  }`}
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
                  {item.badge !== undefined && (
                    <Badge tone="warn" className="font-mono">
                      {item.badge}
                    </Badge>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  const profileFooter = (showStudentLink = false) => (
    <>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{profile.full_name}</p>
        <p className="truncate text-[11px]" style={{ color: "var(--fg-muted)" }}>
          {profile.email}
        </p>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <Badge tone={isMain ? "accent" : "neutral"}>
          {isMain ? "Main Admin" : "Sub-Admin"}
        </Badge>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-[var(--surface-muted)]"
          style={{ color: "var(--fg-muted)" }}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
      {showStudentLink && (
        <Link
          href="/"
          onClick={closeDrawer}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium underline-offset-4 hover:underline"
          style={{ color: "var(--accent)" }}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Student portal
        </Link>
      )}
    </>
  );

  return (
    <div className="min-h-screen lg:flex">
      {/* Desktop persistent left sidebar */}
      <aside
        className="hidden backdrop-blur-md lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-r"
        style={{
          backgroundColor: "color-mix(in srgb, var(--surface) 88%, transparent)",
          borderColor: "var(--border)",
        }}
      >
        <div
          className="flex h-14 items-center justify-between border-b px-4"
          style={{ borderColor: "var(--border)" }}
        >
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            {brandMark}
            <span>Admin Panel</span>
          </Link>
          <ThemeToggle />
        </div>

        <nav
          aria-label="Admin navigation"
          className="flex-1 overflow-y-auto px-3 py-4"
        >
          {renderNavLinks()}
        </nav>

        <div className="border-t p-4" style={{ borderColor: "var(--border)" }}>
          {profileFooter(true)}
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile & tablet sticky top header with three-lines drawer trigger */}
        <header
          className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4 backdrop-blur-md lg:hidden"
          style={{
            backgroundColor: "color-mix(in srgb, var(--surface) 88%, transparent)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin menu"
              aria-expanded={drawerOpen}
              aria-haspopup="dialog"
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
              style={{ borderColor: "var(--border)", color: "var(--fg)" }}
            >
              <Menu className="h-4.5 w-4.5" />
              {isMain && (pendingCount > 0 || unreadMessagesCount > 0) && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--status-warn)" }}
                />
              )}
            </button>
            <span className="truncate text-sm font-semibold tracking-tight">
              {activeItem?.label ?? "Admin Panel"}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge tone={isMain ? "accent" : "neutral"}>
              {isMain ? "Main" : "Sub"}
            </Badge>
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
              style={{ borderColor: "var(--border)", color: "var(--fg-muted)" }}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto max-w-5xl">
            {children}
          </div>
        </main>
      </div>

      {/* Swipeable three-lines drawer (mobile & tablet) */}
      <NavDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        title="Admin Panel"
        headerIcon={brandMark}
        footer={profileFooter(true)}
      >
        {renderNavLinks(closeDrawer, true)}
      </NavDrawer>
    </div>
  );
}
