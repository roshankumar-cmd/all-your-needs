"use client";

import { useState } from "react";
import { FileText, Image as ImageIcon, Loader2, Trash2, UploadCloud } from "lucide-react";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  ATTACHMENT_ACCEPT_ATTR,
  isImageMimeType,
  MAX_PDF_BYTES,
} from "@/lib/constants";
import { createClient } from "@/lib/supabase/client";
import { formatFileSize, sanitizeFileName } from "@/lib/utils";
import type { PendingFileMeta } from "@/types/database";

const ALLOWED_SET = new Set<string>(ALLOWED_ATTACHMENT_MIME_TYPES);

export function PdfUploader({
  userId,
  bucket,
  uploadedFiles,
  onChange,
}: {
  userId: string;
  bucket: "pending-docs" | "public-docs";
  uploadedFiles: PendingFileMeta[];
  onChange: (files: PendingFileMeta[]) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setError(null);
    setUploading(true);
    const supabase = createClient();
    const nextFiles: PendingFileMeta[] = [...uploadedFiles];

    try {
      for (const file of Array.from(fileList)) {
        if (!ALLOWED_SET.has(file.type)) {
          setError(
            `"${file.name}" skipped — only PDF, JPG, PNG, WebP, and GIF files are allowed.`
          );
          continue;
        }
        if (file.size > MAX_PDF_BYTES) {
          setError(`"${file.name}" exceeds the 20 MB limit.`);
          continue;
        }
        const safeName = sanitizeFileName(file.name, file.type);
        const path =
          bucket === "pending-docs"
            ? `${userId}/${Date.now()}-${safeName}`
            : `direct/${Date.now()}-${safeName}`;

        const { error: uploadErr } = await supabase.storage
          .from(bucket)
          .upload(path, file, {
            contentType: file.type,
            upsert: false,
          });

        if (uploadErr) {
          setError(`Upload failed for "${file.name}": ${uploadErr.message}`);
          continue;
        }

        nextFiles.push({
          bucket,
          storage_path: path,
          file_name: file.name,
          mime_type: file.type,
          size_bytes: file.size,
        });
      }
      onChange(nextFiles);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRemove = async (idx: number) => {
    const target = uploadedFiles[idx];
    const remaining = uploadedFiles.filter((_, i) => i !== idx);
    onChange(remaining);
    try {
      const supabase = createClient();
      await supabase.storage.from(target.bucket).remove([target.storage_path]);
    } catch {
      // Non-blocking cleanup
    }
  };

  return (
    <div className="space-y-2.5">
      <label
        className="block text-xs font-semibold tracking-wider uppercase"
        style={{ color: "var(--fg-muted)" }}
      >
        PDF &amp; Image Attachments (max 20 MB each)
      </label>

      <label
        className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors hover:bg-[var(--surface-muted)]"
        style={{ borderColor: "var(--border-strong)" }}
      >
        {uploading ? (
          <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--accent)" }} />
        ) : (
          <UploadCloud className="h-5 w-5" style={{ color: "var(--accent)" }} />
        )}
        <span className="mt-2 text-xs font-medium">
          {uploading ? "Uploading file(s)..." : "Click to upload PDF or image file(s)"}
        </span>
        <span className="mt-0.5 text-[11px]" style={{ color: "var(--fg-muted)" }}>
          PDF, JPG, PNG, WebP, or GIF ·{" "}
          {bucket === "pending-docs"
            ? "stored privately until approved"
            : "published directly"}
        </span>
        <input
          type="file"
          accept={ATTACHMENT_ACCEPT_ATTR}
          multiple
          disabled={uploading}
          onChange={handleFilePick}
          className="visually-hidden"
        />
      </label>

      {error && (
        <p role="alert" className="text-xs font-medium" style={{ color: "var(--status-danger)" }}>
          {error}
        </p>
      )}

      {uploadedFiles.length > 0 && (
        <ul className="space-y-1.5">
          {uploadedFiles.map((file, idx) => {
            const isImage = isImageMimeType(file.mime_type);
            return (
              <li
                key={file.storage_path}
                className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {isImage ? (
                    <ImageIcon className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
                  )}
                  <span className="truncate font-medium">{file.file_name}</span>
                  <span className="font-mono text-[11px]" style={{ color: "var(--fg-muted)" }}>
                    {formatFileSize(file.size_bytes)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  aria-label={`Remove ${file.file_name}`}
                  className="rounded p-1 hover:bg-[var(--surface)]"
                  style={{ color: "var(--status-danger)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
