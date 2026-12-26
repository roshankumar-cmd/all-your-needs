"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  addAdminScopeAction,
  createSubAdminAction,
  deleteSubAdminAction,
  removeAdminScopeAction,
  updateSubAdminFlagsAction,
} from "@/lib/actions/admin";
import type { AdminProfile, AdminScope, Branch, Semester, Subject } from "@/types/database";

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
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [hasAllAccess, setHasAllAccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  // Per-user scope builder state
  const [scopeUser, setScopeUser] = useState<string>(
    profiles.find((p) => p.role === "sub_admin")?.user_id ?? ""
  );
  const [scopeBranch, setScopeBranch] = useState("");
  const [scopeSem, setScopeSem] = useState("");
  const [scopeSubject, setScopeSubject] = useState("");
  const [perms, setPerms] = useState({
    can_manage_daily: true,
    can_manage_notes: true,
    can_manage_assignments: true,
    can_manage_syllabus: true,
    can_manage_questions: true,
    can_manage_exams: true,
    can_manage_opportunities: true,
    can_manage_announcements: true,
  });

  const handleCreateSubAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createSubAdminAction({
        email,
        fullName,
        tempPassword,
        hasAllAccess,
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        setFullName("");
        setEmail("");
        setTempPassword("");
        setHasAllAccess(false);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAddScope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await addAdminScopeAction({
        userId: scopeUser,
        branchId: scopeBranch || null,
        semesterId: scopeSem || null,
        subjectId: scopeSubject || null,
        ...perms,
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        setScopeBranch("");
        setScopeSem("");
        setScopeSubject("");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const subAdmins = profiles.filter((p) => p.role === "sub_admin");

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-sm font-medium"
          style={{
            backgroundColor:
              feedback.tone === "success" ? "var(--status-success-bg)" : "var(--status-danger-bg)",
            color:
              feedback.tone === "success" ? "var(--status-success)" : "var(--status-danger)",
            borderColor: "var(--border)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Add Sub-Admin */}
      <section className="surface-card p-5 sm:p-6">
        <h2 className="text-base font-semibold">Add Sub-Admin</h2>
        <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
          Sub-admins can save drafts and submit updates for approval. Nothing goes live until you approve it.
        </p>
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
          <label className="sm:col-span-3 flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={hasAllAccess}
              onChange={(e) => setHasAllAccess(e.target.checked)}
            />
            Grant access to submit updates across ALL branches, semesters & subjects (still requires Main Admin approval)
          </label>
          <div className="sm:col-span-3">
            <button type="submit" disabled={busy} className="btn-primary">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Create Sub-Admin
            </button>
          </div>
        </form>
      </section>

      {/* Flexible Scope Assignment Builder */}
      {subAdmins.length > 0 && (
        <section className="surface-card p-5 sm:p-6">
          <h2 className="text-base font-semibold">Assign Custom Scope Rule</h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
            Assign whatever combination you want. Leave Branch, Semester, or Subject on &ldquo;Any&rdquo; to act as a wildcard.
          </p>

          <form onSubmit={handleAddScope} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="sc-user" className="mb-1 block text-xs font-medium">
                  Sub-Admin *
                </label>
                <select
                  id="sc-user"
                  required
                  value={scopeUser}
                  onChange={(e) => setScopeUser(e.target.value)}
                  className="field-input"
                >
                  <option value="">Select person</option>
                  {subAdmins.map((p) => (
                    <option key={p.user_id} value={p.user_id}>
                      {p.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sc-branch" className="mb-1 block text-xs font-medium">
                  Branch
                </label>
                <select
                  id="sc-branch"
                  value={scopeBranch}
                  onChange={(e) => setScopeBranch(e.target.value)}
                  className="field-input"
                >
                  <option value="">Any Branch (incl. Shared)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.short_label}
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

            <fieldset>
              <legend className="text-xs font-medium">Allowed Sections:</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    ["can_manage_daily", "Daily & HW"],
                    ["can_manage_notes", "Notes"],
                    ["can_manage_assignments", "Assignments"],
                    ["can_manage_syllabus", "Syllabus"],
                    ["can_manage_questions", "Important Qs"],
                    ["can_manage_exams", "Exams"],
                    ["can_manage_opportunities", "Opportunities"],
                    ["can_manage_announcements", "Announcements"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs"
                    style={{ borderColor: "var(--border)" }}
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
            </fieldset>

            <button type="submit" disabled={busy} className="btn-secondary">
              <Plus className="h-4 w-4" />
              Assign Scope Rule
            </button>
          </form>
        </section>
      )}

      {/* Existing Team Directory */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold">Admin Team ({profiles.length})</h2>
        {profiles.map((person) => {
          const personScopes = scopes.filter((s) => s.user_id === person.user_id);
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

                {person.role === "sub_admin" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        try {
                          const res = await updateSubAdminFlagsAction({
                            userId: person.user_id,
                            hasAllAccess: !person.has_all_access,
                            isActive: person.is_active,
                          });
                          setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                          if (res.ok) router.refresh();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      {person.has_all_access ? "Restrict to Scopes" : "Grant All Access"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        try {
                          const res = await updateSubAdminFlagsAction({
                            userId: person.user_id,
                            hasAllAccess: person.has_all_access,
                            isActive: !person.is_active,
                          });
                          setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                          if (res.ok) router.refresh();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      {person.is_active ? "Suspend" : "Restore"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            `Permanently remove sub-admin "${person.full_name}" (${person.email})? They will lose access immediately. Already-published live posts remain intact.`
                          )
                        ) {
                          return;
                        }
                        setBusy(true);
                        setFeedback(null);
                        try {
                          const res = await deleteSubAdminAction({
                            userId: person.user_id,
                            email: person.email,
                            fullName: person.full_name,
                          });
                          setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                          router.refresh();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="btn-danger px-2.5 py-1 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {person.role === "sub_admin" && !person.has_all_access && (
                <div className="mt-3 space-y-2 border-t pt-3" style={{ borderColor: "var(--border)" }}>
                  <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--fg-muted)" }}>
                    Assigned Scopes ({personScopes.length})
                  </p>
                  {personScopes.length === 0 ? (
                    <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                      No scopes assigned yet — this sub-admin cannot submit content until you add a rule above or grant All Access.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {personScopes.map((sc) => (
                        <li
                          key={sc.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="neutral">{sc.branch?.short_label ?? "Any Branch"}</Badge>
                            <Badge tone="neutral">{sc.semester?.label ?? "Any Sem"}</Badge>
                            <Badge tone="accent">{sc.subject?.short_name ?? "Any Subject"}</Badge>
                            <span className="ml-1 text-[11px]" style={{ color: "var(--fg-muted)" }}>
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
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setFeedback(null);
                              try {
                                const res = await removeAdminScopeAction(sc.id);
                                setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                                if (res.ok) router.refresh();
                              } finally {
                                setBusy(false);
                              }
                            }}
                            aria-label="Remove scope"
                            className="rounded p-1 hover:bg-[var(--surface)] disabled:opacity-40"
                            style={{ color: "var(--status-danger)" }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

