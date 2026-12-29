"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, QrCode, User } from "lucide-react";
import { isSafeHttpUrl } from "@/lib/validators/content";

export function SupportCard({
  accountName,
  upiId,
  qrUrl,
}: {
  accountName: string | null;
  upiId: string | null;
  qrUrl: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const markCopied = () => {
    if (!mountedRef.current) return;
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (!mountedRef.current) return;
      setCopied(false);
      timerRef.current = null;
    }, 2000);
  };

  const safeQrUrl = qrUrl && isSafeHttpUrl(qrUrl) ? qrUrl : null;
  const hasContent = Boolean(safeQrUrl || upiId);

  const handleCopy = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      markCopied();
    } catch {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = upiId;
        textarea.readOnly = true;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const copiedOk = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (copiedOk) {
          markCopied();
        }
      } catch {
        // Ignore clipboard errors
      }
    }
  };

  if (!hasContent) {
    return (
      <div className="surface-card p-8 text-center">
        <div
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border"
          style={{
            backgroundColor: "var(--surface-muted)",
            borderColor: "var(--border)",
            color: "var(--fg-muted)",
          }}
        >
          <QrCode className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-semibold">UPI details not added yet</p>
        <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
          The Main Admin can upload the UPI QR code and UPI ID from Admin &rarr; Site &amp; Support.
        </p>
      </div>
    );
  }

  return (
    <section className="surface-card mx-auto max-w-lg p-6 sm:p-8">
      {safeQrUrl && (
        <div className="flex flex-col items-center">
          <div
            className="rounded-xl border bg-white p-3 shadow-xs"
            style={{ borderColor: "var(--border)" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={safeQrUrl}
              alt={accountName ? `UPI QR code for ${accountName}` : "UPI QR code"}
              className="h-56 w-56 object-contain sm:h-64 sm:w-64"
            />
          </div>
          <p className="mt-2.5 text-xs" style={{ color: "var(--fg-muted)" }}>
            Scan with any UPI app (GPay, PhonePe, Paytm, BHIM)
          </p>
        </div>
      )}

      {(accountName || upiId) && (
        <div
          className={`space-y-3 ${safeQrUrl ? "mt-6 border-t pt-6" : ""}`}
          style={{ borderColor: "var(--border)" }}
        >
          {accountName && (
            <div
              className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3"
              style={{
                backgroundColor: "var(--surface-muted)",
                borderColor: "var(--border)",
              }}
            >
              <div className="min-w-0">
                <p
                  className="font-mono text-[10px] font-medium tracking-wider uppercase"
                  style={{ color: "var(--fg-muted)" }}
                >
                  Account Name
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold">{accountName}</p>
              </div>
              <User className="h-4 w-4 shrink-0" style={{ color: "var(--fg-muted)" }} />
            </div>
          )}

          {upiId && (
            <div
              className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3"
              style={{
                backgroundColor: "var(--surface-muted)",
                borderColor: "var(--border)",
              }}
            >
              <div className="min-w-0">
                <p
                  className="font-mono text-[10px] font-medium tracking-wider uppercase"
                  style={{ color: "var(--fg-muted)" }}
                >
                  UPI ID
                </p>
                <p className="mt-0.5 break-all font-mono text-sm font-medium">{upiId}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                aria-label={copied ? "UPI ID copied" : "Copy UPI ID"}
                className="btn-secondary shrink-0 px-3 py-1.5 text-xs"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" style={{ color: "var(--status-success)" }} />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
