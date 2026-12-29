"use client";

import { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

export const DEEP_LINK_FOCUS_EVENT = "ayn:focus-item";

export function triggerDeepLinkFocus(href: string) {
  if (typeof window === "undefined") return;
  try {
    const targetUrl = new URL(href, window.location.origin);
    if (targetUrl.pathname === window.location.pathname) {
      window.dispatchEvent(
        new CustomEvent(DEEP_LINK_FOCUS_EVENT, {
          detail: { search: targetUrl.search },
        })
      );
    }
  } catch {
    // Ignore malformed hrefs
  }
}

export function scrollToFocusedElement(elementId: string): () => void {
  let secondTimer: number | null = null;
  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = prefersReduced ? "auto" : "smooth";

  const scrollNow = () => {
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior, block: "center" });
      return true;
    }
    return false;
  };

  const firstTimer = window.setTimeout(() => {
    if (!scrollNow()) {
      secondTimer = window.setTimeout(scrollNow, 180);
    }
  }, 80);

  return () => {
    window.clearTimeout(firstTimer);
    if (secondTimer !== null) {
      window.clearTimeout(secondTimer);
    }
  };
}

function DeepLinkFocusInner({
  param,
  onTarget,
}: {
  param: string;
  onTarget: (id: string) => void;
}) {
  const searchParams = useSearchParams();
  const onTargetRef = useRef(onTarget);
  useEffect(() => {
    onTargetRef.current = onTarget;
  }, [onTarget]);
  const lastHandledRef = useRef<{ id: string; at: number } | null>(null);

  const dispatchOnce = (id: string) => {
    const now = Date.now();
    const prev = lastHandledRef.current;
    if (prev && prev.id === id && now - prev.at < 300) return;
    lastHandledRef.current = { id, at: now };
    onTargetRef.current(id);
  };

  const value = searchParams.get(param);

  useEffect(() => {
    if (value) {
      dispatchOnce(value);
    }
  }, [value]);

  useEffect(() => {
    const handleCustomFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ search?: string }>).detail;
      if (!detail?.search) return;
      const params = new URLSearchParams(detail.search);
      const id = params.get(param);
      if (id) {
        dispatchOnce(id);
      }
    };
    window.addEventListener(DEEP_LINK_FOCUS_EVENT, handleCustomFocus);
    return () => window.removeEventListener(DEEP_LINK_FOCUS_EVENT, handleCustomFocus);
  }, [param]);

  return null;
}

export function DeepLinkFocus({
  param,
  onTarget,
}: {
  param: string;
  onTarget: (id: string) => void;
}) {
  return (
    <Suspense fallback={null}>
      <DeepLinkFocusInner param={param} onTarget={onTarget} />
    </Suspense>
  );
}
