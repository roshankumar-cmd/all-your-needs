"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Bell, CheckCheck, Pin } from "lucide-react";
import type { HomepageUpdate } from "@/types/database";

const STORAGE_KEY = "ayn:seen-updates-v1";

function readSeenIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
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

function writeSeenIds(ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    // Keep the most recent 100 seen IDs so localStorage stays tiny
    const list = Array.from(ids).slice(-100);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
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

export function NotificationBell({
  updates = [],
}: {
  updates?: HomepageUpdate[];
}) {
  const [open, setOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [seenIds, setSeenIds] = useState<Set<string>>(() => new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSeenIds(readSeenIds());
    setHydrated(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSeenIds(readSeenIds());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const unreadCount = useMemo(() => {
    if (!hydrated) return 0;
    return updates.filter((u) => !seenIds.has(u.id)).length;
  }, [hydrated, updates, seenIds]);

  const markOneRead = useCallback((id: string) => {
    setSeenIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      writeSeenIds(next);
      return next;
    });
  }, []);

  const markAllRead = useCallback(() => {
    setSeenIds((prev) => {
      const next = new Set(prev);
      for (const u of updates) {
        next.add(u.id);
      }
      writeSeenIds(next);
      return next;
    });
  }, [updates]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-muted)]"
        style={{
          borderColor: open ? "var(--accent-border)" : "var(--border)",
          backgroundColor: open ? "var(--accent-soft)" : undefined,
          color: open ? "var(--accent)" : "var(--fg)",
        }}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] leading-none font-bold"
            style={{
              backgroundColor: "var(--status-warn)",
              color: "#ffffff",
            }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-xl border shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div
            className="flex items-center justify-between gap-2 border-b px-4 py-3"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--surface-muted)",
            }}
          >
            <div className="flex items-center gap-2">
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
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                style={{ color: "var(--accent)" }}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {updates.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-xs font-medium">You&apos;re all caught up.</p>
              <p className="mt-1 text-[11px]" style={{ color: "var(--fg-muted)" }}>
                New updates posted in What&apos;s New will appear here.
              </p>
            </div>
          ) : (
            <ul
              className="max-h-[70vh] divide-y overflow-y-auto sm:max-h-96"
              style={{ borderColor: "var(--border)" }}
            >
              {updates.map((item) => {
                const isUnread = hydrated && !seenIds.has(item.id);
                const href = item.cta_url?.trim() || null;
                const isInternal = href ? href.startsWith("/") : false;

                const inner = (
                  <div className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor: isUnread
                          ? "var(--accent)"
                          : "transparent",
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          {item.badge && (
                            <span
                              className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase"
                              style={{
                                backgroundColor: "var(--accent-soft)",
                                color: "var(--accent)",
                              }}
                            >
                              {item.badge}
                            </span>
                          )}
                          {item.is_pinned && (
                            <Pin
                              className="h-3 w-3"
                              style={{ color: "var(--fg-muted)" }}
                              aria-label="Pinned"
                            />
                          )}
                        </div>
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>

                      <p className="mt-1 text-xs leading-relaxed font-medium">
                        {item.message}
                      </p>

                      {href && (
                        <span
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium"
                          style={{ color: "var(--accent)" }}
                        >
                          {item.cta_label?.trim() || "Open"}
                          <ArrowUpRight className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                  </div>
                );

                const itemBg = isUnread
                  ? "color-mix(in srgb, var(--accent-soft) 55%, var(--surface))"
                  : undefined;

                return (
                  <li key={item.id} style={{ backgroundColor: itemBg }}>
                    {href ? (
                      isInternal ? (
                        <Link
                          href={href}
                          onClick={() => {
                            markOneRead(item.id);
                            setOpen(false);
                          }}
                          className="block px-3.5 py-3 transition-colors hover:bg-[var(--surface-muted)]"
                        >
                          {inner}
                        </Link>
                      ) : (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            markOneRead(item.id);
                            setOpen(false);
                          }}
                          className="block px-3.5 py-3 transition-colors hover:bg-[var(--surface-muted)]"
                        >
                          {inner}
                        </a>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => markOneRead(item.id)}
                        className="block w-full px-3.5 py-3 text-left transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        {inner}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
