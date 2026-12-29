"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  Check,
  ExternalLink,
  ImagePlus,
  Mail,
  MailOpen,
  Pencil,
  Plus,
  QrCode,
  Save,
  Trash2,
  UserCircle2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { compressImageIfNeeded, verifyMagicBytes } from "@/components/admin/pdf-uploader";
import {
  deleteContactMessageAction,
  deleteTeamMemberAction,
  markContactMessageReadAction,
  toggleSupportEnabledAction,
  updateAboutSettingsAction,
  updateContactSettingsAction,
  updateSupportSettingsAction,
  upsertTeamMemberAction,
} from "@/lib/actions/site";
import { createClient } from "@/lib/supabase/client";
import { formatShortDate, sanitizeFileName } from "@/lib/utils";
import type { ContactMessage, SiteSettings, TeamMember } from "@/types/database";

const ALLOWED_PHOTO_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_TEAM_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB (direct browser upload)
const MAX_RAW_PHOTO_BYTES = 25 * 1024 * 1024; // 25 MB pre-compression safety cap

type ActiveTab = "about" | "contact" | "support" | "messages";

interface MemberFormState {
  id: string | null;
  full_name: string;
  role_title: string;
  branch_label: string;
  bio: string;
  photo_path: string | null;
  photo_url: string | null;
  is_creator: boolean;
  email: string;
  github_url: string;
  linkedin_url: string;
  instagram_url: string;
  sort_order: number;
  is_visible: boolean;
}

const EMPTY_MEMBER: MemberFormState = {
  id: null,
  full_name: "",
  role_title: "Contributor",
  branch_label: "",
  bio: "",
  photo_path: null,
  photo_url: null,
  is_creator: false,
  email: "",
  github_url: "",
  linkedin_url: "",
  instagram_url: "",
  sort_order: 1,
  is_visible: true,
};

export function SiteManager({
  initialSettings,
  initialTeam,
  initialMessages,
  totalMessageCount,
  totalUnreadCount,
}: {
  initialSettings: SiteSettings;
  initialTeam: TeamMember[];
  initialMessages: ContactMessage[];
  totalMessageCount?: number;
  totalUnreadCount?: number;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<ActiveTab>("about");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Site settings state
  const [tagline, setTagline] = useState(initialSettings.about_tagline);
  const [story, setStory] = useState(initialSettings.about_story);
  const [contactEmail, setContactEmail] = useState(initialSettings.contact_email ?? "");
  const [contactPhone, setContactPhone] = useState(initialSettings.contact_phone ?? "");
  const [contactLocation, setContactLocation] = useState(initialSettings.contact_location ?? "");
  const [responseHours, setResponseHours] = useState(initialSettings.response_hours ?? "");
  const [githubUrl, setGithubUrl] = useState(initialSettings.github_url ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(initialSettings.linkedin_url ?? "");
  const [instagramUrl, setInstagramUrl] = useState(initialSettings.instagram_url ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(initialSettings.website_url ?? "");

  // Support (UPI) state
  const [supportEnabled, setSupportEnabled] = useState(
    initialSettings.support_enabled ?? true
  );
  const [supportAccountName, setSupportAccountName] = useState(
    initialSettings.support_account_name ?? ""
  );
  const [supportUpiId, setSupportUpiId] = useState(initialSettings.support_upi_id ?? "");
  const [supportQrPath, setSupportQrPath] = useState<string | null>(
    initialSettings.support_qr_path
  );
  const [supportQrUrl, setSupportQrUrl] = useState<string | null>(
    initialSettings.support_qr_url
  );
  const [uploadingQr, setUploadingQr] = useState(false);
  const qrInputRef = useRef<HTMLInputElement>(null);
  const uploadingQrRef = useRef(false);
  const qrUploadGenRef = useRef(0);

  // Team member form state
  const [memberOpen, setMemberOpen] = useState(false);
  const [memberForm, setMemberForm] = useState<MemberFormState>(EMPTY_MEMBER);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadingPhotoRef = useRef(false);
  const photoUploadGenRef = useRef(0);
  const actionBusyRef = useRef(false);
  const mountedRef = useRef(true);
  const pendingSyncRef = useRef<
    | { section: "about"; tagline: string; story: string }
    | {
        section: "contact";
        contactEmail: string;
        contactPhone: string;
        contactLocation: string;
        responseHours: string;
        githubUrl: string;
        linkedinUrl: string;
        instagramUrl: string;
        websiteUrl: string;
      }
    | {
        section: "support";
        supportEnabled: boolean;
        supportAccountName: string;
        supportUpiId: string;
        supportQrPath: string | null;
        supportQrUrl: string | null;
      }
    | { section: "support_toggle"; supportEnabled: boolean }
    | null
  >(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      qrUploadGenRef.current += 1;
      photoUploadGenRef.current += 1;
    };
  }, []);

  // Only synchronize fields that match the submitted snapshot so a delayed
  // router.refresh() never wipes edits or QR uploads started right after saving.
  useEffect(() => {
    const pending = pendingSyncRef.current;
    if (!pending) return;
    pendingSyncRef.current = null;
    if (pending.section === "about") {
      setTagline((prev) => (prev === pending.tagline ? initialSettings.about_tagline : prev));
      setStory((prev) => (prev === pending.story ? initialSettings.about_story : prev));
    } else if (pending.section === "contact") {
      setContactEmail((prev) => (prev === pending.contactEmail ? initialSettings.contact_email ?? "" : prev));
      setContactPhone((prev) => (prev === pending.contactPhone ? initialSettings.contact_phone ?? "" : prev));
      setContactLocation((prev) => (prev === pending.contactLocation ? initialSettings.contact_location ?? "" : prev));
      setResponseHours((prev) => (prev === pending.responseHours ? initialSettings.response_hours ?? "" : prev));
      setGithubUrl((prev) => (prev === pending.githubUrl ? initialSettings.github_url ?? "" : prev));
      setLinkedinUrl((prev) => (prev === pending.linkedinUrl ? initialSettings.linkedin_url ?? "" : prev));
      setInstagramUrl((prev) => (prev === pending.instagramUrl ? initialSettings.instagram_url ?? "" : prev));
      setWebsiteUrl((prev) => (prev === pending.websiteUrl ? initialSettings.website_url ?? "" : prev));
    } else if (pending.section === "support") {
      setSupportEnabled((prev) => (prev === pending.supportEnabled ? initialSettings.support_enabled ?? true : prev));
      setSupportAccountName((prev) => (prev === pending.supportAccountName ? initialSettings.support_account_name ?? "" : prev));
      setSupportUpiId((prev) => (prev === pending.supportUpiId ? initialSettings.support_upi_id ?? "" : prev));
      setSupportQrPath((prev) => (prev === pending.supportQrPath ? initialSettings.support_qr_path : prev));
      setSupportQrUrl((prev) => (prev === pending.supportQrUrl ? initialSettings.support_qr_url : prev));
    } else if (pending.section === "support_toggle") {
      setSupportEnabled((prev) => (prev === pending.supportEnabled ? initialSettings.support_enabled ?? true : prev));
    }
  }, [initialSettings]);

  const unreadCount =
    totalUnreadCount ?? initialMessages.filter((m) => !m.is_read).length;
  const resolvedTotalMessages = totalMessageCount ?? initialMessages.length;

  const saveAboutSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    const snapshot = { tagline, story };
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await updateAboutSettingsAction({
          about_tagline: snapshot.tagline,
          about_story: snapshot.story,
        });
        setFeedback(res);
        if (res.ok) {
          pendingSyncRef.current = { section: "about", ...snapshot };
          router.refresh();
        }
      } catch {
        setFeedback({ ok: false, message: "Network error while saving About details. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  const saveContactSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    const snapshot = {
      contactEmail,
      contactPhone,
      contactLocation,
      responseHours,
      githubUrl,
      linkedinUrl,
      instagramUrl,
      websiteUrl,
    };
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await updateContactSettingsAction({
          contact_email: snapshot.contactEmail,
          contact_phone: snapshot.contactPhone,
          contact_location: snapshot.contactLocation,
          response_hours: snapshot.responseHours,
          github_url: snapshot.githubUrl,
          linkedin_url: snapshot.linkedinUrl,
          instagram_url: snapshot.instagramUrl,
          website_url: snapshot.websiteUrl,
        });
        setFeedback(res);
        if (res.ok) {
          pendingSyncRef.current = { section: "contact", ...snapshot };
          router.refresh();
        }
      } catch {
        setFeedback({ ok: false, message: "Network error while saving Contact details. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  const handleQrUpload = async (rawFile: File | undefined) => {
    if (!rawFile || uploadingQrRef.current || actionBusyRef.current) return;
    setFeedback(null);
    if (!ALLOWED_PHOTO_TYPES.has(rawFile.type)) {
      setFeedback({
        ok: false,
        message: "Only JPEG, PNG, WebP, or GIF images are allowed.",
      });
      if (qrInputRef.current) qrInputRef.current.value = "";
      return;
    }
    if (rawFile.size > MAX_RAW_PHOTO_BYTES) {
      setFeedback({
        ok: false,
        message: "QR image exceeds the 25 MB raw image limit.",
      });
      if (qrInputRef.current) qrInputRef.current.value = "";
      return;
    }

    const gen = ++qrUploadGenRef.current;
    uploadingQrRef.current = true;
    setUploadingQr(true);
    try {
      const validMagic = await verifyMagicBytes(rawFile);
      if (qrUploadGenRef.current !== gen) return;
      if (!validMagic) {
        setFeedback({
          ok: false,
          message: "QR image contents do not match its declared image format.",
        });
        return;
      }
      const file = await compressImageIfNeeded(rawFile);
      if (qrUploadGenRef.current !== gen) return;
      if (file.size > MAX_TEAM_PHOTO_BYTES) {
        setFeedback({
          ok: false,
          message: "QR image must be 10 MB or smaller.",
        });
        return;
      }

      const supabase = createClient();
      const safeName = sanitizeFileName(file.name, file.type);
      const uniqueId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const path = `site/support/${uniqueId}-${safeName}`;

      const { error } = await supabase.storage
        .from("public-docs")
        .upload(path, file, {
          contentType: file.type,
          upsert: false,
        });

      if (!mountedRef.current || qrUploadGenRef.current !== gen) {
        if (!error) {
          void supabase.storage.from("public-docs").remove([path]).catch(() => {});
        }
        return;
      }

      if (error) {
        setFeedback({ ok: false, message: `Upload failed: ${error.message}` });
        return;
      }

      const { data: pub } = supabase.storage.from("public-docs").getPublicUrl(path);
      setSupportQrPath(path);
      setSupportQrUrl(pub.publicUrl);
      setFeedback({
        ok: true,
        message: "QR image uploaded directly to storage. Click Save Support Details to publish it.",
      });
    } catch {
      if (mountedRef.current && qrUploadGenRef.current === gen) {
        setFeedback({ ok: false, message: "Network error while uploading QR image. Please try again." });
      }
    } finally {
      uploadingQrRef.current = false;
      if (mountedRef.current) {
        setUploadingQr(false);
        if (qrInputRef.current) qrInputRef.current.value = "";
      }
    }
  };

  const saveSupportSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusyRef.current || uploadingQrRef.current) return;
    actionBusyRef.current = true;
    const snapshot = {
      supportEnabled,
      supportAccountName,
      supportUpiId,
      supportQrPath,
      supportQrUrl,
    };
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await updateSupportSettingsAction({
          support_enabled: snapshot.supportEnabled,
          support_account_name: snapshot.supportAccountName,
          support_upi_id: snapshot.supportUpiId,
          support_qr_path: snapshot.supportQrPath,
          support_qr_url: snapshot.supportQrUrl,
        });
        setFeedback(res);
        if (res.ok) {
          pendingSyncRef.current = { section: "support", ...snapshot };
          router.refresh();
        }
      } catch {
        setFeedback({ ok: false, message: "Network error while saving support details. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  const toggleSupportEnabled = () => {
    if (actionBusyRef.current || uploadingQrRef.current) return;
    actionBusyRef.current = true;
    const next = !supportEnabled;
    setSupportEnabled(next);
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await toggleSupportEnabledAction(next);
        if (!res.ok) setSupportEnabled(!next);
        setFeedback(res);
        if (res.ok) {
          pendingSyncRef.current = { section: "support_toggle", supportEnabled: next };
          router.refresh();
        }
      } catch {
        setSupportEnabled(!next);
        setFeedback({ ok: false, message: "Network error while updating visibility. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  const openNewMember = () => {
    if (uploadingPhotoRef.current || actionBusyRef.current) return;
    photoUploadGenRef.current += 1;
    setFeedback(null);
    setMemberForm({
      ...EMPTY_MEMBER,
      sort_order: initialTeam.length,
    });
    setMemberOpen(true);
  };

  const openEditMember = (m: TeamMember) => {
    if (uploadingPhotoRef.current || actionBusyRef.current) return;
    photoUploadGenRef.current += 1;
    setFeedback(null);
    setMemberForm({
      id: m.id,
      full_name: m.full_name,
      role_title: m.role_title,
      branch_label: m.branch_label ?? "",
      bio: m.bio ?? "",
      photo_path: m.photo_path,
      photo_url: m.photo_url,
      is_creator: m.is_creator,
      email: m.email ?? "",
      github_url: m.github_url ?? "",
      linkedin_url: m.linkedin_url ?? "",
      instagram_url: m.instagram_url ?? "",
      sort_order: m.sort_order,
      is_visible: m.is_visible,
    });
    setMemberOpen(true);
  };

  const handlePhotoUpload = async (rawFile: File | undefined) => {
    if (!rawFile || uploadingPhotoRef.current || actionBusyRef.current) return;
    setFeedback(null);
    if (!ALLOWED_PHOTO_TYPES.has(rawFile.type)) {
      setFeedback({
        ok: false,
        message: "Only JPEG, PNG, WebP, or GIF images are allowed.",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (rawFile.size > MAX_RAW_PHOTO_BYTES) {
      setFeedback({
        ok: false,
        message: "Photo exceeds the 25 MB raw image limit.",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const gen = ++photoUploadGenRef.current;
    uploadingPhotoRef.current = true;
    setUploadingPhoto(true);
    try {
      const validMagic = await verifyMagicBytes(rawFile);
      if (photoUploadGenRef.current !== gen) return;
      if (!validMagic) {
        setFeedback({
          ok: false,
          message: "Photo contents do not match its declared image format.",
        });
        return;
      }
      const file = await compressImageIfNeeded(rawFile);
      if (photoUploadGenRef.current !== gen) return;
      if (file.size > MAX_TEAM_PHOTO_BYTES) {
        setFeedback({
          ok: false,
          message: "Photo must be 10 MB or smaller.",
        });
        return;
      }

      const supabase = createClient();
      const safeName = sanitizeFileName(file.name, file.type);
      const uniqueId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const path = `site/team/${uniqueId}-${safeName}`;

      const { error } = await supabase.storage
        .from("public-docs")
        .upload(path, file, {
          contentType: file.type,
          upsert: false,
        });

      if (!mountedRef.current || photoUploadGenRef.current !== gen) {
        if (!error) {
          void supabase.storage.from("public-docs").remove([path]).catch(() => {});
        }
        return;
      }

      if (error) {
        setFeedback({ ok: false, message: `Upload failed: ${error.message}` });
        return;
      }

      const { data: pub } = supabase.storage.from("public-docs").getPublicUrl(path);
      setMemberForm((prev) => ({
        ...prev,
        photo_path: path,
        photo_url: pub.publicUrl,
      }));
      setFeedback({
        ok: true,
        message: "Photo uploaded directly to storage. Click Save Member to publish it.",
      });
    } catch {
      if (mountedRef.current && photoUploadGenRef.current === gen) {
        setFeedback({ ok: false, message: "Network error while uploading photo. Please try again." });
      }
    } finally {
      uploadingPhotoRef.current = false;
      if (mountedRef.current) {
        setUploadingPhoto(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    }
  };

  const saveMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusyRef.current || uploadingPhotoRef.current) return;
    actionBusyRef.current = true;
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await upsertTeamMemberAction(memberForm);
        setFeedback(res);
        if (res.ok) {
          setMemberOpen(false);
          router.refresh();
        }
      } catch {
        setFeedback({ ok: false, message: "Network error while saving team member. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  const removeMember = (m: TeamMember) => {
    if (actionBusyRef.current || uploadingPhotoRef.current) return;
    if (!confirm(`Remove "${m.full_name}" from the About page?`)) return;
    actionBusyRef.current = true;
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await deleteTeamMemberAction(m.id);
        setFeedback(res);
        if (res.ok) router.refresh();
      } catch {
        setFeedback({ ok: false, message: "Network error while removing team member. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  const toggleRead = (m: ContactMessage) => {
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await markContactMessageReadAction(m.id, !m.is_read);
        setFeedback(res);
        if (res.ok) router.refresh();
      } catch {
        setFeedback({ ok: false, message: "Network error while updating message status. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  const removeMessage = (m: ContactMessage) => {
    if (actionBusyRef.current) return;
    if (!confirm(`Delete message from "${m.sender_name}"?`)) return;
    actionBusyRef.current = true;
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await deleteContactMessageAction(m.id);
        setFeedback(res);
        if (res.ok) router.refresh();
      } catch {
        setFeedback({ ok: false, message: "Network error while deleting message. Please try again." });
      } finally {
        actionBusyRef.current = false;
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p
            className="font-mono text-xs font-medium tracking-wider uppercase"
            style={{ color: "var(--accent)" }}
          >
            Site Pages
          </p>
          <h1 className="mt-1 text-3xl font-semibold">Site &amp; Support</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
            Manage About &amp; team photos, Contact details, Support UPI QR &amp; ID, and student messages.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/about" target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs">
            View About
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
          <Link href="/contact" target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs">
            View Contact
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
          <Link href="/support" target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs">
            View Support
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Section switcher */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: "about", label: "About & Photos" },
            { key: "contact", label: "Contact Details" },
            { key: "support", label: "Support (UPI)" },
            {
              key: "messages",
              label: "Messages",
              badge: unreadCount > 0 ? unreadCount : undefined,
            },
          ] as { key: ActiveTab; label: string; badge?: number }[]
        ).map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                setFeedback(null);
              }}
              className="inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors"
              style={{
                backgroundColor: active ? "var(--accent)" : "var(--surface)",
                borderColor: active ? "var(--accent)" : "var(--border)",
                color: active ? "var(--accent-fg)" : "var(--fg-muted)",
              }}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <Badge tone="warn" className="font-mono">
                  {item.badge}
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className="rounded-lg border px-3.5 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: feedback.ok
              ? "var(--status-success-bg)"
              : "var(--status-danger-bg)",
            borderColor: feedback.ok
              ? "color-mix(in srgb, var(--status-success) 30%, transparent)"
              : "color-mix(in srgb, var(--status-danger) 30%, transparent)",
            color: feedback.ok ? "var(--status-success)" : "var(--status-danger)",
          }}
        >
          {feedback.message}
        </div>
      )}

      {/* TAB 1: About & Team Photos */}
      {tab === "about" && (
        <div className="space-y-6">
          <form onSubmit={saveAboutSettings} className="surface-card space-y-4 p-6">
            <h2 className="text-xl font-semibold">About Page Intro</h2>
            <div>
              <label htmlFor="about-tagline" className="field-label">
                Heading / Tagline *
              </label>
              <input
                id="about-tagline"
                type="text"
                required
                maxLength={180}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="about-story" className="field-label">
                About Description *
              </label>
              <textarea
                id="about-story"
                required
                rows={4}
                maxLength={3000}
                value={story}
                onChange={(e) => setStory(e.target.value)}
                className="field-input resize-y"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={isPending} className="btn-primary text-xs">
                <Save className="h-3.5 w-3.5" />
                {isPending ? "Saving..." : "Save Intro"}
              </button>
            </div>
          </form>

          {/* Team Members & Photos */}
          <div className="surface-card p-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-xl font-semibold">You &amp; Team Members</h2>
                <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
                  Add yourself (marked as Creator / Lead) and any other contributors with photos and bios.
                </p>
              </div>
              <button
                type="button"
                disabled={isPending || uploadingPhoto}
                onClick={openNewMember}
                className="btn-primary shrink-0 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Person
              </button>
            </div>

            {memberOpen && (
              <form
                onSubmit={saveMember}
                className="mt-5 space-y-4 rounded-lg border p-5"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border-strong)",
                }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    {memberForm.id ? "Edit Person" : "Add Person"}
                  </h3>
                  <button
                    type="button"
                    disabled={isPending || uploadingPhoto}
                    onClick={() => {
                      if (actionBusyRef.current || uploadingPhotoRef.current) return;
                      photoUploadGenRef.current += 1;
                      setMemberOpen(false);
                      setFeedback(null);
                    }}
                    aria-label="Close form"
                    className="rounded-md p-1 hover:bg-[var(--surface)] disabled:opacity-40"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Photo upload */}
                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                  {memberForm.photo_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={memberForm.photo_url}
                      alt={memberForm.full_name || "Preview"}
                      className="h-24 w-24 rounded-xl border object-cover object-top"
                      style={{ borderColor: "var(--border)" }}
                    />
                  ) : (
                    <div
                      className="flex h-24 w-24 items-center justify-center rounded-xl border"
                      style={{
                        backgroundColor: "var(--surface)",
                        borderColor: "var(--border)",
                        color: "var(--fg-muted)",
                      }}
                    >
                      <UserCircle2 className="h-10 w-10" />
                    </div>
                  )}
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="sr-only"
                        onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        disabled={isPending || uploadingPhoto}
                        onClick={() => fileInputRef.current?.click()}
                        className="btn-secondary text-xs"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        {uploadingPhoto
                          ? "Uploading..."
                          : memberForm.photo_url
                          ? "Change Photo"
                          : "Upload Photo"}
                      </button>
                      {memberForm.photo_url && (
                        <button
                          type="button"
                          disabled={isPending || uploadingPhoto}
                          onClick={() => {
                            if (actionBusyRef.current || uploadingPhotoRef.current) return;
                            photoUploadGenRef.current += 1;
                            setMemberForm((prev) => ({
                              ...prev,
                              photo_path: null,
                              photo_url: null,
                            }));
                          }}
                          className="btn-secondary text-xs"
                          style={{ color: "var(--status-danger)" }}
                        >
                          Remove Photo
                        </button>
                      )}
                    </div>
                    <p className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
                      JPEG, PNG, WebP, or GIF · max 10 MB (direct upload). Square or portrait photos look best.
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="member-name" className="field-label">
                      Full Name *
                    </label>
                    <input
                      id="member-name"
                      type="text"
                      required
                      maxLength={120}
                      value={memberForm.full_name}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, full_name: e.target.value }))
                      }
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="member-role" className="field-label">
                      Role Title *
                    </label>
                    <input
                      id="member-role"
                      type="text"
                      required
                      maxLength={100}
                      placeholder="e.g. Creator & Main Admin"
                      value={memberForm.role_title}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, role_title: e.target.value }))
                      }
                      className="field-input"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="member-branch" className="field-label">
                      Branch / Batch
                    </label>
                    <input
                      id="member-branch"
                      type="text"
                      maxLength={60}
                      placeholder="e.g. B.Tech CSE"
                      value={memberForm.branch_label}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, branch_label: e.target.value }))
                      }
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="member-email" className="field-label">
                      Email (optional)
                    </label>
                    <input
                      id="member-email"
                      type="email"
                      maxLength={160}
                      value={memberForm.email}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, email: e.target.value }))
                      }
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="member-order" className="field-label">
                      Display Order
                    </label>
                    <input
                      id="member-order"
                      type="number"
                      min={0}
                      max={999}
                      value={memberForm.sort_order}
                      onChange={(e) =>
                        setMemberForm((prev) => ({
                          ...prev,
                          sort_order: Number(e.target.value) || 0,
                        }))
                      }
                      className="field-input"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="member-bio" className="field-label">
                    Short Bio
                  </label>
                  <textarea
                    id="member-bio"
                    rows={3}
                    maxLength={1000}
                    placeholder="Write a short introduction..."
                    value={memberForm.bio}
                    onChange={(e) =>
                      setMemberForm((prev) => ({ ...prev, bio: e.target.value }))
                    }
                    className="field-input resize-y"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="member-github" className="field-label">
                      GitHub URL
                    </label>
                    <input
                      id="member-github"
                      type="url"
                      placeholder="https://github.com/..."
                      value={memberForm.github_url}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, github_url: e.target.value }))
                      }
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="member-linkedin" className="field-label">
                      LinkedIn URL
                    </label>
                    <input
                      id="member-linkedin"
                      type="url"
                      placeholder="https://linkedin.com/in/..."
                      value={memberForm.linkedin_url}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, linkedin_url: e.target.value }))
                      }
                      className="field-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="member-instagram" className="field-label">
                      Instagram URL
                    </label>
                    <input
                      id="member-instagram"
                      type="url"
                      placeholder="https://instagram.com/..."
                      value={memberForm.instagram_url}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, instagram_url: e.target.value }))
                      }
                      className="field-input"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={memberForm.is_creator}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, is_creator: e.target.checked }))
                      }
                    />
                    Feature as Creator / Project Lead
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={memberForm.is_visible}
                      onChange={(e) =>
                        setMemberForm((prev) => ({ ...prev, is_visible: e.target.checked }))
                      }
                    />
                    Visible on public About page
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={isPending || uploadingPhoto}
                    onClick={() => {
                      if (actionBusyRef.current || uploadingPhotoRef.current) return;
                      photoUploadGenRef.current += 1;
                      setMemberOpen(false);
                      setFeedback(null);
                    }}
                    className="btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending || uploadingPhoto}
                    className="btn-primary text-xs"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {isPending ? "Saving..." : "Save Member"}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-5 divide-y divide-[var(--border)]" style={{ borderColor: "var(--border)" }}>
              {initialTeam.length === 0 ? (
                <p className="py-6 text-center text-sm" style={{ color: "var(--fg-muted)" }}>
                  No team members added yet. Click &quot;Add Person&quot; to add yourself and others.
                </p>
              ) : (
                initialTeam.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="flex items-center gap-3.5">
                      {m.photo_url ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={m.photo_url}
                          alt={m.full_name}
                          className="h-14 w-14 shrink-0 rounded-lg border object-cover object-top"
                          style={{ borderColor: "var(--border)" }}
                        />
                      ) : (
                        <div
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border font-serif text-lg font-semibold"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            borderColor: "var(--accent-border)",
                            color: "var(--accent)",
                          }}
                        >
                          {m.full_name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{m.full_name}</span>
                          {m.is_creator && <Badge tone="accent">Creator</Badge>}
                          {!m.is_visible && <Badge tone="neutral">Hidden</Badge>}
                        </div>
                        <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                          {m.role_title}
                          {m.branch_label ? ` · ${m.branch_label}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending || uploadingPhoto}
                        onClick={() => openEditMember(m)}
                        className="btn-secondary text-xs"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isPending || uploadingPhoto}
                        onClick={() => removeMember(m)}
                        className="btn-secondary text-xs"
                        style={{ color: "var(--status-danger)" }}
                        aria-label={`Remove ${m.full_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Contact Details */}
      {tab === "contact" && (
        <form onSubmit={saveContactSettings} className="surface-card space-y-4 p-6">
          <h2 className="text-xl font-semibold">Public Contact Details</h2>
          <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
            Leave any field blank to hide it on the public Contact page.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-email-cfg" className="field-label">
                Contact Email
              </label>
              <input
                id="contact-email-cfg"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="contact-phone-cfg" className="field-label">
                Phone / WhatsApp
              </label>
              <input
                id="contact-phone-cfg"
                type="text"
                maxLength={40}
                placeholder="e.g. +91 98765 43210"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-location-cfg" className="field-label">
                Campus / Location
              </label>
              <input
                id="contact-location-cfg"
                type="text"
                maxLength={160}
                placeholder="e.g. Block A, Engineering Campus"
                value={contactLocation}
                onChange={(e) => setContactLocation(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="contact-hours-cfg" className="field-label">
                Response Time
              </label>
              <input
                id="contact-hours-cfg"
                type="text"
                maxLength={120}
                placeholder="e.g. Usually replies within 24 hours"
                value={responseHours}
                onChange={(e) => setResponseHours(e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="site-github" className="field-label">
                GitHub URL
              </label>
              <input
                id="site-github"
                type="url"
                placeholder="https://github.com/..."
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="site-linkedin" className="field-label">
                LinkedIn URL
              </label>
              <input
                id="site-linkedin"
                type="url"
                placeholder="https://linkedin.com/in/..."
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="site-instagram" className="field-label">
                Instagram URL
              </label>
              <input
                id="site-instagram"
                type="url"
                placeholder="https://instagram.com/..."
                value={instagramUrl}
                onChange={(e) => setInstagramUrl(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="site-website" className="field-label">
                Website URL
              </label>
              <input
                id="site-website"
                type="url"
                placeholder="https://..."
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={isPending} className="btn-primary text-xs">
              <Save className="h-3.5 w-3.5" />
              {isPending ? "Saving..." : "Save Contact Details"}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: Support (UPI QR & ID) */}
      {tab === "support" && (
        <form onSubmit={saveSupportSettings} className="surface-card space-y-5 p-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-semibold">Support (UPI QR &amp; UPI ID)</h2>
                <Badge tone={supportEnabled ? "success" : "neutral"}>
                  {supportEnabled ? "Visible on site" : "Hidden"}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
                Shown on the public Support page linked from the left sidebar. Main Admin only.
              </p>
            </div>
          </div>

          {/* Public visibility toggle */}
          <div
            className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3"
            style={{
              backgroundColor: "var(--surface-muted)",
              borderColor: "var(--border)",
            }}
          >
            <div>
              <p className="text-sm font-medium">Show Support section on public site</p>
              <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                When turned off, Support is hidden from the left sidebar and /support is unavailable.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={supportEnabled}
              aria-label="Show Support section on public site"
              disabled={isPending || uploadingQr}
              onClick={toggleSupportEnabled}
              className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-50"
              style={{
                backgroundColor: supportEnabled ? "var(--status-success)" : "var(--border-strong)",
                borderColor: supportEnabled ? "var(--status-success)" : "var(--border-strong)",
              }}
            >
              <span
                aria-hidden="true"
                className="inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform"
                style={{
                  transform: supportEnabled ? "translateX(1.375rem)" : "translateX(0.1875rem)",
                }}
              />
            </button>
          </div>

          {/* QR Code upload */}
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            {supportQrUrl ? (
              <div
                className="rounded-xl border bg-white p-2"
                style={{ borderColor: "var(--border)" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={supportQrUrl}
                  alt="UPI QR preview"
                  className="h-36 w-36 object-contain"
                />
              </div>
            ) : (
              <div
                className="flex h-36 w-36 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                  color: "var(--fg-muted)",
                }}
              >
                <QrCode className="h-10 w-10" />
              </div>
            )}
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <input
                  ref={qrInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  onChange={(e) => void handleQrUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={isPending || uploadingQr}
                  onClick={() => qrInputRef.current?.click()}
                  className="btn-secondary text-xs"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {uploadingQr
                    ? "Uploading..."
                    : supportQrUrl
                    ? "Change QR Code"
                    : "Upload QR Code"}
                </button>
                {supportQrUrl && (
                  <button
                    type="button"
                    disabled={isPending || uploadingQr}
                    onClick={() => {
                      if (actionBusyRef.current || uploadingQrRef.current) return;
                      qrUploadGenRef.current += 1;
                      setSupportQrPath(null);
                      setSupportQrUrl(null);
                    }}
                    className="btn-secondary text-xs"
                    style={{ color: "var(--status-danger)" }}
                  >
                    Remove QR
                  </button>
                )}
              </div>
              <p className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
                JPEG, PNG, WebP, or GIF · max 10 MB (direct upload). Crop cleanly around the QR code for fast scanning.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="support-account-name" className="field-label">
                Account Holder Name
              </label>
              <input
                id="support-account-name"
                type="text"
                maxLength={120}
                placeholder="e.g. Roshan Kumar"
                value={supportAccountName}
                onChange={(e) => setSupportAccountName(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="support-upi-id" className="field-label">
                UPI ID
              </label>
              <input
                id="support-upi-id"
                type="text"
                maxLength={120}
                placeholder="e.g. yourname@okicici"
                value={supportUpiId}
                onChange={(e) => setSupportUpiId(e.target.value)}
                className="field-input font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isPending || uploadingQr}
              className="btn-primary text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              {isPending ? "Saving..." : "Save Support Details"}
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: Messages Inbox */}
      {tab === "messages" && (
        <div className="space-y-3">
          {resolvedTotalMessages > initialMessages.length && (
            <div
              role="status"
              className="rounded-lg border px-4 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: "var(--status-warn-bg)",
                borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
                color: "var(--status-warn)",
              }}
            >
              Showing the {initialMessages.length} most recent/unread of {resolvedTotalMessages} messages ({unreadCount} total unread).
            </div>
          )}
          {initialMessages.length === 0 ? (
            <div className="surface-card p-8 text-center">
              <Mail className="mx-auto h-6 w-6" style={{ color: "var(--fg-muted)" }} />
              <p className="mt-2 text-sm font-medium">No messages yet</p>
              <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
                Messages sent from the public Contact page will appear here.
              </p>
            </div>
          ) : (
            initialMessages.map((msg) => (
              <article
                key={msg.id}
                className="surface-card p-5"
                style={{
                  borderColor: msg.is_read ? "var(--border)" : "var(--accent-border)",
                }}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!msg.is_read && <Badge tone="warn">New</Badge>}
                      <h3 className="font-semibold">{msg.subject}</h3>
                      {msg.batch_label && (
                        <Badge tone="neutral" className="font-mono">
                          {msg.batch_label}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
                      From <strong style={{ color: "var(--fg)" }}>{msg.sender_name}</strong>
                      {msg.sender_email ? ` · ${msg.sender_email}` : ""} ·{" "}
                      {formatShortDate(msg.created_at)}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">
                      {msg.message}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {msg.sender_email && (
                      <a
                        href={`mailto:${msg.sender_email}?subject=${encodeURIComponent(
                          `Re: ${msg.subject}`
                        )}`}
                        className="btn-secondary text-xs"
                      >
                        Reply
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleRead(msg)}
                      disabled={isPending}
                      className="btn-secondary text-xs"
                    >
                      {msg.is_read ? (
                        <>
                          <Mail className="h-3.5 w-3.5" />
                          Unread
                        </>
                      ) : (
                        <>
                          <MailOpen className="h-3.5 w-3.5" />
                          Mark Read
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMessage(msg)}
                      disabled={isPending}
                      className="btn-secondary text-xs"
                      style={{ color: "var(--status-danger)" }}
                      aria-label={`Delete message from ${msg.sender_name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
