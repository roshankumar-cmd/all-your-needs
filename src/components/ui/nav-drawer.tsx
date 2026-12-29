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
  const openRef = useRef(open);
  const programmaticCloseRef = useRef(false);
  const programmaticCloseCountRef = useRef(0);
  const openGenRef = useRef(0);
  const hasBeenVisibleRef = useRef(false);
  const isOpeningRef = useRef(false);
  const closeRequestedRef = useRef(false);
  const pressedOutsideRef = useRef(false);
  const closeFallbackRef = useRef<number | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const clearCloseFallback = useCallback(() => {
    if (closeFallbackRef.current !== null) {
      window.clearTimeout(closeFallbackRef.current);
      closeFallbackRef.current = null;
    }
  }, []);

  const closeDialog = useCallback((programmatic: boolean) => {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    if (programmatic) {
      programmaticCloseCountRef.current += 1;
    }
    dialog.close();
  }, []);

  const triggerCloseScroll = useCallback(
    (programmatic = false) => {
      const scroller = scrollerRef.current;
      const sheet = sheetRef.current;
      const dialog = dialogRef.current;
      if (!dialog || !dialog.open) return;
      closeRequestedRef.current = true;
      programmaticCloseRef.current = programmatic;
      if (!scroller || !sheet) {
        closeDialog(programmatic);
        return;
      }
      scroller.scrollTo({ left: sheet.offsetWidth, behavior: "auto" });
      clearCloseFallback();
      closeFallbackRef.current = window.setTimeout(() => {
        closeFallbackRef.current = null;
        if (dialog.open && !isOpeningRef.current && !(programmatic && openRef.current)) {
          closeDialog(programmatic);
        }
      }, 350);
    },
    [clearCloseFallback, closeDialog]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    let cancelled = false;

    const openAnimated = async () => {
      const gen = ++openGenRef.current;
      clearCloseFallback();
      closeRequestedRef.current = false;
      programmaticCloseRef.current = false;
      isOpeningRef.current = true;
      if (dialog.open) {
        scroller.scrollTo({ left: 0, behavior: "auto" });
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r))
        );
        if (cancelled || gen !== openGenRef.current) return;
        if (closeRequestedRef.current) {
          isOpeningRef.current = false;
          if (dialog.open) {
            triggerCloseScroll(programmaticCloseRef.current);
          }
          return;
        }
        isOpeningRef.current = false;
        return;
      }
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
      if (cancelled || gen !== openGenRef.current) return;
      if (closeRequestedRef.current) {
        isOpeningRef.current = false;
        if (dialog.open) {
          triggerCloseScroll(programmaticCloseRef.current);
        }
        return;
      }
      scroller.scrollTo({ left: 0, behavior: "auto" });
      isOpeningRef.current = false;
    };

    if (open) {
      void openAnimated();
    } else if (dialog.open) {
      openGenRef.current += 1;
      isOpeningRef.current = false;
      triggerCloseScroll(true);
    }

    return () => {
      cancelled = true;
    };
  }, [open, triggerCloseScroll, clearCloseFallback]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    const visibleThreshold = 0.05;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry || isOpeningRef.current) return;
        if (entry.intersectionRatio >= visibleThreshold) {
          hasBeenVisibleRef.current = true;
        } else if (dialog.open && hasBeenVisibleRef.current) {
          hasBeenVisibleRef.current = false;
          clearCloseFallback();
          closeDialog(programmaticCloseRef.current);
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

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = !sheet.contains(e.target as Node);
    };

    const handleBackdropClick = (e: MouseEvent) => {
      const wasOutside = pressedOutsideRef.current;
      pressedOutsideRef.current = false;
      if (wasOutside && !sheet.contains(e.target as Node)) {
        triggerCloseScroll();
      }
    };

    const handleDialogClose = () => {
      if (!dialog.open) {
        clearCloseFallback();
        hasBeenVisibleRef.current = false;
        isOpeningRef.current = false;
        closeRequestedRef.current = false;
        pressedOutsideRef.current = false;
        programmaticCloseRef.current = false;
      }
      if (programmaticCloseCountRef.current > 0) {
        programmaticCloseCountRef.current -= 1;
        return;
      }
      onCloseRef.current();
    };

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("click", handleBackdropClick);
    dialog.addEventListener("close", handleDialogClose);

    return () => {
      clearCloseFallback();
      observer.disconnect();
      if (!supportsTimeline) {
        scroller.removeEventListener("scroll", handleScroll);
      }
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("click", handleBackdropClick);
      dialog.removeEventListener("close", handleDialogClose);
    };
  }, [triggerCloseScroll, clearCloseFallback, closeDialog]);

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
              onClick={() => triggerCloseScroll(false)}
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
