"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ModalDialog } from "@/components/ui/dialog";
import {
  addAdminScopeAction,
  changeMainAdminPasswordAction,
  createSubAdminAction,
  deleteSubAdminAction,
  removeAdminScopeAction,
  resetSubAdminPasswordAction,
  updateAdminScopeAction,
  updateSubAdminFlagsAction,
} from "@/lib/actions/admin";
import type { AdminProfile, AdminScope, Branch, Semester, Subject } from "@/types/database";

type FeedbackState = { tone: "success" | "danger"; text: string };
type UserActionKind = "flags" | "status" | "delete";

const DEFAULT_PERMS = {
  can_manage_daily: true,
  can_manage_notes: true,
  can_manage_assignments: true,
  can_manage_syllabus: true,
  can_manage_questions: true,
  can_manage_exams: true,
  can_manage_opportunities: true,
  can_manage_announcements: true,
};

const SECTION_ITEMS = [
  ["can_manage_daily", "Daily & HW"],
  ["can_manage_notes", "Notes"],
  ["can_manage_assignments", "Assignments"],
  ["can_manage_syllabus", "Syllabus"],
  ["can_manage_questions", "Important Qs"],
  ["can_manage_exams", "Exams"],
  ["can_manage_opportunities", "Opportunities"],
  ["can_manage_announcements", "Announcements"],
] as const;

function FeedbackBanner({ feedback }: { feedback: FeedbackState | null }) {
  if (!feedback) return null;
  return (
    <div
      role={feedback.tone === "danger" ? "alert" : "status"}
      className="rounded-lg border px-3.5 py-2 text-xs font-medium"
      style={{
        backgroundColor:
          feedback.tone === "success" ? "var(--status-success-bg)" : "var(--status-danger-bg)",
        color:
          feedback.tone === "success" ? "var(--status-success)" : "var(--status-danger)",
        borderColor:
          feedback.tone === "success"
            ? "color-mix(in srgb, var(--status-success) 25%, transparent)"
            : "color-mix(in srgb, var(--status-danger) 25%, transparent)",
      }}
    >
      {feedback.text}
    </div>
  );
}

export function TeamManager({
  profiles,
  scopes,
  branches,
  semesters,
  subjects,
}: {
  profiles: AdminProfile[];
  scopes: AdminScope[];
  branches: Branch[];
  semesters: Semester[];
  subjects: Subject[];
}) {
  const router = useRouter();
  const scopeSectionRef = useRef<HTMLElement | null>(null);

  const subAdmins = useMemo(
    () => profiles.filter((p) => p.role === "sub_admin"),
    [profiles]
  );

  // Add Sub-Admin form state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [hasAllAccess, setHasAllAccess] = useState(false);

  // Per-action independent loading states + synchronous ref locks
  const [creatingSubAdmin, setCreatingSubAdmin] = useState(false);
  const [assigningScope, setAssigningScope] = useState(false);
  const [busyUserActions, setBusyUserActions] = useState<Record<string, UserActionKind>>({});
  const [busyScopeIds, setBusyScopeIds] = useState<Record<string, boolean>>({});
  const creatingSubAdminRef = useRef(false);
  const assigningScopeRef = useRef(false);
  const busyUserIdsRef = useRef<Set<string>>(new Set());
  const busyScopeIdsRef = useRef<Set<string>>(new Set());
  const changingMainPasswordRef = useRef(false);
  const resettingSubPasswordRef = useRef(false);

  // Main Admin Change Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newMainPassword, setNewMainPassword] = useState("");
  const [confirmMainPassword, setConfirmMainPassword] = useState("");
  const [showMainPasswords, setShowMainPasswords] = useState(false);
  const [changingMainPassword, setChangingMainPassword] = useState(false);
  const [mainPasswordFeedback, setMainPasswordFeedback] = useState<FeedbackState | null>(null);

  // Sub-Admin Reset Password modal state
  const [resetTarget, setResetTarget] = useState<AdminProfile | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resettingSubPassword, setResettingSubPassword] = useState(false);
  const [resetModalFeedback, setResetModalFeedback] = useState<FeedbackState | null>(null);

  // Contextual feedback + dismissible toast
  const [createFeedback, setCreateFeedback] = useState<FeedbackState | null>(null);
  const [scopeFeedback, setScopeFeedback] = useState<FeedbackState | null>(null);
  const [userFeedback, setUserFeedback] = useState<Record<string, FeedbackState | null>>({});
  const [toast, setToast] = useState<FeedbackState | null>(null);

  const showToast = (next: FeedbackState) => {
    setToast(next);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Scope builder state
  const [scopeUser, setScopeUser] = useState<string>(subAdmins[0]?.user_id ?? "");
  const [anyBranch, setAnyBranch] = useState<boolean>(false);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [scopeSem, setScopeSem] = useState("");
  const [scopeSubject, setScopeSubject] = useState("");
  const [perms, setPerms] = useState(DEFAULT_PERMS);
  const [replaceExisting, setReplaceExisting] = useState<boolean>(false);
  const [switchToScoped, setSwitchToScoped] = useState<boolean>(true);
  const [editingScope, setEditingScope] = useState<AdminScope | null>(null);

  // Keep scopeUser valid when sub-admins are created or deleted
  useEffect(() => {
    if (subAdmins.length === 0) {
      setScopeUser("");
      setEditingScope(null);
      return;
    }
    const stillExists = subAdmins.some((p) => p.user_id === scopeUser);
    if (!scopeUser || !stillExists) {
      setScopeUser(subAdmins[0].user_id);
      setEditingScope(null);
    }
  }, [subAdmins, scopeUser]);

  const selectedSubAdmin = useMemo(
    () => subAdmins.find((p) => p.user_id === scopeUser) ?? null,
    [subAdmins, scopeUser]
  );

  const selectedUserScopes = useMemo(
    () => scopes.filter((s) => s.user_id === scopeUser),
    [scopes, scopeUser]
  );

  // Keep "Replace existing rule(s)" opt-in (unchecked) when switching sub-admins
  useEffect(() => {
    if (!editingScope) {
      setReplaceExisting(false);
    }
  }, [scopeUser, editingScope]);

  // Reset switchToScoped to true whenever switching to an All Access sub-admin
  useEffect(() => {
    if (selectedSubAdmin?.has_all_access) {
      setSwitchToScoped(true);
    }
  }, [selectedSubAdmin?.user_id, selectedSubAdmin?.has_all_access]);

  const allBranchesSelected =
    !anyBranch && branches.length > 0 && selectedBranchIds.length === branches.length;

  const hasAnySectionChecked = Object.values(perms).some(Boolean);

  const resetScopeForm = () => {
    setEditingScope(null);
    setAnyBranch(false);
    setSelectedBranchIds([]);
    setScopeSem("");
    setScopeSubject("");
    setPerms(DEFAULT_PERMS);
    setReplaceExisting(false);
  };

  const startEditScope = (sc: AdminScope) => {
    setEditingScope(sc);
    setScopeUser(sc.user_id);
    if (sc.branch_id) {
      setAnyBranch(false);
      setSelectedBranchIds([sc.branch_id]);
    } else {
      setAnyBranch(true);
      setSelectedBranchIds([]);
    }
    setScopeSem(sc.semester_id ?? "");
    setScopeSubject(sc.subject_id ?? "");
    setPerms({
      can_manage_daily: sc.can_manage_daily,
      can_manage_notes: sc.can_manage_notes,
      can_manage_assignments: sc.can_manage_assignments,
      can_manage_syllabus: sc.can_manage_syllabus,
      can_manage_questions: sc.can_manage_questions,
      can_manage_exams: sc.can_manage_exams,
      can_manage_opportunities: sc.can_manage_opportunities,
      can_manage_announcements: sc.can_manage_announcements,
    });
    setScopeFeedback(null);
    scopeSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const toggleBranchSelection = (branchId: string) => {
    setAnyBranch(false);
    if (editingScope) {
      // Editing updates a single scope row in place
      setSelectedBranchIds((prev) => (prev.includes(branchId) ? [] : [branchId]));
      return;
    }
    setSelectedBranchIds((prev) =>
      prev.includes(branchId) ? prev.filter((id) => id !== branchId) : [...prev, branchId]
    );
  };

  const handleCreateSubAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingSubAdminRef.current) return;
    creatingSubAdminRef.current = true;
    setCreatingSubAdmin(true);
    setCreateFeedback(null);
    try {
      const res = await createSubAdminAction({
        email,
        fullName,
        tempPassword,
        hasAllAccess,
      });
      const fb: FeedbackState = { tone: res.ok ? "success" : "danger", text: res.message };
      setCreateFeedback(fb);
      showToast(fb);
      if (res.ok) {
        setFullName("");
        setEmail("");
        setTempPassword("");
        setHasAllAccess(false);
        router.refresh();
      }
    } catch {
      const fb: FeedbackState = { tone: "danger", text: "Network error while creating sub-admin. Please try again." };
      setCreateFeedback(fb);
      showToast(fb);
    } finally {
      creatingSubAdminRef.current = false;
      setCreatingSubAdmin(false);
    }
  };

  const handleSubmitScope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeUser) {
      setScopeFeedback({ tone: "danger", text: "Select a sub-admin first." });
      return;
    }
    if (!hasAnySectionChecked) {
      const fb: FeedbackState = {
        tone: "danger",
        text: "Select at least one allowed section before saving.",
      };
      setScopeFeedback(fb);
      showToast(fb);
      return;
    }

    const useWildcardBranch = anyBranch || allBranchesSelected;
    if (!useWildcardBranch && selectedBranchIds.length === 0) {
      const fb: FeedbackState = {
        tone: "danger",
        text: "Select at least one branch or check \"Any / All Branches\".",
      };
      setScopeFeedback(fb);
      showToast(fb);
      return;
    }

    if (useWildcardBranch && !scopeSem && !scopeSubject) {
      const fb: FeedbackState = {
        tone: "danger",
        text: "Pick at least one Semester, Subject, or specific Branch — or click \"Grant All Access\" on the sub-admin instead.",
      };
      setScopeFeedback(fb);
      showToast(fb);
      return;
    }

    if (assigningScopeRef.current) return;
    assigningScopeRef.current = true;
    setAssigningScope(true);
    setScopeFeedback(null);
    try {
      if (editingScope) {
        const res = await updateAdminScopeAction({
          scopeId: editingScope.id,
          branchId: useWildcardBranch ? null : (selectedBranchIds[0] ?? null),
          semesterId: scopeSem || null,
          subjectId: scopeSubject || null,
          ...perms,
        });
        const fb: FeedbackState = { tone: res.ok ? "success" : "danger", text: res.message };
        setScopeFeedback(fb);
        showToast(fb);
        if (res.ok) {
          resetScopeForm();
          router.refresh();
        }
      } else {
        const res = await addAdminScopeAction({
          userId: scopeUser,
          branchIds: useWildcardBranch ? null : selectedBranchIds,
          semesterId: scopeSem || null,
          subjectId: scopeSubject || null,
          replaceExisting,
          switchToScoped: Boolean(selectedSubAdmin?.has_all_access && switchToScoped),
          ...perms,
        });
        const fb: FeedbackState = { tone: res.ok ? "success" : "danger", text: res.message };
        setScopeFeedback(fb);
        showToast(fb);
        if (res.ok) {
          resetScopeForm();
        }
        router.refresh();
      }
    } catch {
      const fb: FeedbackState = { tone: "danger", text: "Network error while saving scope. Please try again." };
      setScopeFeedback(fb);
      showToast(fb);
    } finally {
      assigningScopeRef.current = false;
      setAssigningScope(false);
    }
  };

  const isUserScopeBusy = (userId: string) =>
    (assigningScopeRef.current && (scopeUser === userId || editingScope?.user_id === userId)) ||
    scopes.some((sc) => sc.user_id === userId && busyScopeIdsRef.current.has(sc.id));

  const handleUpdateUserFlags = async (
    person: AdminProfile,
    action: "flags" | "status",
    nextFlags: { hasAllAccess: boolean; isActive: boolean }
  ) => {
    if (busyUserIdsRef.current.has(person.user_id) || isUserScopeBusy(person.user_id)) return;
    busyUserIdsRef.current.add(person.user_id);
    setBusyUserActions((prev) => ({ ...prev, [person.user_id]: action }));
    setUserFeedback((prev) => ({ ...prev, [person.user_id]: null }));
    try {
      const res = await updateSubAdminFlagsAction({
        userId: person.user_id,
        hasAllAccess: nextFlags.hasAllAccess,
        isActive: nextFlags.isActive,
      });
      const fb: FeedbackState = { tone: res.ok ? "success" : "danger", text: res.message };
      setUserFeedback((prev) => ({ ...prev, [person.user_id]: fb }));
      showToast(fb);
      if (res.ok) router.refresh();
    } catch {
      const fb: FeedbackState = { tone: "danger", text: "Network error while updating sub-admin. Please try again." };
      setUserFeedback((prev) => ({ ...prev, [person.user_id]: fb }));
      showToast(fb);
    } finally {
      busyUserIdsRef.current.delete(person.user_id);
      setBusyUserActions((prev) => {
        const next = { ...prev };
        delete next[person.user_id];
        return next;
      });
    }
  };

  const handleDeleteSubAdmin = async (person: AdminProfile) => {
    if (busyUserIdsRef.current.has(person.user_id) || isUserScopeBusy(person.user_id)) return;
    if (
      !window.confirm(
        `Permanently remove sub-admin "${person.full_name}" (${person.email})? They will lose access immediately. Already-published live posts remain intact.`
      )
    ) {
      return;
    }
    busyUserIdsRef.current.add(person.user_id);
    setBusyUserActions((prev) => ({ ...prev, [person.user_id]: "delete" }));
    setUserFeedback((prev) => ({ ...prev, [person.user_id]: null }));
    try {
      const res = await deleteSubAdminAction({
        userId: person.user_id,
        email: person.email,
        fullName: person.full_name,
      });
      const fb: FeedbackState = { tone: res.ok ? "success" : "danger", text: res.message };
      setUserFeedback((prev) => ({ ...prev, [person.user_id]: fb }));
      showToast(fb);
      if (res.ok) {
        if (editingScope?.user_id === person.user_id) {
          resetScopeForm();
        }
        router.refresh();
      }
    } catch {
      const fb: FeedbackState = { tone: "danger", text: "Network error while deleting sub-admin. Please try again." };
      setUserFeedback((prev) => ({ ...prev, [person.user_id]: fb }));
      showToast(fb);
    } finally {
      busyUserIdsRef.current.delete(person.user_id);
      setBusyUserActions((prev) => {
        const next = { ...prev };
        delete next[person.user_id];
        return next;
      });
    }
  };

  const handleRemoveScope = async (person: AdminProfile, sc: AdminScope) => {
    if (busyScopeIdsRef.current.has(sc.id) || busyUserIdsRef.current.has(person.user_id) || assigningScopeRef.current) return;
    const branchLabel = sc.branch?.short_label ?? "Any / All Branches";
    const semLabel = sc.semester?.label ?? "Any Semester";
    const subjLabel = sc.subject?.short_name ?? "Any Subject";

    if (
      !window.confirm(
        `Remove scope rule for ${person.full_name}?\n\nBranch: ${branchLabel}\nSemester: ${semLabel}\nSubject: ${subjLabel}`
      )
    ) {
      return;
    }

    busyScopeIdsRef.current.add(sc.id);
    setBusyScopeIds((prev) => ({ ...prev, [sc.id]: true }));
    setUserFeedback((prev) => ({ ...prev, [person.user_id]: null }));
    try {
      const res = await removeAdminScopeAction(sc.id);
      const fb: FeedbackState = { tone: res.ok ? "success" : "danger", text: res.message };
      setUserFeedback((prev) => ({ ...prev, [person.user_id]: fb }));
      showToast(fb);
      if (res.ok) {
        if (editingScope?.id === sc.id) {
          resetScopeForm();
        }
        router.refresh();
      }
    } catch {
      const fb: FeedbackState = { tone: "danger", text: "Network error while removing scope. Please try again." };
      setUserFeedback((prev) => ({ ...prev, [person.user_id]: fb }));
      showToast(fb);
    } finally {
      busyScopeIdsRef.current.delete(sc.id);
      setBusyScopeIds((prev) => {
        const next = { ...prev };
        delete next[sc.id];
        return next;
      });
    }
  };

  return (
    <div className="space-y-8">
      {/* Add Sub-Admin */}
      <section className="surface-card p-5 sm:p-6">
        <h2 className="text-base font-semibold">Add Sub-Admin</h2>
        <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
          Sub-admins can save drafts and submit updates for approval. Nothing goes live until you approve it.
        </p>

        {createFeedback && (
          <div className="mt-3">
            <FeedbackBanner feedback={createFeedback} />
          </div>
        )}

        <form onSubmit={handleCreateSubAdmin} className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="t-name" className="mb-1 block text-xs font-medium">
              Full Name *
            </label>
            <input
              id="t-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="CR / Subject Rep"
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="t-email" className="mb-1 block text-xs font-medium">
              Email *
            </label>
            <input
              id="t-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cr@college.edu"
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="t-pass" className="mb-1 block text-xs font-medium">
              Temporary Password *
            </label>
            <input
              id="t-pass"
              type="password"
              required
              minLength={8}
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="field-input"
            />
          </div>
          <label className="flex items-center gap-2 text-xs sm:col-span-3">
            <input
              type="checkbox"
              checked={hasAllAccess}
              onChange={(e) => setHasAllAccess(e.target.checked)}
            />
            Grant access to submit updates across ALL branches, semesters &amp; subjects (still requires Main Admin approval)
          </label>
          <div className="sm:col-span-3">
            <button type="submit" disabled={creatingSubAdmin} className="btn-primary">
              {creatingSubAdmin ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {creatingSubAdmin ? "Creating…" : "Create Sub-Admin"}
            </button>
          </div>
        </form>
      </section>

      {/* Flexible Scope Assignment Builder */}
      {subAdmins.length > 0 && (
        <section ref={scopeSectionRef} className="surface-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                {editingScope ? "Edit Scope Rule" : "Assign Custom Scope Rule"}
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
                {editingScope
                  ? "Update the branch, semester, subject, or allowed sections for this existing rule."
                  : "Pick one or more branches, or use Any / All Branches as a wildcard. Leave Semester or Subject on \"Any\" to act as a wildcard."}
              </p>
            </div>
            {editingScope && (
              <button
                type="button"
                disabled={assigningScope}
                onClick={resetScopeForm}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <X className="h-3.5 w-3.5" />
                Cancel Edit
              </button>
            )}
          </div>

          {scopeFeedback && (
            <div className="mt-3">
              <FeedbackBanner feedback={scopeFeedback} />
            </div>
          )}

          <form onSubmit={handleSubmitScope} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="sc-user" className="mb-1 block text-xs font-medium">
                  Sub-Admin *
                </label>
                <select
                  id="sc-user"
                  required
                  disabled={Boolean(editingScope) || assigningScope}
                  value={scopeUser}
                  onChange={(e) => {
                    setScopeUser(e.target.value);
                    setScopeFeedback(null);
                  }}
                  className="field-input disabled:opacity-70"
                >
                  <option value="">Select person</option>
                  {subAdmins.map((p) => (
                    <option key={p.user_id} value={p.user_id}>
                      {p.full_name}
                      {p.has_all_access ? " — All Access" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sc-sem" className="mb-1 block text-xs font-medium">
                  Semester
                </label>
                <select
                  id="sc-sem"
                  value={scopeSem}
                  onChange={(e) => setScopeSem(e.target.value)}
                  className="field-input"
                >
                  <option value="">Any Semester</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sc-subj" className="mb-1 block text-xs font-medium">
                  Subject
                </label>
                <select
                  id="sc-subj"
                  value={scopeSubject}
                  onChange={(e) => setScopeSubject(e.target.value)}
                  className="field-input"
                >
                  <option value="">Any Subject</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.short_name}
                      {s.code ? ` (${s.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* All Access warning & switch option */}
            {!editingScope && selectedSubAdmin?.has_all_access && (
              <div
                className="space-y-2 rounded-lg border px-3.5 py-3 text-xs"
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  borderColor: "color-mix(in srgb, var(--status-warn) 30%, transparent)",
                  color: "var(--status-warn)",
                }}
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    <strong>{selectedSubAdmin.full_name}</strong> currently has{" "}
                    <strong>All Access</strong> enabled, which bypasses custom scope rules.
                  </p>
                </div>
                <label className="flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={switchToScoped}
                    onChange={(e) => setSwitchToScoped(e.target.checked)}
                  />
                  Switch this sub-admin from All Access to Scoped Access when saving
                </label>
              </div>
            )}

            {/* Multi-Branch Picker */}
            <fieldset className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="text-xs font-medium">
                  {editingScope ? "Branch (single rule)" : "Branches *"}
                </legend>
                {!editingScope && branches.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setAnyBranch(false);
                        setSelectedBranchIds(branches.map((b) => b.id));
                      }}
                      className="font-medium underline-offset-2 hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      Select All
                    </button>
                    <span style={{ color: "var(--fg-muted)" }}>·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAnyBranch(false);
                        setSelectedBranchIds([]);
                      }}
                      className="font-medium underline-offset-2 hover:underline"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      Clear All
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <label
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    borderColor: anyBranch ? "var(--accent)" : "var(--border)",
                    backgroundColor: anyBranch ? "var(--accent-soft)" : "var(--surface)",
                    color: anyBranch ? "var(--accent)" : "var(--fg)",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={anyBranch}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAnyBranch(checked);
                      if (checked) setSelectedBranchIds([]);
                    }}
                  />
                  Any / All Branches (incl. shared &ldquo;All branches&rdquo; posts)
                </label>

                {branches.map((b) => {
                  const checked = !anyBranch && selectedBranchIds.includes(b.id);
                  return (
                    <label
                      key={b.id}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                      style={{
                        borderColor: checked ? "var(--accent)" : "var(--border)",
                        backgroundColor: checked ? "var(--accent-soft)" : "var(--surface)",
                        color: checked ? "var(--accent)" : "var(--fg)",
                        opacity: anyBranch ? 0.55 : 1,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBranchSelection(b.id)}
                      />
                      {b.short_label}
                    </label>
                  );
                })}
              </div>

              {allBranchesSelected ? (
                <p className="text-[11px]" style={{ color: "var(--accent)" }}>
                  All {branches.length} branches selected — this will be saved as an{" "}
                  <strong>Any / All Branches</strong> wildcard so this sub-admin can also submit shared &ldquo;All branches&rdquo; posts.
                </p>
              ) : (
                <p className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
                  Specific branches restrict submissions to those branches only. Choose{" "}
                  <strong>Any / All Branches</strong> if this sub-admin should also submit shared &ldquo;All branches&rdquo; posts.
                </p>
              )}
            </fieldset>

            {/* Allowed Sections */}
            <fieldset>
              <legend className="text-xs font-medium">Allowed Sections *:</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {SECTION_ITEMS.map(([key, label]) => (
                  <label
                    key={key}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs"
                    style={{
                      borderColor: perms[key] ? "var(--accent-border)" : "var(--border)",
                      backgroundColor: perms[key] ? "var(--accent-soft)" : "var(--surface)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={perms[key]}
                      onChange={(e) =>
                        setPerms((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
              {!hasAnySectionChecked && (
                <p className="mt-1.5 text-[11px] font-medium" style={{ color: "var(--status-danger)" }}>
                  Select at least one section above.
                </p>
              )}
            </fieldset>

            {/* Replace vs Add toggle (create/assign mode only) */}
            {!editingScope && selectedUserScopes.length > 0 && (
              <div
                className="rounded-lg border px-3.5 py-2.5 text-xs"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                }}
              >
                <label className="flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                  />
                  Replace existing rule(s) for {selectedSubAdmin?.full_name ?? "this sub-admin"} (
                  {selectedUserScopes.length} current)
                </label>
                <p className="mt-1 pl-5 text-[11px]" style={{ color: "var(--fg-muted)" }}>
                  {replaceExisting
                    ? "Existing rules for this sub-admin will be cleared and replaced with the rule(s) above."
                    : "Will add as an additional rule (or update an existing rule if the exact Branch, Semester, and Subject already match)."}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={assigningScope || !hasAnySectionChecked}
                className="btn-primary"
              >
                {assigningScope ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : editingScope ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {assigningScope
                  ? editingScope
                    ? "Saving…"
                    : "Assigning…"
                  : editingScope
                    ? "Save Changes"
                    : "Assign Scope Rule"}
              </button>
              {editingScope && (
                <button
                  type="button"
                  disabled={assigningScope}
                  onClick={resetScopeForm}
                  className="btn-secondary"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* Existing Team Directory */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold">Admin Team ({profiles.length})</h2>
        {profiles.map((person) => {
          const personScopes = scopes.filter((s) => s.user_id === person.user_id);
          const userAction = busyUserActions[person.user_id];
          const isFlagsBusy = userAction === "flags";
          const isStatusBusy = userAction === "status";
          const isDeleteBusy = userAction === "delete";
          const isAnyUserBusy = Boolean(userAction);
          const cardFeedback = userFeedback[person.user_id] ?? null;

          return (
            <div key={person.user_id} className="surface-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold">{person.full_name}</h3>
                    <Badge tone={person.role === "main_admin" ? "accent" : "neutral"}>
                      {person.role === "main_admin" ? "Main Admin" : "Sub-Admin"}
                    </Badge>
                    <Badge tone={person.is_active ? "success" : "danger"}>
                      {person.is_active ? "Active" : "Suspended"}
                    </Badge>
                    {person.role === "sub_admin" && person.has_all_access && (
                      <Badge tone="warn">All Access</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
                    {person.email}
                  </p>
                </div>

                {person.role === "sub_admin" && (() => {
                  const hasBusyScopeForUser = personScopes.some((sc) => Boolean(busyScopeIds[sc.id]));
                  const isScopeAssigningForUser =
                    assigningScope && (scopeUser === person.user_id || editingScope?.user_id === person.user_id);
                  const isUserLocked = isAnyUserBusy || hasBusyScopeForUser || isScopeAssigningForUser;
                  return (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isUserLocked}
                      onClick={() =>
                        handleUpdateUserFlags(person, "flags", {
                          hasAllAccess: !person.has_all_access,
                          isActive: person.is_active,
                        })
                      }
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      {isFlagsBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {person.has_all_access ? "Restrict to Scopes" : "Grant All Access"}
                    </button>
                    <button
                      type="button"
                      disabled={isUserLocked}
                      onClick={() =>
                        handleUpdateUserFlags(person, "status", {
                          hasAllAccess: person.has_all_access,
                          isActive: !person.is_active,
                        })
                      }
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      {isStatusBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {person.is_active ? "Suspend" : "Restore"}
                    </button>
                    <button
                      type="button"
                      disabled={isUserLocked}
                      onClick={() => {
                        setResetTarget(person);
                        setResetPasswordValue("");
                        setShowResetPassword(false);
                        setResetModalFeedback(null);
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Reset Password
                    </button>
                    <button
                      type="button"
                      disabled={isUserLocked}
                      onClick={() => handleDeleteSubAdmin(person)}
                      className="btn-danger px-2.5 py-1 text-xs"
                    >
                      {isDeleteBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      {isDeleteBusy ? "Removing…" : "Remove"}
                    </button>
                  </div>
                  );
                })()}
              </div>

              {cardFeedback && (
                <div className="mt-3">
                  <FeedbackBanner feedback={cardFeedback} />
                </div>
              )}

              {person.role === "sub_admin" &&
                (!person.has_all_access || personScopes.length > 0) && (
                  <div
                    className="mt-3 space-y-2 border-t pt-3"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <p
                      className="text-[11px] font-semibold tracking-wider uppercase"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {person.has_all_access
                        ? `Saved Scopes (${personScopes.length}) — inactive while All Access is enabled`
                        : `Assigned Scopes (${personScopes.length})`}
                    </p>
                    {personScopes.length === 0 ? (
                      <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                        No scopes assigned yet — this sub-admin cannot submit content until you add a rule above or grant All Access.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {personScopes.map((sc) => {
                          const isEditingThis = editingScope?.id === sc.id;
                          const isDeletingThis = Boolean(busyScopeIds[sc.id]);
                          return (
                            <li
                              key={sc.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                              style={{
                                backgroundColor: isEditingThis
                                  ? "var(--accent-soft)"
                                  : "var(--surface-muted)",
                                borderColor: isEditingThis ? "var(--accent)" : "var(--border)",
                                opacity: person.has_all_access ? 0.72 : 1,
                              }}
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone="neutral">
                                  {sc.branch?.short_label ?? "Any / All Branches"}
                                </Badge>
                                <Badge tone="neutral">{sc.semester?.label ?? "Any Sem"}</Badge>
                                <Badge tone="accent">
                                  {sc.subject?.short_name ?? "Any Subject"}
                                </Badge>
                                <span
                                  className="ml-1 text-[11px]"
                                  style={{ color: "var(--fg-muted)" }}
                                >
                                  {[
                                    sc.can_manage_daily && "Daily",
                                    sc.can_manage_notes && "Notes",
                                    sc.can_manage_assignments && "Assignments",
                                    sc.can_manage_syllabus && "Syllabus",
                                    sc.can_manage_questions && "Qs",
                                    sc.can_manage_exams && "Exams",
                                    sc.can_manage_opportunities && "Opportunities",
                                    sc.can_manage_announcements && "Announcements",
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || "No sections"}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeletingThis || assigningScope || isAnyUserBusy}
                                  onClick={() => startEditScope(sc)}
                                  aria-label="Edit scope"
                                  title="Edit scope rule"
                                  className="rounded p-1 hover:bg-[var(--surface)] disabled:opacity-40"
                                  style={{ color: "var(--accent)" }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeletingThis || assigningScope || isAnyUserBusy}
                                  onClick={() => handleRemoveScope(person, sc)}
                                  aria-label="Remove scope"
                                  title="Remove scope rule"
                                  className="rounded p-1 hover:bg-[var(--surface)] disabled:opacity-40"
                                  style={{ color: "var(--status-danger)" }}
                                >
                                  {isDeletingThis ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
            </div>
          );
        })}
      </section>

      {/* Main Admin Password Security Card (Main Admin only) */}
      <section className="surface-card p-5">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4" style={{ color: "var(--accent)" }} />
          <h2 className="text-base font-semibold tracking-tight">Main Admin Password</h2>
        </div>
        <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
          Rotate your Main Admin password anytime. Updating it immediately signs out other active devices.
        </p>

        {mainPasswordFeedback && (
          <div className="mt-3">
            <FeedbackBanner feedback={mainPasswordFeedback} />
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (changingMainPasswordRef.current) return;
            setMainPasswordFeedback(null);
            if (newMainPassword.length < 8) {
              setMainPasswordFeedback({
                tone: "danger",
                text: "New password must be at least 8 characters.",
              });
              return;
            }
            if (newMainPassword !== confirmMainPassword) {
              setMainPasswordFeedback({
                tone: "danger",
                text: "New password and confirmation do not match.",
              });
              return;
            }
            changingMainPasswordRef.current = true;
            setChangingMainPassword(true);
            try {
              const res = await changeMainAdminPasswordAction({
                currentPassword,
                newPassword: newMainPassword,
              });
              const fb: FeedbackState = {
                tone: res.ok ? "success" : "danger",
                text: res.message,
              };
              setMainPasswordFeedback(fb);
              showToast(fb);
              if (res.ok) {
                setCurrentPassword("");
                setNewMainPassword("");
                setConfirmMainPassword("");
              }
            } catch {
              const fb: FeedbackState = {
                tone: "danger",
                text: "Could not update password. Please try again.",
              };
              setMainPasswordFeedback(fb);
              showToast(fb);
            } finally {
              changingMainPasswordRef.current = false;
              setChangingMainPassword(false);
            }
          }}
          className="mt-4 space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="main-current-pass" className="field-label">
                Current Password *
              </label>
              <input
                id="main-current-pass"
                type={showMainPasswords ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="main-new-pass" className="field-label">
                New Password (min 8 chars) *
              </label>
              <input
                id="main-new-pass"
                type={showMainPasswords ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={newMainPassword}
                onChange={(e) => setNewMainPassword(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="main-confirm-pass" className="field-label">
                Confirm New Password *
              </label>
              <input
                id="main-confirm-pass"
                type={showMainPasswords ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={confirmMainPassword}
                onChange={(e) => setConfirmMainPassword(e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowMainPasswords((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
              style={{ color: "var(--fg-muted)" }}
            >
              {showMainPasswords ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              {showMainPasswords ? "Hide passwords" : "Show passwords"}
            </button>
            <button
              type="submit"
              disabled={changingMainPassword}
              className="btn-primary text-xs"
            >
              {changingMainPassword ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              {changingMainPassword ? "Updating…" : "Update Main Admin Password"}
            </button>
          </div>
        </form>
      </section>

      {/* Reset Sub-Admin Password Modal (Main Admin only) */}
      <ModalDialog
        open={Boolean(resetTarget)}
        preventClose={resettingSubPassword}
        onClose={() => {
          if (resettingSubPassword || resettingSubPasswordRef.current) return;
          setResetTarget(null);
          setResetPasswordValue("");
          setResetModalFeedback(null);
        }}
        title={resetTarget ? `Reset Password — ${resetTarget.full_name}` : "Reset Password"}
        description={resetTarget ? resetTarget.email : undefined}
        maxWidthClass="max-w-md"
      >
        {resetTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (resettingSubPasswordRef.current) return;
              setResetModalFeedback(null);
              if (resetPasswordValue.length < 8) {
                setResetModalFeedback({
                  tone: "danger",
                  text: "New password must be at least 8 characters.",
                });
                return;
              }
              resettingSubPasswordRef.current = true;
              setResettingSubPassword(true);
              try {
                const res = await resetSubAdminPasswordAction({
                  userId: resetTarget.user_id,
                  newPassword: resetPasswordValue,
                });
                const fb: FeedbackState = {
                  tone: res.ok ? "success" : "danger",
                  text: res.message,
                };
                if (res.ok) {
                  setUserFeedback((prev) => ({ ...prev, [resetTarget.user_id]: fb }));
                  showToast(fb);
                  setResetTarget(null);
                  setResetPasswordValue("");
                } else {
                  setResetModalFeedback(fb);
                }
              } catch {
                setResetModalFeedback({
                  tone: "danger",
                  text: "Could not reset password. Please try again.",
                });
              } finally {
                resettingSubPasswordRef.current = false;
                setResettingSubPassword(false);
              }
            }}
            className="space-y-4"
          >
            <p className="text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>
              Set a new temporary password for this sub-admin. Their active refresh sessions will be revoked.
            </p>

            {resetModalFeedback && <FeedbackBanner feedback={resetModalFeedback} />}

            <div>
              <label htmlFor="sub-reset-password" className="field-label">
                New Password (min 8 chars) *
              </label>
              <div className="relative">
                <input
                  id="sub-reset-password"
                  type={showResetPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  placeholder="Enter new password"
                  className="field-input pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((v) => !v)}
                  aria-label={showResetPassword ? "Hide password" : "Show password"}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1"
                  style={{ color: "var(--fg-muted)" }}
                >
                  {showResetPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resettingSubPassword}
                onClick={() => {
                  setResetTarget(null);
                  setResetPasswordValue("");
                  setResetModalFeedback(null);
                }}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resettingSubPassword}
                className="btn-primary text-xs"
              >
                {resettingSubPassword ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" />
                )}
                {resettingSubPassword ? "Resetting…" : "Reset Password"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Dismissible bottom-right status toast */}
      {toast && (
        <div
          role={toast.tone === "danger" ? "alert" : "status"}
          aria-live={toast.tone === "danger" ? "assertive" : "polite"}
          data-fixed-overlay="true"
          className="fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg"
          style={{
            backgroundColor:
              toast.tone === "success" ? "var(--status-success-bg)" : "var(--status-danger-bg)",
            color:
              toast.tone === "success" ? "var(--status-success)" : "var(--status-danger)",
            borderColor:
              toast.tone === "success"
                ? "color-mix(in srgb, var(--status-success) 30%, transparent)"
                : "color-mix(in srgb, var(--status-danger) 30%, transparent)",
          }}
        >
          <span className="min-w-0 flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded p-0.5 hover:opacity-75"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
