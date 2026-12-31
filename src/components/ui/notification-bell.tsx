"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Pin,
  X,
} from "lucide-react";
import { triggerDeepLinkFocus } from "@/components/student/deep-link-focus";
import type { CustomNotificationBadge } from "@/types/database";

export interface NotificationItem {
  id: string;
  badge: CustomNotificationBadge;
  title: string;
  message?: string | null;
  href?: string | null;
  branchCodes: string[] | null;
  semesterNumber: number | null;
  audienceLabel: string;
  isPinned?: boolean;
  createdAt: string;
}

const DEFAULT_STORAGE_KEY = "ayn:custom-notifications-seen-v1";
const LAST_PICK_KEY = "ayn:last-selection";
export const SELECTION_CHANGE_EVENT = "ayn:selection-change";
const CLOSE_ANIMATION_MS = 190;
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

interface SavedBatch {
  branch: string;
  sem: number;
}

function readSavedBatch(): SavedBatch | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_PICK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { branch?: unknown; sem?: unknown };
    if (typeof parsed.branch === "string" && typeof parsed.sem === "number") {
      return { branch: parsed.branch.toLowerCase(), sem: parsed.sem };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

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

function getBadgeStyle(
  badge: CustomNotificationBadge
): { backgroundColor: string; color: string } {
  if (badge === "URGENT" || badge === "EXAM") {
    return {
      backgroundColor: "var(--status-warn-bg)",
      color: "var(--status-warn)",
    };
  }
  if (badge === "UPDATE") {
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

function matchesBatch(item: NotificationItem, batch: SavedBatch | null): boolean {
  if (!batch) {
    // First-time visitor without a saved batch: show All-Students alerts only
    return item.branchCodes === null && item.semesterNumber === null;
  }
  const branchMatch =
    item.branchCodes === null || item.branchCodes.includes(batch.branch);
  const semMatch =
    item.semesterNumber === null || item.semesterNumber === batch.sem;
  return branchMatch && semMatch;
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
  const [savedBatch, setSavedBatch] = useState<SavedBatch | null>(null);
  const [showAllBatches, setShowAllBatches] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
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
    setSavedBatch(readSavedBatch());
    setHydrated(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        setSeenIds(readSeenIds(storageKey));
      }
      if (e.key === LAST_PICK_KEY) {
        setSavedBatch(readSavedBatch());
      }
    };
    const onSelectionChange = () => {
      setSavedBatch(readSavedBatch());
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(SELECTION_CHANGE_EVENT, onSelectionChange);

    const supported = Boolean(
      VAPID_PUBLIC_KEY &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window
    );
    setPushSupported(supported);
    if (supported) {
      setPushPermission(Notification.permission);
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setIsSubscribed(Boolean(sub)))
        .catch(() => {
          // Ignore SW lookup errors
        });
    }

    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(SELECTION_CHANGE_EVENT, onSelectionChange);
    };
  }, [storageKey]);

  // Keep server-side push subscription batch in sync when student switches Branch/Semester
  useEffect(() => {
    if (!pushSupported || !isSubscribed || !savedBatch) return;
    let cancelled = false;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (cancelled || !sub) return;
        const json = sub.toJSON();
        const p256dh = json.keys?.p256dh;
        const auth = json.keys?.auth;
        if (!sub.endpoint || !p256dh || !auth) return;
        return fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: sub.endpoint,
            keys: { p256dh, auth },
            branchCode: savedBatch.branch,
            semesterNumber: savedBatch.sem,
          }),
        });
      })
      .catch(() => {
        // Non-blocking background sync
      });
    return () => {
      cancelled = true;
    };
  }, [pushSupported, isSubscribed, savedBatch]);

  const handleEnablePush = useCallback(async () => {
    if (!pushSupported || !VAPID_PUBLIC_KEY) return;
    setPushBusy(true);
    setPushError(null);
    try {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm !== "granted") {
        setPushError(
          perm === "denied"
            ? "Notifications are blocked in your browser settings."
            : "Permission was dismissed."
        );
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }
      const json = sub.toJSON();
      const p256dh = json.keys?.p256dh;
      const auth = json.keys?.auth;
      if (!sub.endpoint || !p256dh || !auth) {
        setPushError("Browser returned an incomplete push subscription.");
        return;
      }
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: { p256dh, auth },
          branchCode: savedBatch?.branch ?? null,
          semesterNumber: savedBatch?.sem ?? null,
        }),
      });
      if (!res.ok) {
        await sub.unsubscribe().catch(() => {});
        setIsSubscribed(false);
        setPushError("Could not save push subscription. Try again.");
        return;
      }
      setIsSubscribed(true);
    } catch {
      setPushError("Could not enable phone alerts on this browser.");
    } finally {
      setPushBusy(false);
    }
  }, [pushSupported, savedBatch]);

  const handleDisablePush = useCallback(async () => {
    if (!pushSupported) return;
    setPushBusy(true);
    setPushError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe();
      }
      setIsSubscribed(false);
    } catch {
      setPushError("Could not turn off alerts. Try again.");
    } finally {
      setPushBusy(false);
    }
  }, [pushSupported]);

  const targetedItems = useMemo(() => {
    if (!hydrated) return items;
    if (showAllBatches) return items;
    return items.filter((item) => matchesBatch(item, savedBatch));
  }, [hydrated, items, savedBatch, showAllBatches]);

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
    const batchItems = items.filter((item) => matchesBatch(item, savedBatch));
    return batchItems.filter((item) => !seenIds.has(item.id)).length;
  }, [hydrated, items, savedBatch, seenIds]);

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
      for (const item of targetedItems) {
        next.add(item.id);
      }
      writeSeenIds(storageKey, next);
      return next;
    });
  }, [targetedItems, storageKey]);

  const hasTargetedOnlyItems = items.some(
    (item) => item.branchCodes !== null || item.semesterNumber !== null
  );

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
              aria-label="Notifications"
              className="fixed z-10 flex flex-col rounded-xl border will-change-[transform,opacity]"
              style={{
                top: `${panelPos.top}px`,
                right: `${panelPos.right}px`,
                width: `${panelPos.width}px`,
                maxHeight: `min(22rem, calc(100dvh - ${panelPos.top + 20}px))`,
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
                className="relative flex shrink-0 flex-col gap-2 rounded-t-xl border-b px-3 py-2.5"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--surface-muted)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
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

                {hasTargetedOnlyItems && (
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="truncate font-mono text-[10px]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {showAllBatches
                        ? "Showing all batches"
                        : savedBatch
                          ? `For ${savedBatch.branch.toUpperCase()} · Sem ${savedBatch.sem}`
                          : "General notices"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllBatches((prev) => !prev)}
                      className="shrink-0 font-mono text-[10px] font-medium hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      {showAllBatches ? "My batch" : "Show all"}
                    </button>
                  </div>
                )}
              </div>

              {targetedItems.length === 0 ? (
                <div className="px-3.5 py-6 text-center">
                  <p className="text-xs font-medium">You&apos;re all caught up.</p>
                  <p
                    className="mt-1 text-[11px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    No notifications for{" "}
                    {savedBatch
                      ? `${savedBatch.branch.toUpperCase()} · Sem ${savedBatch.sem}`
                      : "now"}
                    .
                  </p>
                </div>
              ) : (
                <ul
                  className={`min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain touch-pan-y ${
                    pushSupported ? "" : "rounded-b-xl"
                  }`}
                  style={{
                    borderColor: "var(--border)",
                    WebkitOverflowScrolling: "touch",
                  }}
                >
                  {targetedItems.map((item, idx) => {
                    const isUnread = hydrated && !seenIds.has(item.id);
                    const badgeStyle = getBadgeStyle(item.badge);
                    const href = item.href?.trim() || null;
                    const isInternal = href ? href.startsWith("/") : false;
                    const itemBg = isUnread
                      ? "color-mix(in srgb, var(--accent-soft) 55%, var(--surface))"
                      : undefined;

                    const content = (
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
                            <div className="flex items-center gap-1.5">
                              <span
                                className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider uppercase"
                                style={badgeStyle}
                              >
                                {item.badge}
                              </span>
                              {item.isPinned && (
                                <Pin
                                  className="h-2.5 w-2.5"
                                  style={{ color: "var(--fg-muted)" }}
                                  aria-label="Pinned"
                                />
                              )}
                            </div>
                            <span
                              className="shrink-0 font-mono text-[10px]"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>

                          <p className="mt-1 text-xs leading-snug font-semibold">
                            {item.title}
                          </p>

                          {item.message && (
                            <p
                              className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {item.message}
                            </p>
                          )}

                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span
                              className="truncate font-mono text-[10px]"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {item.audienceLabel}
                            </span>
                            {href && (
                              <span
                                className="inline-flex shrink-0 items-center gap-0.5 text-[10.5px] font-medium"
                                style={{ color: "var(--accent)" }}
                              >
                                Open
                                <ArrowUpRight className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );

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
                        {href ? (
                          isInternal ? (
                            <Link
                              href={href}
                              onClick={() => {
                                markOneRead(item.id);
                                triggerDeepLinkFocus(href);
                                closePopover();
                              }}
                              className="block px-3 py-2.5 transition-colors hover:bg-[var(--surface-muted)]"
                            >
                              {content}
                            </Link>
                          ) : (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                markOneRead(item.id);
                                closePopover();
                              }}
                              className="block px-3 py-2.5 transition-colors hover:bg-[var(--surface-muted)]"
                            >
                              {content}
                            </a>
                          )
                        ) : (
                          <button
                            type="button"
                            onClick={() => markOneRead(item.id)}
                            className="block w-full px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
                          >
                            {content}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {pushSupported && (
                <div
                  className="shrink-0 rounded-b-xl border-t px-3 py-2"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--surface-muted)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {isSubscribed ? (
                        <BellRing
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: "var(--status-success)" }}
                        />
                      ) : (
                        <BellOff
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: "var(--fg-muted)" }}
                        />
                      )}
                      <span
                        className="truncate text-[11px] font-medium"
                        style={{
                          color: isSubscribed ? "var(--fg)" : "var(--fg-muted)",
                        }}
                      >
                        {isSubscribed
                          ? "Phone alerts on"
                          : pushPermission === "denied"
                            ? "Alerts blocked in browser"
                            : "Get phone alerts"}
                      </span>
                    </div>

                    {pushPermission !== "denied" && (
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={
                          isSubscribed ? handleDisablePush : handleEnablePush
                        }
                        className="shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-50"
                        style={
                          isSubscribed
                            ? {
                                borderColor: "var(--border)",
                                color: "var(--fg-muted)",
                                backgroundColor: "var(--surface)",
                              }
                            : {
                                borderColor: "var(--accent-border)",
                                color: "var(--accent)",
                                backgroundColor: "var(--accent-soft)",
                              }
                        }
                      >
                        {pushBusy
                          ? "..."
                          : isSubscribed
                            ? "Turn off"
                            : "Enable"}
                      </button>
                    )}
                  </div>
                  {pushError && (
                    <p
                      className="mt-1 text-[10px]"
                      style={{ color: "var(--status-danger)" }}
                    >
                      {pushError}
                    </p>
                  )}
                </div>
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
