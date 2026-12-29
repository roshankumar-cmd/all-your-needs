"use client";

import { useRef, useState } from "react";
import { HardDrive, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  cleanupOrphanStorageAction,
  scanStorageHygieneAction,
  type StorageHygieneReport,
} from "@/lib/actions/admin";
import { formatFileSize, formatShortDate } from "@/lib/utils";

const FREE_TIER_BYTES = 1024 * 1024 * 1024; // 1 GB Supabase free tier

export function StorageHygieneManager({
  initialReport,
}: {
  initialReport: StorageHygieneReport;
}) {
  const [report, setReport] = useState<StorageHygieneReport>(initialReport);
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const busyRef = useRef(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(
    initialReport.ok ? null : { tone: "danger", text: initialReport.message ?? "Scan failed." }
  );

  const handleScan = async () => {
    if (busyRef.current || scanning || cleaning) return;
    busyRef.current = true;
    setScanning(true);
    setFeedback(null);
    try {
      const next = await scanStorageHygieneAction();
      setReport(next);
      if (!next.ok) {
        setFeedback({ tone: "danger", text: next.message ?? "Scan failed." });
      }
    } catch {
      setFeedback({ tone: "danger", text: "Network error while scanning storage. Please try again." });
    } finally {
      busyRef.current = false;
      setScanning(false);
    }
  };

  const handleCleanup = async () => {
    if (busyRef.current || scanning || cleaning || report.staleObjects.length === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${report.staleObjects.length} stale / unreferenced file(s) from Supabase Storage? Active live files and active drafts are NOT touched.`
      )
    ) {
      return;
    }

    busyRef.current = true;
    setCleaning(true);
    setFeedback(null);
    try {
      const res = await cleanupOrphanStorageAction(
        report.staleObjects.map((o) => ({ bucket: o.bucket, path: o.path }))
      );
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        const refreshed = await scanStorageHygieneAction();
        setReport(refreshed);
        if (!refreshed.ok) {
          setFeedback({
            tone: "danger",
            text: `${res.message} (Re-scan failed: ${refreshed.message ?? "unknown error"})`,
          });
        }
      }
    } catch {
      setFeedback({ tone: "danger", text: "Network error while cleaning up storage. Please try again." });
    } finally {
      busyRef.current = false;
      setCleaning(false);
    }
  };

  const staleBytes = report.staleObjects.reduce((s, o) => s + o.size_bytes, 0);
  const usedPct = Math.min(100, Math.round((report.totalUsedBytes / FREE_TIER_BYTES) * 100));

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.tone === "danger" ? "alert" : "status"}
          className="rounded-lg border px-4 py-2.5 text-sm font-medium"
          style={{
            backgroundColor:
              feedback.tone === "success" ? "var(--status-success-bg)" : "var(--status-danger-bg)",
            borderColor: "var(--border)",
            color:
              feedback.tone === "success" ? "var(--status-success)" : "var(--status-danger)",
          }}
        >
          {feedback.text}
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="surface-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
              Total Storage Used
            </span>
            <HardDrive className="h-4 w-4" style={{ color: "var(--accent)" }} />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold">
            {formatFileSize(report.totalUsedBytes)}
          </p>
          <p className="mt-0.5 font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
            {usedPct}% of 1 GB free tier
          </p>
          <progress
            value={usedPct}
            max={100}
            aria-label="Supabase storage usage"
            className="mt-3 h-2 w-full rounded-full"
          />
        </div>

        <div className="surface-card p-5">
          <p className="text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
            Live Public Files
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold">{report.publicBucketCount}</p>
          <p className="mt-0.5 font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
            {formatFileSize(report.publicBucketBytes)} in public-docs
          </p>
        </div>

        <div className="surface-card p-5">
          <p className="text-xs font-medium" style={{ color: "var(--fg-muted)" }}>
            Staging / Pending Files
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold">{report.pendingBucketCount}</p>
          <p className="mt-0.5 font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
            {formatFileSize(report.pendingBucketBytes)} in pending-docs
          </p>
        </div>
      </section>

      <section className="surface-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              Stale &amp; Orphan Files ({report.staleObjects.length})
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
              Files left over from rejected/approved submissions or unreferenced uploads —{" "}
              <span className="font-mono">{formatFileSize(staleBytes)}</span> reclaimable.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={scanning || cleaning}
              onClick={handleScan}
              className="btn-secondary text-xs"
            >
              {scanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Re-scan
            </button>
            <button
              type="button"
              disabled={scanning || cleaning || report.staleObjects.length === 0}
              onClick={handleCleanup}
              className="btn-danger text-xs"
            >
              {cleaning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Clean Up ({report.staleObjects.length})
            </button>
          </div>
        </div>

        {!report.ok ? (
          <p className="mt-5 text-sm font-medium" role="alert" style={{ color: "var(--status-danger)" }}>
            {report.message ?? "Storage scan failed. Click Re-scan to try again."}
          </p>
        ) : report.staleObjects.length === 0 ? (
          <p className="mt-5 text-sm" style={{ color: "var(--fg-muted)" }}>
            Storage is completely clean — no stale or orphan files found.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border)] text-xs" style={{ borderColor: "var(--border)" }}>
            {report.staleObjects.map((obj) => (
              <li
                key={`${obj.bucket}:${obj.path}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Badge tone={obj.bucket === "pending-docs" ? "warn" : "neutral"}>
                    {obj.bucket}
                  </Badge>
                  <span className="max-w-md truncate font-mono">{obj.path}</span>
                  <Badge tone={obj.reason === "orphaned_record" ? "warn" : "neutral"}>
                    {obj.reason === "rejected_or_approved"
                      ? "From finished review"
                      : obj.reason === "orphaned_record"
                      ? "Parent deleted"
                      : "Unreferenced"}
                  </Badge>
                </div>
                <span className="font-mono" style={{ color: "var(--fg-muted)" }}>
                  {formatFileSize(obj.size_bytes)}
                  {obj.created_at ? ` · ${formatShortDate(obj.created_at)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
