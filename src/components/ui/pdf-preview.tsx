"use client";

import { useState } from "react";
import { Download, ExternalLink, Eye, FileText, Image as ImageIcon } from "lucide-react";
import { ModalDialog } from "@/components/ui/dialog";
import { isImageMimeType } from "@/lib/constants";
import { formatFileSize } from "@/lib/utils";
import type { DocumentAttachment } from "@/types/database";

export function AttachmentList({
  documents,
}: {
  documents: DocumentAttachment[] | undefined;
}) {
  const [activeDoc, setActiveDoc] = useState<DocumentAttachment | null>(null);

  if (!documents || documents.length === 0) return null;

  const images = documents.filter((d) => isImageMimeType(d.mime_type) && d.public_url);
  const files = documents.filter((d) => !isImageMimeType(d.mime_type) && d.public_url);
  const activeIsImage = isImageMimeType(activeDoc?.mime_type);

  return (
    <div className="mt-3 space-y-2.5">
      {/* Inline image thumbnails */}
      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {images.map((img) => (
            <button
              key={img.id}
              type="button"
              onClick={() => setActiveDoc(img)}
              className="group relative overflow-hidden rounded-lg border text-left transition-colors hover:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--surface-muted)",
                borderColor: "var(--border)",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.public_url}
                alt={img.file_name}
                loading="lazy"
                className="h-32 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
              />
              <div
                className="flex items-center justify-between gap-1.5 border-t px-2 py-1.5 text-[11px]"
                style={{ borderColor: "var(--border)" }}
              >
                <span className="inline-flex min-w-0 items-center gap-1 font-medium">
                  <ImageIcon className="h-3 w-3 shrink-0" style={{ color: "var(--accent)" }} />
                  <span className="truncate">{img.file_name}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px]" style={{ color: "var(--fg-muted)" }}>
                  {formatFileSize(img.size_bytes)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* PDF attachment chips */}
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((doc) => {
            const url = doc.public_url!;
            return (
              <div
                key={doc.id}
                className="inline-flex max-w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                }}
              >
                <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                <span className="max-w-[180px] truncate font-medium">{doc.file_name}</span>
                <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                  {formatFileSize(doc.size_bytes)}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveDoc(doc)}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--accent)" }}
                >
                  <Eye className="h-3 w-3" />
                  View
                </button>
                <a
                  href={url}
                  download={doc.file_name}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Download ${doc.file_name}`}
                  className="rounded p-1 transition-colors hover:bg-[var(--surface)]"
                  style={{ color: "var(--fg-muted)" }}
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
                href={activeDoc.public_url}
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
                src={activeDoc.public_url}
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
