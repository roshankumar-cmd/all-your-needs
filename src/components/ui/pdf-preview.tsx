"use client";

import { useState } from "react";
import { Download, ExternalLink, Eye, FileText, Image as ImageIcon, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { ModalDialog } from "@/components/ui/dialog";
import { isImageMimeType } from "@/lib/constants";
import { formatFileSize } from "@/lib/utils";
import type { DocumentAttachment } from "@/types/database";

function buildDownloadUrl(publicUrl: string, fileName: string): string {
  const separator = publicUrl.includes("?") ? "&" : "?";
  return `${publicUrl}${separator}download=${encodeURIComponent(fileName)}`;
}

export function AttachmentList({
  documents,
}: {
  documents: DocumentAttachment[] | undefined;
}) {
  const [activeDoc, setActiveDoc] = useState<DocumentAttachment | null>(null);
  const [imageZoom, setImageZoom] = useState(1);

  if (!documents || documents.length === 0) return null;

  const openPreview = (doc: DocumentAttachment) => {
    setImageZoom(1);
    setActiveDoc(doc);
  };

  const images = documents.filter((d) => isImageMimeType(d.mime_type) && d.public_url);
  const files = documents.filter((d) => !isImageMimeType(d.mime_type) && d.public_url);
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
            const imgDownloadUrl = buildDownloadUrl(imgUrl, img.file_name);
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
                      className="rounded p-1 transition-colors hover:bg-[var(--surface)]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href={imgDownloadUrl}
                      download={img.file_name}
                      aria-label={`Download ${img.file_name}`}
                      title="Download image"
                      className="rounded p-1 transition-colors hover:bg-[var(--surface)]"
                      style={{ color: "var(--accent)" }}
                    >
                      <Download className="h-3 w-3" />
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
            const downloadUrl = buildDownloadUrl(url, doc.file_name);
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
                  className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--accent)" }}
                >
                  <Eye className="h-3 w-3" />
                  View
                </button>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${doc.file_name} in new tab`}
                  title="Open in new tab"
                  className="shrink-0 rounded p-1 transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={downloadUrl}
                  download={doc.file_name}
                  aria-label={`Download ${doc.file_name}`}
                  title="Download PDF"
                  className="shrink-0 rounded p-1 transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--accent)" }}
                >
                  <Download className="h-3 w-3" />
                </a>
              </div>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={Boolean(activeDoc)}
        onClose={() => setActiveDoc(null)}
        title={activeDoc?.file_name ?? "Attachment Preview"}
        description={activeDoc ? formatFileSize(activeDoc.size_bytes) : undefined}
        maxWidthClass="max-w-4xl"
      >
        {activeDoc?.public_url && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {activeIsImage ? (
                <div
                  className="inline-flex items-center gap-1 rounded-lg border p-0.5"
                  style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
                >
                  <button
                    type="button"
                    onClick={() => setImageZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    disabled={imageZoom <= 0.5}
                    aria-label="Zoom out"
                    className="rounded p-1.5 transition-colors hover:bg-[var(--surface)] disabled:opacity-40"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[3.25rem] text-center font-mono text-[11px] font-medium">
                    {Math.round(imageZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setImageZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                    disabled={imageZoom >= 3}
                    aria-label="Zoom in"
                    className="rounded p-1.5 transition-colors hover:bg-[var(--surface)] disabled:opacity-40"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  {imageZoom !== 1 && (
                    <button
                      type="button"
                      onClick={() => setImageZoom(1)}
                      aria-label="Reset zoom"
                      className="rounded p-1.5 transition-colors hover:bg-[var(--surface)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <div />
              )}
              <div className="flex flex-wrap items-center gap-2">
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
                  href={buildDownloadUrl(activeDoc.public_url, activeDoc.file_name)}
                  download={activeDoc.file_name}
                  className="btn-primary text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {activeIsImage ? "Image" : "PDF"}
                </a>
              </div>
            </div>
            {activeIsImage ? (
              <div
                className="max-h-[70vh] overflow-auto rounded-lg border p-2"
                style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
              >
                <div className="flex min-h-full min-w-full items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeDoc.public_url}
                    alt={activeDoc.file_name}
                    onClick={() => setImageZoom((z) => (z === 1 ? 1.75 : 1))}
                    style={{
                      width: imageZoom === 1 ? "auto" : `${Math.round(imageZoom * 100)}%`,
                      maxWidth: imageZoom === 1 ? "100%" : "none",
                      maxHeight: imageZoom === 1 ? "66vh" : "none",
                    }}
                    className="cursor-zoom-in rounded object-contain"
                  />
                </div>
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
