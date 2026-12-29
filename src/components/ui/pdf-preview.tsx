"use client";

import { useState } from "react";
import { Download, ExternalLink, Eye, FileText, Image as ImageIcon } from "lucide-react";
import { ModalDialog } from "@/components/ui/dialog";
import { isImageMimeType } from "@/lib/constants";
import { buildDownloadUrl, formatFileSize } from "@/lib/utils";
import { isSafeHttpUrl } from "@/lib/validators/content";
import type { DocumentAttachment } from "@/types/database";

export function AttachmentList({
  documents,
}: {
  documents: DocumentAttachment[] | undefined;
}) {
  const [activeDoc, setActiveDoc] = useState<DocumentAttachment | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!documents || documents.length === 0) return null;

  const openPreview = (doc: DocumentAttachment) => {
    setActiveDoc(doc);
    setPreviewOpen(true);
  };

  const images = documents.filter(
    (d) => isImageMimeType(d.mime_type) && Boolean(d.public_url && isSafeHttpUrl(d.public_url))
  );
  const files = documents.filter(
    (d) => !isImageMimeType(d.mime_type) && Boolean(d.public_url && isSafeHttpUrl(d.public_url))
  );
  const activeIsImage = isImageMimeType(activeDoc?.mime_type);
  const activePdfSrc =
    activeDoc?.public_url && !activeIsImage
      ? activeDoc.public_url.includes("#")
        ? activeDoc.public_url
        : `${activeDoc.public_url}#toolbar=1&navpanes=0&view=FitH`
      : activeDoc?.public_url;

  return (
    <div className="mt-3 min-w-0 space-y-2.5">
      {/* Inline image thumbnails */}
      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {images.map((img) => {
            const imgUrl = img.public_url!;
            const imgDownloadUrl = buildDownloadUrl(imgUrl, img.file_name) ?? imgUrl;
            return (
              <div
                key={img.id}
                className="group relative overflow-hidden rounded-lg border transition-colors hover:border-[var(--accent)]"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                }}
              >
                <button
                  type="button"
                  onClick={() => openPreview(img)}
                  aria-label={`View ${img.file_name}`}
                  className="block w-full text-left"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imgUrl}
                    alt={img.file_name}
                    loading="lazy"
                    className="h-32 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                </button>
                <div
                  className="flex items-center justify-between gap-1.5 border-t px-2 py-1.5 text-[11px]"
                  style={{ borderColor: "var(--border)" }}
                >
                  <button
                    type="button"
                    onClick={() => openPreview(img)}
                    className="inline-flex min-w-0 flex-1 items-center gap-1 text-left font-medium"
                  >
                    <ImageIcon className="h-3 w-3 shrink-0" style={{ color: "var(--accent)" }} />
                    <span className="truncate">{img.file_name}</span>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <a
                      href={imgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${img.file_name} in new tab`}
                      title="Open in new tab"
                      className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded p-1.5 transition-colors hover:bg-[var(--surface)]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href={imgDownloadUrl}
                      download={img.file_name}
                      aria-label={`Download ${img.file_name}`}
                      title="Download image"
                      className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded p-1.5 transition-colors hover:bg-[var(--surface)]"
                      style={{ color: "var(--accent)" }}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PDF attachment chips */}
      {files.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-2">
          {files.map((doc) => {
            const url = doc.public_url!;
            const downloadUrl = buildDownloadUrl(url, doc.file_name) ?? url;
            return (
              <div
                key={doc.id}
                className="flex w-full min-w-0 max-w-full items-center gap-1.5 overflow-hidden rounded-lg border px-2.5 py-1.5 text-xs sm:inline-flex sm:w-auto sm:gap-2"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                }}
              >
                <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                <span className="min-w-0 flex-1 truncate font-medium sm:max-w-[180px] sm:flex-initial">
                  {doc.file_name}
                </span>
                <span className="shrink-0 font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                  {formatFileSize(doc.size_bytes)}
                </span>
                <button
                  type="button"
                  onClick={() => openPreview(doc)}
                  className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded px-2 py-1 font-medium transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--accent)" }}
                >
                  <Eye className="h-3.5 w-3.5" />
                  View
                </button>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${doc.file_name} in new tab`}
                  title="Open in new tab"
                  className="inline-flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded p-1.5 transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href={downloadUrl}
                  download={doc.file_name}
                  aria-label={`Download ${doc.file_name}`}
                  title="Download PDF"
                  className="inline-flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded p-1.5 transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--accent)" }}
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
              </div>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={previewOpen && Boolean(activeDoc)}
        onClose={() => setPreviewOpen(false)}
        title={activeDoc?.file_name ?? "Attachment Preview"}
        description={activeDoc ? formatFileSize(activeDoc.size_bytes) : undefined}
        maxWidthClass="max-w-4xl"
      >
        {activeDoc?.public_url && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <a
                href={activeDoc.public_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open in new tab
              </a>
              <a
                href={buildDownloadUrl(activeDoc.public_url, activeDoc.file_name) ?? activeDoc.public_url}
                download={activeDoc.file_name}
                className="btn-primary text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Download {activeIsImage ? "Image" : "PDF"}
              </a>
            </div>
            {activeIsImage ? (
              <div
                className="flex justify-center rounded-lg border p-2"
                style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeDoc.public_url}
                  alt={activeDoc.file_name}
                  className="max-h-[70vh] w-auto rounded object-contain"
                />
              </div>
            ) : (
              <iframe
                src={activePdfSrc}
                title={activeDoc.file_name}
                className="h-[68vh] w-full rounded-lg border"
                style={{ borderColor: "var(--border)" }}
              />
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
