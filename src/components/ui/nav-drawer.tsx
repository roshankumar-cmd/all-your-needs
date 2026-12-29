"use client";

import { useCallback, useEffect, useRef } from "react";
import { X } from "lucide-react";

interface NavDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  headerIcon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Native <dialog> swipeable navigation drawer (scroll-snap sheet + backdrop fade)
 * following modern platform accessibility and motion standards.
 */
export function NavDrawer({
  open,
  onClose,
  title,
  headerIcon,
  children,
  footer,
}: NavDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  const hasBeenVisibleRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const triggerCloseScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    if (!scroller || !sheet) {
      dialog.close();
      return;
    }
    scroller.scrollTo({ left: sheet.offsetWidth, behavior: "auto" });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    let cancelled = false;

    const openAnimated = async () => {
      if (dialog.open) return;
      hasBeenVisibleRef.current = false;
      dialog.showModal();
      if (
        typeof CSS === "undefined" ||
        !CSS.supports("scroll-initial-target", "nearest")
      ) {
        scroller.scrollTo({
          left: sheet.offsetWidth,
          behavior: "instant" as ScrollBehavior,
        });
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r))
        );
      }
      if (!cancelled) {
        scroller.scrollTo({ left: 0, behavior: "auto" });
      }
    };

    if (open) {
      void openAnimated();
    } else if (dialog.open) {
      triggerCloseScroll();
    }

    return () => {
      cancelled = true;
    };
  }, [open, triggerCloseScroll]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 1);

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio >= visibleThreshold) {
          hasBeenVisibleRef.current = true;
        } else if (dialog.open && hasBeenVisibleRef.current) {
          hasBeenVisibleRef.current = false;
          dialog.close();
          onCloseRef.current();
        }
      },
      { root: dialog, threshold: [visibleThreshold, 1] }
    );
    observer.observe(sheet);

    // JS backdrop fallback where scroll-driven animations aren't supported
    const supportsTimeline =
      typeof CSS !== "undefined" && CSS.supports("animation-timeline: scroll()");
    const handleScroll = () => {
      if (sheet.offsetWidth <= 0) return;
      const ratio = Math.max(
        0,
        Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth)
      );
      dialog.style.setProperty("--drawer-backdrop", String(ratio));
    };
    if (!supportsTimeline) {
      scroller.addEventListener("scroll", handleScroll, { passive: true });
    }

    const handleCancel = (e: Event) => {
      if (e.cancelable) {
        e.preventDefault();
        triggerCloseScroll();
      }
    };

    const handleBackdropClick = (e: MouseEvent) => {
      if (!sheet.contains(e.target as Node)) {
        triggerCloseScroll();
      }
    };

    const handleDialogClose = () => {
      hasBeenVisibleRef.current = false;
      onCloseRef.current();
    };

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("click", handleBackdropClick);
    dialog.addEventListener("close", handleDialogClose);

    return () => {
      observer.disconnect();
      if (!supportsTimeline) {
        scroller.removeEventListener("scroll", handleScroll);
      }
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("click", handleBackdropClick);
      dialog.removeEventListener("close", handleDialogClose);
    };
  }, [triggerCloseScroll]);

  return (
    <dialog ref={dialogRef} className="nav-drawer" aria-label={title}>
      <div ref={scrollerRef} className="nav-drawer-scroller">
        <nav ref={sheetRef} className="nav-drawer-sheet" aria-label={title}>
          <div
            className="flex h-14 shrink-0 items-center justify-between border-b px-4"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              {headerIcon}
              <span>{title}</span>
            </div>
            <button
              type="button"
              onClick={triggerCloseScroll}
              autoFocus
              aria-label="Close menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-[var(--surface-muted)]"
              style={{ color: "var(--fg-muted)" }}
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3">{children}</div>

          {footer && (
            <div
              className="shrink-0 border-t p-4"
              style={{ borderColor: "var(--border)" }}
            >
              {footer}
            </div>
          )}
        </nav>
      </div>
    </dialog>
  );
}
