"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, CheckCheck, X } from "lucide-react";
import { triggerDeepLinkFocus } from "@/components/student/deep-link-focus";

export interface NotificationItem {
  id: string;
  category:
    | "Overview"
    | "Announcement"
    | "Exam"
    | "Assignment"
    | "Note"
    | "Question"
    | "Opportunity";
  title: string;
  subtitle?: string | null;
  href: string;
  createdAt: string;
  isUrgent?: boolean;
}

const DEFAULT_STORAGE_KEY = "ayn:notifications-seen-v1";
const CLOSE_ANIMATION_MS = 190;

function readSeenIds(storageKey: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((id): id is string => typeof id === "string"));
    }
  } catch {
    // Ignore storage errors
  }
  return new Set();
}

function writeSeenIds(storageKey: string, ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    const list = Array.from(ids).slice(-150);
    window.localStorage.setItem(storageKey, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(ts));
}

function getCategoryStyle(
  category: NotificationItem["category"],
  isUrgent?: boolean
): { backgroundColor: string; color: string } {
  if (isUrgent || category === "Exam") {
    return {
      backgroundColor: "var(--status-warn-bg)",
      color: "var(--status-warn)",
    };
  }
  if (category === "Overview") {
    return {
      backgroundColor: "var(--status-success-bg)",
      color: "var(--status-success)",
    };
  }
  return {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent)",
  };
}

interface PanelPos {
  top: number;
  right: number;
  width: number;
  arrowRight: number;
}

export function NotificationBell({
  items = [],
  storageKey = DEFAULT_STORAGE_KEY,
}: {
  items?: NotificationItem[];
  storageKey?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ringKey, setRingKey] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => new Set());
  const [panelPos, setPanelPos] = useState<PanelPos>({
    top: 68,
    right: 12,
    width: 312,
    arrowRight: 18,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    setSeenIds(readSeenIds(storageKey));
    setHydrated(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        setSeenIds(readSeenIds(storageKey));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  const computePanelPos = useCallback((): PanelPos | null => {
    const btn = buttonRef.current;
    if (!btn || typeof window === "undefined") return null;
    const rect = btn.getBoundingClientRect();
    const margin = 12;
    const width = Math.min(312, window.innerWidth - margin * 2);
    const idealRight = Math.round(window.innerWidth - rect.right);
    const maxRight = Math.max(margin, window.innerWidth - width - margin);
    const right = Math.min(Math.max(margin, idealRight), maxRight);
    const btnCenterFromRight = Math.round(
      window.innerWidth - (rect.left + rect.width / 2)
    );
    const arrowRight = Math.min(
      width - 20,
      Math.max(14, btnCenterFromRight - right - 6)
    );
    return {
      top: Math.round(rect.bottom + 10),
      right,
      width,
      arrowRight,
    };
  }, []);

  const clearPendingTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const openPopover = useCallback(() => {
    clearPendingTimers();
    const nextPos = computePanelPos();
    if (nextPos) setPanelPos(nextPos);
    setRingKey((k) => k + 1);
    setMounted(true);
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        setVisible(true);
      });
    });
  }, [clearPendingTimers, computePanelPos]);

  const closePopover = useCallback(() => {
    clearPendingTimers();
    setVisible(false);
    closeTimerRef.current = window.setTimeout(() => {
      setMounted(false);
      closeTimerRef.current = null;
    }, CLOSE_ANIMATION_MS);
  }, [clearPendingTimers]);

  const togglePopover = useCallback(() => {
    if (visible) {
      closePopover();
    } else {
      openPopover();
    }
  }, [visible, closePopover, openPopover]);

  useEffect(() => {
    return () => clearPendingTimers();
  }, [clearPendingTimers]);

  useEffect(() => {
    if (!mounted) return;

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const onResize = () => {
      const nextPos = computePanelPos();
      if (nextPos) setPanelPos(nextPos);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopover();
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mounted, computePanelPos, closePopover]);

  const unreadCount = useMemo(() => {
    if (!hydrated) return 0;
    return items.filter((item) => !seenIds.has(item.id)).length;
  }, [hydrated, items, seenIds]);

  const markOneRead = useCallback(
    (id: string) => {
      setSeenIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        writeSeenIds(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const markAllRead = useCallback(() => {
    setSeenIds((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        next.add(item.id);
      }
      writeSeenIds(storageKey, next);
      return next;
    });
  }, [items, storageKey]);

  const popover =
    mounted && hydrated
      ? createPortal(
          <div
            data-fixed-overlay="true"
            className="fixed inset-0 z-50"
            style={{ pointerEvents: visible ? "auto" : "none" }}
          >
            {/* Dimmed backdrop with smooth fade — clicking outside closes */}
            <div
              aria-hidden="true"
              onClick={closePopover}
              className="absolute inset-0 bg-black/25 backdrop-blur-[1.5px] transition-opacity duration-200 ease-out"
              style={{ opacity: visible ? 1 : 0 }}
            />

            <div
              role="dialog"
              aria-label="Academic notifications"
              className="fixed z-10 flex flex-col rounded-xl border will-change-[transform,opacity]"
              style={{
                top: `${panelPos.top}px`,
                right: `${panelPos.right}px`,
                width: `${panelPos.width}px`,
                maxHeight: `min(21rem, calc(100dvh - ${panelPos.top + 20}px))`,
                backgroundColor: "var(--surface)",
                borderColor: "var(--accent-border)",
                boxShadow:
                  "0 18px 40px -12px rgba(0, 0, 0, 0.32), 0 4px 12px -2px rgba(0, 0, 0, 0.12)",
                transformOrigin: `calc(100% - ${panelPos.arrowRight + 6}px) 0px`,
                opacity: visible ? 1 : 0,
                transform: visible
                  ? "translate3d(0, 0, 0) scale(1)"
                  : "translate3d(0, -8px, 0) scale(0.92)",
                transition: visible
                  ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 170ms ease-out"
                  : "transform 180ms cubic-bezier(0.4, 0, 1, 1), opacity 150ms ease-in",
              }}
            >
              {/* Pointer caret connected directly to the bell button */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-1.5 h-3 w-3 rotate-45 border-t border-l"
                style={{
                  right: `${panelPos.arrowRight}px`,
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--accent-border)",
                }}
              />

              <div
                className="relative flex shrink-0 items-center justify-between gap-2 rounded-t-xl border-b px-3 py-2.5"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--surface-muted)",
                }}
              >
                <div className="flex items-center gap-1.5">
                  <Bell
                    className="h-3.5 w-3.5"
                    style={{ color: "var(--accent)" }}
                  />
                  <span className="text-xs font-semibold tracking-tight">
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {unreadCount}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      <CheckCheck className="h-3 w-3" />
                      Mark read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closePopover}
                    aria-label="Close notifications"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-[var(--surface)]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {items.length === 0 ? (
                <div className="px-3.5 py-6 text-center">
                  <p className="text-xs font-medium">You&apos;re all caught up.</p>
                  <p
                    className="mt-1 text-[11px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    New daily overviews, notes, exams, assignments, and
                    announcements will appear here automatically.
                  </p>
                </div>
              ) : (
                <ul
                  className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain rounded-b-xl touch-pan-y"
                  style={{
                    borderColor: "var(--border)",
                    WebkitOverflowScrolling: "touch",
                  }}
                >
                  {items.map((item, idx) => {
                    const isUnread = hydrated && !seenIds.has(item.id);
                    const badgeStyle = getCategoryStyle(
                      item.category,
                      item.isUrgent
                    );
                    const itemBg = isUnread
                      ? "color-mix(in srgb, var(--accent-soft) 55%, var(--surface))"
                      : undefined;

                    return (
                      <li
                        key={item.id}
                        style={{
                          backgroundColor: itemBg,
                          opacity: visible ? 1 : 0,
                          transform: visible
                            ? "translateY(0)"
                            : "translateY(-4px)",
                          transition: visible
                            ? `opacity 200ms ease-out ${Math.min(idx, 5) * 28}ms, transform 220ms cubic-bezier(0.22, 1, 0.36, 1) ${Math.min(idx, 5) * 28}ms`
                            : "opacity 120ms ease-in",
                        }}
                      >
                        <Link
                          href={item.href}
                          onClick={() => {
                            markOneRead(item.id);
                            triggerDeepLinkFocus(item.href);
                            closePopover();
                          }}
                          className="block px-3 py-2.5 transition-colors hover:bg-[var(--surface-muted)]"
                        >
                          <div className="flex items-start gap-2">
                            <span
                              aria-hidden="true"
                              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: isUnread
                                  ? "var(--accent)"
                                  : "transparent",
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider uppercase"
                                  style={badgeStyle}
                                >
                                  {item.category}
                                </span>
                                <span
                                  className="shrink-0 font-mono text-[10px]"
                                  style={{ color: "var(--fg-muted)" }}
                                >
                                  {formatRelativeTime(item.createdAt)}
                                </span>
                              </div>

                              <p className="mt-1 line-clamp-2 text-xs leading-snug font-medium">
                                {item.title}
                              </p>

                              {item.subtitle && (
                                <p
                                  className="mt-0.5 truncate text-[10.5px]"
                                  style={{ color: "var(--fg-muted)" }}
                                >
                                  {item.subtitle}
                                </p>
                              )}
                            </div>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={togglePopover}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={visible}
        aria-haspopup="dialog"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-all duration-200 hover:bg-[var(--surface-muted)] active:scale-95"
        style={{
          borderColor: visible ? "var(--accent-border)" : "var(--border)",
          backgroundColor: visible ? "var(--accent-soft)" : undefined,
          color: visible ? "var(--accent)" : "var(--fg)",
          boxShadow: visible
            ? "0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent)"
            : undefined,
        }}
      >
        <Bell
          key={ringKey}
          className={ringKey > 0 ? "animate-bell-ring h-4 w-4" : "h-4 w-4"}
        />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] leading-none font-bold transition-transform duration-200"
            style={{
              backgroundColor: "var(--status-warn)",
              color: "#ffffff",
              transform: visible ? "scale(0.9)" : "scale(1)",
            }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {popover}
    </div>
  );
}
