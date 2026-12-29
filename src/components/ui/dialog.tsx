"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  preventClose?: boolean;
  title: string;
  description?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

let cachedDisplayTransitionSupport: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport;
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText =
    "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  void getComputedStyle(probe).display;
  probe.style.display = "none";
  cachedDisplayTransitionSupport = getComputedStyle(probe).display === "block";
  probe.remove();
  return cachedDisplayTransitionSupport;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.CSS?.supports?.("overlay", "auto")) &&
    canTransitionDisplay()
  );
}

async function closeTopLayer(
  dialog: HTMLDialogElement,
  options?: { shouldAbort?: () => boolean; onBeforeClose?: () => void }
) {
  if (!dialog.open || options?.shouldAbort?.()) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!dialog.hasAttribute("data-closing")) return;
    dialog.removeAttribute("data-closing");
    if (!dialog.open || options?.shouldAbort?.()) return;
  }
  options?.onBeforeClose?.();
  dialog.close();
}

/**
 * Accessible native <dialog> modal with smooth entry/exit top-layer animations
 * (native @starting-style + overlay + allow-discrete, plus Firefox/Safari exit fallback).
 */
export function ModalDialog({
  open,
  onClose,
  preventClose = false,
  title,
  description,
  maxWidthClass = "max-w-2xl",
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const preventCloseRef = useRef(preventClose);
  const programmaticCloseCountRef = useRef(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    preventCloseRef.current = preventClose;
  }, [preventClose]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      dialog.removeAttribute("data-closing");
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      void closeTopLayer(dialog, {
        onBeforeClose: () => {
          programmaticCloseCountRef.current += 1;
        },
      });
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => {
      if (!dialog.open) {
        dialog.returnValue = "";
        dialog.removeAttribute("data-closing");
      }
      if (programmaticCloseCountRef.current > 0) {
        programmaticCloseCountRef.current -= 1;
        return;
      }
      onCloseRef.current();
    };

    const handleCancel = (e: Event) => {
      if (preventCloseRef.current) {
        e.preventDefault();
        return;
      }
      if (!supportsTopLayerExit()) {
        e.preventDefault();
        void closeTopLayer(dialog, {
          shouldAbort: () => preventCloseRef.current,
        });
      }
    };

    const isOutside = (e: PointerEvent) => {
      if (e.target !== dialog) return false;
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = !preventCloseRef.current && isOutside(e);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (
        !preventCloseRef.current &&
        pressedOutsideRef.current &&
        isOutside(e) &&
        !("closedBy" in HTMLDialogElement.prototype)
      ) {
        void closeTopLayer(dialog, {
          shouldAbort: () => preventCloseRef.current,
        });
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      {...({ closedby: preventClose ? "none" : "any" } as any)}
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          !e.nativeEvent.isComposing &&
          !e.defaultPrevented &&
          ref.current?.open
        ) {
          e.preventDefault();
          e.stopPropagation();
          if (!preventCloseRef.current) {
            void closeTopLayer(ref.current);
          }
        }
      }}
      className={cn("w-[calc(100vw-2rem)] max-h-[88dvh] overflow-clip", maxWidthClass)}
    >
      <div className="flex max-h-[88dvh] flex-col overflow-clip">
        <div
          className="flex shrink-0 items-start justify-between gap-4 border-b px-5 py-4"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-base font-semibold tracking-tight">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="mt-0.5 text-sm" style={{ color: "var(--fg-muted)" }}>
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={preventClose}
            onClick={() => !preventClose && ref.current && void closeTopLayer(ref.current)}
            aria-label="Close dialog"
            className="shrink-0 rounded-lg p-1.5 transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ color: "var(--fg-muted)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 py-4">
          {children}
        </div>
      </div>
    </dialog>
  );
}
