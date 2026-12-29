"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, FileText, Image as ImageIcon, Loader2, Trash2, UploadCloud } from "lucide-react";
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
const MAX_IMAGE_DIM = 1600;
const IMAGE_QUALITY = 0.82;
const MAX_RAW_IMAGE_BYTES = 50 * 1024 * 1024; // 50 MB pre-compression safety cap

export async function verifyMagicBytes(file: File): Promise<boolean> {
  try {
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (header.length < 4) return false;

    switch (file.type) {
      case "application/pdf":
        // %PDF-
        return (
          header[0] === 0x25 &&
          header[1] === 0x50 &&
          header[2] === 0x44 &&
          header[3] === 0x46 &&
          header[4] === 0x2d
        );
      case "image/jpeg":
        // FF D8 FF
        return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      case "image/png":
        // 89 50 4E 47 0D 0A 1A 0A
        return (
          header.length >= 8 &&
          header[0] === 0x89 &&
          header[1] === 0x50 &&
          header[2] === 0x4e &&
          header[3] === 0x47 &&
          header[4] === 0x0d &&
          header[5] === 0x0a &&
          header[6] === 0x1a &&
          header[7] === 0x0a
        );
      case "image/gif":
        // GIF87a or GIF89a
        return (
          header.length >= 6 &&
          header[0] === 0x47 &&
          header[1] === 0x49 &&
          header[2] === 0x46 &&
          header[3] === 0x38 &&
          (header[4] === 0x37 || header[4] === 0x39) &&
          header[5] === 0x61
        );
      case "image/webp":
        // RIFF....WEBP
        return (
          header.length >= 12 &&
          header[0] === 0x52 &&
          header[1] === 0x49 &&
          header[2] === 0x46 &&
          header[3] === 0x46 &&
          header[8] === 0x57 &&
          header[9] === 0x45 &&
          header[10] === 0x42 &&
          header[11] === 0x50
        );
      default:
        return false;
    }
  } catch {
    return false;
  }
}

export async function compressImageIfNeeded(file: File): Promise<File> {
  // Skip PDFs, animated GIFs, and already-small images (< 200 KB)
  if (
    file.type === "application/pdf" ||
    file.type === "image/gif" ||
    file.size < 200 * 1024 ||
    typeof window === "undefined"
  ) {
    return file;
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl!;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return file;

    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for best mobile payload size, fallback to JPEG
    const targetMime =
      file.type === "image/png" || file.type === "image/webp" ? "image/webp" : "image/jpeg";

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, IMAGE_QUALITY)
    );
    if (!blob || blob.size >= file.size) {
      return file;
    }

    const ext = targetMime === "image/webp" ? ".webp" : ".jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}${ext}`, { type: targetMime });
  } catch {
    return file;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function PdfUploader({
  userId,
  bucket,
  uploadedFiles,
  onChange,
  onUploadingChange,
}: {
  userId: string;
  bucket: "pending-docs" | "public-docs";
  uploadedFiles: PendingFileMeta[];
  onChange: (files: PendingFileMeta[]) => void;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Track files uploaded during this editor session so removing a pre-saved draft file
  // doesn't immediately destroy storage before the user clicks Save.
  const sessionPathsRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const uploadGenRef = useRef(0);
  const uploadingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      uploadGenRef.current += 1;
    };
  }, []);

  const setUploadingState = (next: boolean) => {
    if (!mountedRef.current) return;
    setUploading(next);
    onUploadingChange?.(next);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0 || uploadingRef.current) return;

    const gen = ++uploadGenRef.current;
    const isStale = () => !mountedRef.current || uploadGenRef.current !== gen;

    uploadingRef.current = true;
    setError(null);
    setUploadingState(true);
    const supabase = createClient();
    const nextFiles: PendingFileMeta[] = [...uploadedFiles];
    const batchUploadedPaths: string[] = [];
    const errors: string[] = [];
    const cleanupBatchUploads = (extraPath?: string) => {
      const toRemove = extraPath ? [...batchUploadedPaths, extraPath] : [...batchUploadedPaths];
      if (toRemove.length > 0) {
        void supabase.storage.from(bucket).remove(toRemove).catch(() => {});
        for (const p of toRemove) sessionPathsRef.current.delete(p);
      }
    };

    try {
      for (const rawFile of Array.from(fileList)) {
        if (isStale()) {
          cleanupBatchUploads();
          return;
        }
        if (!ALLOWED_SET.has(rawFile.type)) {
          errors.push(
            `"${rawFile.name}" skipped — only PDF, JPG, PNG, WebP, and GIF files are allowed.`
          );
          continue;
        }
        const isUncompressedType =
          rawFile.type === "application/pdf" || rawFile.type === "image/gif";
        if (isUncompressedType && rawFile.size > MAX_PDF_BYTES) {
          errors.push(`"${rawFile.name}" exceeds the 20 MB limit.`);
          continue;
        }
        if (!isUncompressedType && rawFile.size > MAX_RAW_IMAGE_BYTES) {
          errors.push(`"${rawFile.name}" exceeds the 50 MB raw image limit.`);
          continue;
        }
        const validSignature = await verifyMagicBytes(rawFile);
        if (isStale()) {
          cleanupBatchUploads();
          return;
        }
        if (!validSignature) {
          errors.push(
            `"${rawFile.name}" skipped — file contents do not match its declared format.`
          );
          continue;
        }

        const file = await compressImageIfNeeded(rawFile);
        if (isStale()) {
          cleanupBatchUploads();
          return;
        }
        if (file.size > MAX_PDF_BYTES) {
          errors.push(`"${file.name}" exceeds the 20 MB limit.`);
          continue;
        }

        const safeName = sanitizeFileName(file.name, file.type);
        const uniquePrefix =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const path = `${userId}/${uniquePrefix}-${safeName}`;

        const { error: uploadErr } = await supabase.storage
          .from(bucket)
          .upload(path, file, {
            contentType: file.type,
            upsert: false,
          });

        if (isStale()) {
          cleanupBatchUploads(!uploadErr ? path : undefined);
          return;
        }

        if (uploadErr) {
          errors.push(`Upload failed for "${file.name}": ${uploadErr.message}`);
          continue;
        }

        batchUploadedPaths.push(path);
        sessionPathsRef.current.add(path);
        nextFiles.push({
          bucket,
          storage_path: path,
          file_name: file.name,
          mime_type: file.type,
          size_bytes: file.size,
        });
      }
      if (isStale()) {
        cleanupBatchUploads();
        return;
      }
      if (errors.length > 0) {
        setError(errors.join(" "));
      }
      onChange(nextFiles);
    } catch {
      if (!isStale()) {
        setError("Network error while uploading files. Please try again.");
      }
    } finally {
      uploadingRef.current = false;
      if (!isStale()) {
        setUploadingState(false);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemove = async (idx: number) => {
    if (uploading) return;
    const target = uploadedFiles[idx];
    const remaining = uploadedFiles.filter((_, i) => i !== idx);
    onChange(remaining);
    // Only immediately delete files uploaded in this unsaved session;
    // previously saved draft attachments are cleaned up on save/delete.
    if (sessionPathsRef.current.has(target.storage_path)) {
      sessionPathsRef.current.delete(target.storage_path);
      try {
        const supabase = createClient();
        await supabase.storage.from(target.bucket).remove([target.storage_path]);
      } catch {
        // Non-blocking cleanup
      }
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

      <input
        ref={fileInputRef}
        type="file"
        accept={ATTACHMENT_ACCEPT_ATTR}
        multiple
        disabled={uploading}
        onChange={handleFilePick}
        tabIndex={-1}
        className="hidden"
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
        className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-70"
        style={{ borderColor: "var(--border-strong)" }}
      >
        {uploading ? (
          <Loader2 className="h-5 w-5 animate-spin" style={{ color: "var(--accent)" }} />
        ) : (
          <UploadCloud className="h-5 w-5" style={{ color: "var(--accent)" }} />
        )}
        <span className="mt-2 text-xs font-medium">
          {uploading ? "Optimizing & uploading file(s)..." : "Click to upload PDF or image file(s)"}
        </span>
        <span className="mt-0.5 text-[11px]" style={{ color: "var(--fg-muted)" }}>
          PDF, JPG, PNG, WebP, or GIF (images auto-resized for fast mobile viewing) ·{" "}
          {bucket === "pending-docs"
            ? "staged privately until published"
            : "published directly"}
        </span>
      </button>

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
                className="flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border px-3 py-2 text-xs"
                style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  {isImage ? (
                    <ImageIcon className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0" style={{ color: "var(--accent)" }} />
                  )}
                  <span title={file.file_name} className="min-w-0 flex-1 truncate font-medium">
                    {file.file_name}
                  </span>
                  <span
                    className="shrink-0 font-mono text-[11px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {formatFileSize(file.size_bytes)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {file.bucket === "pending-docs" && (
                    <a
                      href={`/api/admin/pending-pdf?path=${encodeURIComponent(file.storage_path)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Preview ${file.file_name}`}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium hover:bg-[var(--surface)]"
                      style={{ color: "var(--accent)" }}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Preview</span>
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => handleRemove(idx)}
                    aria-label={`Remove ${file.file_name}`}
                    className="shrink-0 rounded p-1 hover:bg-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-40"
                    style={{ color: "var(--status-danger)" }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
