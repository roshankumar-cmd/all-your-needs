"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  createSessionAction,
  createSubjectAction,
  deleteSessionAction,
  deleteSubjectAction,
  setCurrentSessionAction,
  toggleSemesterActiveAction,
} from "@/lib/actions/admin";
import type { AcademicSession, Branch, Semester, Subject } from "@/types/database";

export function StructureManager({
  branches,
  semesters,
  sessions,
  subjects,
  offerings,
}: {
  branches: Branch[];
  semesters: Semester[];
  sessions: AcademicSession[];
  subjects: Subject[];
  offerings: any[];
}) {
  const router = useRouter();
  const currentSession = sessions.find((s) => s.is_current) ?? sessions[0];
  const defaultSem = semesters.find((s) => s.is_default) ?? semesters[0];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [credits, setCredits] = useState("4");
  const [semesterId, setSemesterId] = useState(defaultSem?.id ?? "");
  const [sessionId, setSessionId] = useState(currentSession?.id ?? "");
  const [profName, setProfName] = useState("");
  const [selectedBranches, setSelectedBranches] = useState<string[]>(
    branches.map((b) => b.id)
  );
  const [newSession, setNewSession] = useState("");
  const [makeCurrent, setMakeCurrent] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  const toggleBranch = (id: string) => {
    setSelectedBranches((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const resetForm = () => {
    setEditingId(null);
    setCode("");
    setName("");
    setShortName("");
    setCredits("4");
    setSemesterId(defaultSem?.id ?? "");
    setSessionId(currentSession?.id ?? "");
    setProfName("");
    setSelectedBranches(branches.map((b) => b.id));
  };

  const startEdit = (subject: Subject) => {
    const linked = offerings.filter((o) => o.subject_id === subject.id);
    const matchingCurrentScope = linked.filter(
      (o) => o.semester_id === semesterId && o.session_id === sessionId
    );
    const primaryOffering = matchingCurrentScope[0] ?? linked[0] ?? null;
    const targetSemesterId = primaryOffering?.semester_id ?? semesterId;
    const targetSessionId = primaryOffering?.session_id ?? sessionId;
    const scopedLinked = primaryOffering
      ? linked.filter(
          (o) =>
            o.semester_id === targetSemesterId &&
            o.session_id === targetSessionId
        )
      : [];

    setEditingId(subject.id);
    setCode(subject.code ?? "");
    setName(subject.name);
    setShortName(subject.short_name);
    setCredits(subject.credits !== null && subject.credits !== undefined ? String(subject.credits) : "");
    setSemesterId(targetSemesterId);
    setSessionId(targetSessionId);
    setProfName(primaryOffering?.professor_name ?? "");
    setSelectedBranches(
      scopedLinked.length > 0
        ? Array.from(new Set(scopedLinked.map((o) => o.branch_id)))
        : branches.map((b) => b.id)
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createSubjectAction({
        id: editingId,
        code,
        name,
        short_name: shortName,
        credits: credits ? Number(credits) : null,
        branchIds: selectedBranches,
        semesterId,
        sessionId,
        professor_name: profName,
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        resetForm();
        router.refresh();
      }
    } catch {
      setFeedback({ tone: "danger", text: "Network error while saving subject. Please try again." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleToggleSem = async (sem: Semester) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await toggleSemesterActiveAction(sem.id, !sem.is_active);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      router.refresh();
    } catch {
      setFeedback({ tone: "danger", text: "Network error while updating semester. Please try again." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await createSessionAction(newSession, makeCurrent);
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        setNewSession("");
        router.refresh();
      }
    } catch {
      setFeedback({ tone: "danger", text: "Network error while creating session. Please try again." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          role={feedback.tone === "danger" ? "alert" : "status"}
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

      {/* Add / Edit Subject */}
      <section className="surface-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              {editingId ? "Edit Subject" : "Add Subject & Link Branches"}
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
              Select multiple branches (e.g. CSE, IT, ECE, MECH) to share one subject. Leave Code blank if your college hasn&apos;t shared it yet.
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              disabled={busy}
              onClick={resetForm}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              <X className="h-3.5 w-3.5" />
              Cancel edit
            </button>
          )}
        </div>

        <form onSubmit={handleAddSubject} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="s-code" className="mb-1 block text-xs font-medium">
                Code (optional)
              </label>
              <input
                id="s-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. MA 1101"
                className="field-input font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="s-name" className="mb-1 block text-xs font-medium">
                Full Subject Name *
              </label>
              <input
                id="s-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Engineering Mathematics I"
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="s-short" className="mb-1 block text-xs font-medium">
                Short Label *
              </label>
              <input
                id="s-short"
                required
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="Maths I"
                className="field-input"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="s-sem" className="mb-1 block text-xs font-medium">
                Semester *
              </label>
              <select
                id="s-sem"
                value={semesterId}
                onChange={(e) => {
                  const nextSemId = e.target.value;
                  setSemesterId(nextSemId);
                  if (editingId) {
                    const matched = offerings.filter(
                      (o) =>
                        o.subject_id === editingId &&
                        o.semester_id === nextSemId &&
                        o.session_id === sessionId
                    );
                    setSelectedBranches(Array.from(new Set(matched.map((o) => o.branch_id))));
                    setProfName(matched[0]?.professor_name ?? "");
                  }
                }}
                className="field-input"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="s-sess" className="mb-1 block text-xs font-medium">
                Session *
              </label>
              <select
                id="s-sess"
                value={sessionId}
                onChange={(e) => {
                  const nextSessId = e.target.value;
                  setSessionId(nextSessId);
                  if (editingId) {
                    const matched = offerings.filter(
                      (o) =>
                        o.subject_id === editingId &&
                        o.semester_id === semesterId &&
                        o.session_id === nextSessId
                    );
                    setSelectedBranches(Array.from(new Set(matched.map((o) => o.branch_id))));
                    setProfName(matched[0]?.professor_name ?? "");
                  }
                }}
                className="field-input"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="s-credits" className="mb-1 block text-xs font-medium">
                Credits
              </label>
              <input
                id="s-credits"
                type="number"
                step="0.5"
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="s-prof" className="mb-1 block text-xs font-medium">
                Professor (optional)
              </label>
              <input
                id="s-prof"
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="field-input"
              />
            </div>
          </div>

          <fieldset>
            <legend className="text-xs font-medium">Offer this subject to branches:</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {branches.map((branch) => {
                const checked = selectedBranches.includes(branch.id);
                return (
                  <label
                    key={branch.id}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium"
                    style={{
                      borderColor: checked ? "var(--accent)" : "var(--border)",
                      backgroundColor: checked ? "var(--accent-soft)" : "var(--surface)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBranch(branch.id)}
                      className="h-3.5 w-3.5"
                    />
                    {branch.short_label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <button type="submit" disabled={busy} className="btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {editingId ? "Update Subject" : "Save Subject & Link Branches"}
          </button>
        </form>
      </section>

      {/* Current subjects overview */}
      <section className="surface-card p-5 sm:p-6">
        <h2 className="text-base font-semibold">Existing Subjects ({subjects.length})</h2>
        <div className="mt-3 divide-y divide-[var(--border)]" style={{ borderColor: "var(--border)" }}>
          {subjects.length === 0 ? (
            <p className="py-4 text-xs" style={{ color: "var(--fg-muted)" }}>
              No subjects added yet.
            </p>
          ) : (
            subjects.map((subject) => {
              const linked = offerings.filter((o) => o.subject_id === subject.id);
              const linkedBranches = Array.from(
                new Set(linked.map((o) => o.branch?.short_label).filter(Boolean))
              );
              return (
                <div key={subject.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="text-sm font-medium">
                      {subject.code && (
                        <span className="font-mono text-xs mr-2" style={{ color: "var(--accent)" }}>
                          {subject.code}
                        </span>
                      )}
                      {subject.name}
                      <span className="ml-2 text-xs" style={{ color: "var(--fg-muted)" }}>
                        ({subject.short_name})
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {linkedBranches.map((label) => (
                      <Badge key={label} tone="neutral">
                        {label}
                      </Badge>
                    ))}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Edit ${subject.name}`}
                      onClick={() => startEdit(subject)}
                      className="rounded p-1 transition-colors hover:bg-[var(--surface-muted)] disabled:opacity-40"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Delete ${subject.name}`}
                      onClick={async () => {
                        if (busyRef.current) return;
                        if (
                          !window.confirm(
                            `Delete "${subject.name}"${subject.code ? ` (${subject.code})` : ""} and all its linked notes, homework, assignments, syllabus, questions, and exams?`
                          )
                        ) {
                          return;
                        }
                        busyRef.current = true;
                        setBusy(true);
                        setFeedback(null);
                        try {
                          const res = await deleteSubjectAction(subject.id, subject.name);
                          setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                          if (res.ok && editingId === subject.id) {
                            resetForm();
                          }
                          router.refresh();
                        } catch {
                          setFeedback({ tone: "danger", text: "Network error while deleting subject. Please try again." });
                        } finally {
                          busyRef.current = false;
                          setBusy(false);
                        }
                      }}
                      className="rounded p-1 transition-colors hover:bg-[var(--surface-muted)] disabled:opacity-40"
                      style={{ color: "var(--status-danger)" }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Semesters + Sessions */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-card p-5 sm:p-6">
          <h2 className="text-base font-semibold">Semesters (1–8)</h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
            Activate new semesters as your batch progresses.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {semesters.map((sem) => (
              <button
                key={sem.id}
                type="button"
                disabled={busy}
                onClick={() => handleToggleSem(sem)}
                className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
                style={{ borderColor: "var(--border)" }}
              >
                <span>{sem.label}</span>
                <Badge tone={sem.is_active ? "success" : "neutral"}>
                  {sem.is_active ? "Active" : "Soon"}
                </Badge>
              </button>
            ))}
          </div>
        </section>

        <section className="surface-card p-5 sm:p-6">
          <h2 className="text-base font-semibold">Academic Sessions</h2>
          <p className="mt-0.5 text-xs" style={{ color: "var(--fg-muted)" }}>
            Switch the active session or delete unused ones.
          </p>
          <ul className="mt-3 divide-y divide-[var(--border)]" style={{ borderColor: "var(--border)" }}>
            {sessions.map((sess) => {
              const canDelete = !sess.is_current && sessions.length > 1;
              return (
                <li
                  key={sess.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium">{sess.label}</span>
                    {sess.is_current && <Badge tone="accent">Current</Badge>}
                  </div>
                  <div className="flex items-center gap-2">
                    {!sess.is_current && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (busyRef.current) return;
                          busyRef.current = true;
                          setBusy(true);
                          setFeedback(null);
                          try {
                            const res = await setCurrentSessionAction(sess.id, sess.label);
                            setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                            router.refresh();
                          } catch {
                            setFeedback({ tone: "danger", text: "Network error while switching session. Please try again." });
                          } finally {
                            busyRef.current = false;
                            setBusy(false);
                          }
                        }}
                        className="btn-secondary px-2.5 py-1 text-xs"
                      >
                        Set Current
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canDelete || busy}
                      aria-label={`Delete session ${sess.label}`}
                      title={
                        sess.is_current
                          ? "Switch another session to Current before deleting"
                          : `Delete session ${sess.label}`
                      }
                      onClick={async () => {
                        if (busyRef.current) return;
                        if (
                          !window.confirm(
                            `Delete academic session "${sess.label}" and any content linked to it?`
                          )
                        ) {
                          return;
                        }
                        busyRef.current = true;
                        setBusy(true);
                        setFeedback(null);
                        try {
                          const res = await deleteSessionAction(sess.id, sess.label);
                          setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
                          if (res.ok && sessionId === sess.id) {
                            const fallback =
                              sessions.find((s) => s.id !== sess.id && s.is_current) ??
                              sessions.find((s) => s.id !== sess.id);
                            setSessionId(fallback?.id ?? "");
                          }
                          router.refresh();
                        } catch {
                          setFeedback({ tone: "danger", text: "Network error while deleting session. Please try again." });
                        } finally {
                          busyRef.current = false;
                          setBusy(false);
                        }
                      }}
                      className="rounded p-1.5 transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40"
                      style={{ color: "var(--status-danger)" }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <form onSubmit={handleAddSession} className="mt-4 space-y-3 border-t pt-4" style={{ borderColor: "var(--border)" }}>
            <input
              type="text"
              required
              value={newSession}
              onChange={(e) => setNewSession(e.target.value)}
              placeholder="e.g. 2027-28"
              className="field-input font-mono"
            />
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={makeCurrent}
                onChange={(e) => setMakeCurrent(e.target.checked)}
              />
              Set as current active session
            </label>
            <button type="submit" disabled={busy} className="btn-secondary text-xs">
              Add Session
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

