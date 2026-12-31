"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  Copy,
  FolderPlus,
  ListPlus,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ModalDialog } from "@/components/ui/dialog";
import {
  bulkCreateSyllabusTopicsAction,
  deleteOrRequestDeleteAction,
  importSyllabusFromBranchAction,
  quickUpdateSyllabusStatusAction,
  saveContentAction,
} from "@/lib/actions/admin";
import type {
  AcademicSession,
  AdminRole,
  Branch,
  Semester,
  Subject,
  SyllabusStatus,
  SyllabusTopic,
} from "@/types/database";

interface TopicRow extends SyllabusTopic {
  semester?: Semester | null;
  branch?: Branch | null;
}

export interface SubjectOfferingScope {
  subject_id: string;
  branch_id: string;
  semester_id: string;
  session_id: string;
}

export function SyllabusManager({
  role,
  items,
  branches,
  semesters,
  sessions,
  subjects,
  offerings = [],
  hasAllBranchesAccess = true,
}: {
  role: AdminRole;
  items: TopicRow[];
  branches: Branch[];
  semesters: Semester[];
  sessions: AcademicSession[];
  subjects: Subject[];
  offerings?: SubjectOfferingScope[];
  hasAllBranchesAccess?: boolean;
}) {
  const router = useRouter();
  const isMain = role === "main_admin";
  const currentSession = sessions.find((s) => s.is_current) ?? sessions[0];
  const defaultSem = semesters.find((s) => s.is_default) ?? semesters[0];
  const allBranchIds = useMemo(() => branches.map((b) => b.id), [branches]);

  // Category & filter state
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("all");
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>("all");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | SyllabusStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Async states
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Collapse/expand state per unit key (`subjectId::unitNumber`)
  const [openUnits, setOpenUnits] = useState<Record<string, boolean>>({});
  const forceAllUnitsOpen = searchQuery.trim().length > 0;

  // Inline quick-add per unit key (`subjectId::unitNumber`)
  const [inlineUnitKey, setInlineUnitKey] = useState<string | null>(null);
  const [inlineTitle, setInlineTitle] = useState("");
  const [inlineNotes, setInlineNotes] = useState("");
  const [inlineStatus, setInlineStatus] = useState<SyllabusStatus>("upcoming");
  const [inlineSaving, setInlineSaving] = useState(false);

  // Full Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TopicRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [formUseUnits, setFormUseUnits] = useState(false);
  const [formState, setFormState] = useState<{
    session_id: string;
    semester_id: string;
    branch_ids: string[];
    subject_id: string;
    unit_number: number;
    unit_title: string;
    topic_title: string;
    notes: string;
    status: SyllabusStatus;
    sort_order: number;
  }>({
    session_id: currentSession?.id ?? "",
    semester_id: defaultSem?.id ?? "",
    branch_ids: allBranchIds,
    subject_id: subjects[0]?.id ?? "",
    unit_number: 1,
    unit_title: "",
    topic_title: "",
    notes: "",
    status: "upcoming",
    sort_order: 0,
  });

  // Bulk Add modal state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkUseUnits, setBulkUseUnits] = useState(false);
  const [bulkState, setBulkState] = useState<{
    session_id: string;
    semester_id: string;
    branch_ids: string[];
    subject_id: string;
    unit_number: number;
    unit_title: string;
    status: SyllabusStatus;
    topics_text: string;
  }>({
    session_id: currentSession?.id ?? "",
    semester_id: defaultSem?.id ?? "",
    branch_ids: allBranchIds,
    subject_id: subjects[0]?.id ?? "",
    unit_number: 1,
    unit_title: "",
    status: "upcoming",
    topics_text: "",
  });

  // Import from another branch modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importSaving, setImportSaving] = useState(false);
  const [importState, setImportState] = useState<{
    session_id: string;
    subject_id: string;
    source_semester_id: string;
    source_branch_id: string;
    target_semester_id: string;
    target_branch_ids: string[];
    reset_status: boolean;
    skip_duplicates: boolean;
  }>({
    session_id: currentSession?.id ?? "",
    subject_id: subjects[0]?.id ?? "",
    source_semester_id: defaultSem?.id ?? "",
    source_branch_id: branches[0]?.id ?? "",
    target_semester_id: defaultSem?.id ?? "",
    target_branch_ids: [],
    reset_status: true,
    skip_duplicates: true,
  });

  const itemMatchesBranch = (item: TopicRow, branchId: string): boolean => {
    if (branchId === "all") return true;
    if (Array.isArray(item.branch_ids) && item.branch_ids.length > 0) {
      return item.branch_ids.includes(branchId);
    }
    if (item.branch_id) return item.branch_id === branchId;
    return true; // applies to all branches
  };

  const formatBranchLabel = (item: TopicRow): string | null => {
    const ids =
      Array.isArray(item.branch_ids) && item.branch_ids.length > 0
        ? item.branch_ids
        : item.branch_id
          ? [item.branch_id]
          : null;
    if (!ids || ids.length === 0 || (hasAllBranchesAccess && ids.length === branches.length)) {
      return null; // All branches — keep row clean
    }
    return ids
      .map((id) => branches.find((b) => b.id === id)?.short_label)
      .filter(Boolean)
      .join(" · ");
  };

  const hasOfferingRules = offerings.length > 0;

  const getOfferedBranchIds = (
    subjectId: string,
    semesterId: string,
    sessionId?: string
  ): string[] => {
    if (!hasOfferingRules) return allBranchIds;
    const set = new Set<string>();
    for (const o of offerings) {
      if (o.subject_id !== subjectId) continue;
      if (semesterId !== "all" && o.semester_id !== semesterId) continue;
      if (sessionId && o.session_id !== sessionId) continue;
      set.add(o.branch_id);
    }
    return branches.filter((b) => set.has(b.id)).map((b) => b.id);
  };

  const getOfferedSubjectsForScope = (
    semesterId: string,
    branchId: string,
    sessionId?: string
  ): Subject[] => {
    if (!hasOfferingRules) return subjects;
    const offeredIds = new Set<string>();
    for (const o of offerings) {
      if (sessionId && o.session_id !== sessionId) continue;
      if (semesterId !== "all" && o.semester_id !== semesterId) continue;
      if (branchId !== "all" && o.branch_id !== branchId) continue;
      offeredIds.add(o.subject_id);
    }
    return subjects.filter((s) => offeredIds.has(s.id));
  };

  // Pre-subject filtered pool so subject tab counts reflect semester/branch/status
  const baseFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedSemesterId !== "all" && item.semester_id !== selectedSemesterId) {
        return false;
      }
      if (!itemMatchesBranch(item, selectedBranchId)) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.topic_title} ${item.unit_title} ${item.notes ?? ""} ${item.subject?.short_name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedSemesterId, selectedBranchId, statusFilter, searchQuery]);

  const countsBySubject = useMemo(() => {
    const map = new Map<string, { total: number; completed: number; ongoing: number }>();
    for (const s of subjects) {
      map.set(s.id, { total: 0, completed: 0, ongoing: 0 });
    }
    for (const item of baseFiltered) {
      const entry = map.get(item.subject_id) ?? { total: 0, completed: 0, ongoing: 0 };
      entry.total += 1;
      if (item.status === "completed") entry.completed += 1;
      if (item.status === "ongoing") entry.ongoing += 1;
      map.set(item.subject_id, entry);
    }
    return map;
  }, [baseFiltered, subjects]);

  // Subjects offered for the current semester + branch filter (plus any with existing topics so nothing is hidden)
  const filterSubjects = useMemo(() => {
    if (!hasOfferingRules) return subjects;
    const offeredIds = new Set<string>();
    for (const o of offerings) {
      if (currentSession?.id && o.session_id !== currentSession.id) continue;
      if (selectedSemesterId !== "all" && o.semester_id !== selectedSemesterId) continue;
      if (selectedBranchId !== "all" && o.branch_id !== selectedBranchId) continue;
      offeredIds.add(o.subject_id);
    }
    return subjects.filter(
      (s) => offeredIds.has(s.id) || (countsBySubject.get(s.id)?.total ?? 0) > 0
    );
  }, [
    hasOfferingRules,
    offerings,
    currentSession?.id,
    selectedSemesterId,
    selectedBranchId,
    subjects,
    countsBySubject,
  ]);

  const effectiveSelectedSubjectId = useMemo(() => {
    if (selectedSubjectId === "all") return "all";
    return filterSubjects.some((s) => s.id === selectedSubjectId)
      ? selectedSubjectId
      : "all";
  }, [selectedSubjectId, filterSubjects]);

  const visibleSubjects = useMemo(() => {
    if (effectiveSelectedSubjectId !== "all") {
      return filterSubjects.filter((s) => s.id === effectiveSelectedSubjectId);
    }
    // Show offered subjects (with matching topics first) so empty offered subjects still have + Add Unit / Bulk Add
    return [...filterSubjects].sort((a, b) => {
      const countA = countsBySubject.get(a.id)?.total ?? 0;
      const countB = countsBySubject.get(b.id)?.total ?? 0;
      if (countA > 0 && countB === 0) return -1;
      if (countA === 0 && countB > 0) return 1;
      return 0;
    });
  }, [filterSubjects, effectiveSelectedSubjectId, countsBySubject]);

  const totalVisibleTopics = useMemo(
    () =>
      baseFiltered.filter(
        (i) =>
          effectiveSelectedSubjectId === "all" ||
          i.subject_id === effectiveSelectedSubjectId
      ).length,
    [baseFiltered, effectiveSelectedSubjectId]
  );

  // Offering-scoped options for Create/Edit modal
  const formOfferedSubjects = useMemo(() => {
    const list = getOfferedSubjectsForScope(
      formState.semester_id,
      "all",
      formState.session_id || currentSession?.id
    );
    if (
      editingItem &&
      editingItem.subject_id &&
      !list.some((s) => s.id === editingItem.subject_id)
    ) {
      const existingSubj = subjects.find((s) => s.id === editingItem.subject_id);
      if (existingSubj) return [...list, existingSubj];
    }
    return list;
  }, [formState.semester_id, formState.session_id, currentSession?.id, editingItem, offerings, subjects]);

  const formOfferedBranchIds = useMemo(
    () =>
      formState.subject_id
        ? getOfferedBranchIds(
            formState.subject_id,
            formState.semester_id,
            formState.session_id || currentSession?.id
          )
        : [],
    [formState.subject_id, formState.semester_id, formState.session_id, currentSession?.id, offerings, branches]
  );

  const formOfferedBranches = useMemo(
    () => branches.filter((b) => formOfferedBranchIds.includes(b.id)),
    [branches, formOfferedBranchIds]
  );

  // Offering-scoped options for Bulk Add modal
  const bulkOfferedSubjects = useMemo(
    () =>
      getOfferedSubjectsForScope(
        bulkState.semester_id,
        "all",
        bulkState.session_id || currentSession?.id
      ),
    [bulkState.semester_id, bulkState.session_id, currentSession?.id, offerings, subjects]
  );

  const bulkOfferedBranchIds = useMemo(
    () =>
      bulkState.subject_id
        ? getOfferedBranchIds(
            bulkState.subject_id,
            bulkState.semester_id,
            bulkState.session_id || currentSession?.id
          )
        : [],
    [bulkState.subject_id, bulkState.semester_id, bulkState.session_id, currentSession?.id, offerings, branches]
  );

  const bulkOfferedBranches = useMemo(
    () => branches.filter((b) => bulkOfferedBranchIds.includes(b.id)),
    [branches, bulkOfferedBranchIds]
  );

  const formSelectedSubject = subjects.find((s) => s.id === formState.subject_id);
  const isFormSessional = formSelectedSubject?.category === "sessional";
  const bulkSelectedSubject = subjects.find((s) => s.id === bulkState.subject_id);
  const isBulkSessional = bulkSelectedSubject?.category === "sessional";

  const bulkLineCount = bulkState.topics_text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter(Boolean).length;

  // Derived helpers for Import from Another Branch modal
  const getDedupedTopicsForBranch = (
    sessionId: string,
    semesterId: string,
    subjectId: string,
    branchId: string
  ): TopicRow[] => {
    if (!subjectId || !semesterId || !branchId) return [];
    const seen = new Set<string>();
    const result: TopicRow[] = [];
    for (const item of items) {
      if (item.subject_id !== subjectId) continue;
      if (item.semester_id !== semesterId) continue;
      if (sessionId && item.session_id !== sessionId) continue;
      if (!itemMatchesBranch(item, branchId)) continue;
      const key = `${item.unit_number}::${item.topic_title.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(item);
    }
    return result;
  };

  const importSourceBranchOptions = useMemo(() => {
    return branches.map((b) => ({
      branch: b,
      count: getDedupedTopicsForBranch(
        importState.session_id,
        importState.source_semester_id,
        importState.subject_id,
        b.id
      ).length,
    }));
  }, [
    branches,
    items,
    importState.session_id,
    importState.source_semester_id,
    importState.subject_id,
  ]);

  const importTargetOfferedBranches = useMemo(() => {
    if (!importState.subject_id || !importState.target_semester_id) return [];
    const offeredIds = getOfferedBranchIds(
      importState.subject_id,
      importState.target_semester_id,
      importState.session_id || currentSession?.id
    );
    const sameSem = importState.source_semester_id === importState.target_semester_id;
    return branches.filter(
      (b) =>
        offeredIds.includes(b.id) &&
        (!sameSem || b.id !== importState.source_branch_id)
    );
  }, [
    branches,
    offerings,
    currentSession?.id,
    importState.subject_id,
    importState.target_semester_id,
    importState.source_semester_id,
    importState.source_branch_id,
    importState.session_id,
  ]);

  const importPreview = useMemo(() => {
    const sourceTopics = getDedupedTopicsForBranch(
      importState.session_id,
      importState.source_semester_id,
      importState.subject_id,
      importState.source_branch_id
    );
    const unitNumbers = new Set(sourceTopics.map((t) => t.unit_number));
    if (!importState.skip_duplicates || importState.target_branch_ids.length === 0) {
      return {
        totalSource: sourceTopics.length,
        unitCount: unitNumbers.size,
        newCount: sourceTopics.length,
        duplicateCount: 0,
      };
    }
    const existingTargetKeys = new Set<string>();
    for (const item of items) {
      if (item.subject_id !== importState.subject_id) continue;
      if (item.semester_id !== importState.target_semester_id) continue;
      if (importState.session_id && item.session_id !== importState.session_id) continue;
      if (importState.target_branch_ids.some((bid) => itemMatchesBranch(item, bid))) {
        existingTargetKeys.add(
          `${item.unit_number}::${item.topic_title.trim().toLowerCase()}`
        );
      }
    }
    const newTopics = sourceTopics.filter(
      (t) =>
        !existingTargetKeys.has(
          `${t.unit_number}::${t.topic_title.trim().toLowerCase()}`
        )
    );
    return {
      totalSource: sourceTopics.length,
      unitCount: unitNumbers.size,
      newCount: newTopics.length,
      duplicateCount: sourceTopics.length - newTopics.length,
    };
  }, [items, importState]);

  const getBranchIdsFromItem = (item: TopicRow | null): string[] => {
    if (!item) {
      return selectedBranchId !== "all" ? [selectedBranchId] : allBranchIds;
    }
    if (Array.isArray(item.branch_ids) && item.branch_ids.length > 0) {
      return item.branch_ids;
    }
    if (item.branch_id) return [item.branch_id];
    return allBranchIds;
  };

  const openCreateModal = (preset?: {
    subject_id?: string;
    unit_number?: number;
    unit_title?: string;
    semester_id?: string;
  }) => {
    const sessionId = currentSession?.id ?? "";
    const semesterId =
      preset?.semester_id ??
      (selectedSemesterId !== "all" ? selectedSemesterId : defaultSem?.id ?? "");
    const offeredForSem = getOfferedSubjectsForScope(semesterId, "all", sessionId);
    const fallbackSubjId = offeredForSem[0]?.id ?? filterSubjects[0]?.id ?? "";
    const subjId =
      preset?.subject_id ??
      (effectiveSelectedSubjectId !== "all" ? effectiveSelectedSubjectId : fallbackSubjId);
    const offeredBranchesForSubj = subjId
      ? getOfferedBranchIds(subjId, semesterId, sessionId)
      : [];
    const defaultBranches =
      selectedBranchId !== "all" && offeredBranchesForSubj.includes(selectedBranchId)
        ? [selectedBranchId]
        : offeredBranchesForSubj;

    const subjObj = subjects.find((s) => s.id === subjId);
    const isSessionalSubj = subjObj?.category === "sessional";
    const existingForSubj = items.filter((i) => i.subject_id === subjId);
    const maxUnit = existingForSubj.reduce((m, i) => Math.max(m, i.unit_number), 0);

    setEditingItem(null);
    setFormUseUnits(Boolean(preset?.unit_title && preset.unit_title !== "Sessional"));
    setFormState({
      session_id: sessionId,
      semester_id: semesterId,
      branch_ids: defaultBranches,
      subject_id: subjId,
      unit_number: isSessionalSubj
        ? (preset?.unit_number ?? 1)
        : (preset?.unit_number ?? (maxUnit > 0 ? maxUnit + 1 : 1)),
      unit_title: preset?.unit_title ?? (isSessionalSubj ? "Sessional" : ""),
      topic_title: "",
      notes: "",
      status: "upcoming",
      sort_order: existingForSubj.length,
    });
    setModalOpen(true);
  };

  const openEditModal = (item: TopicRow) => {
    const offeredForSubj = getOfferedBranchIds(
      item.subject_id,
      item.semester_id,
      item.session_id
    );
    const rawBranches = getBranchIdsFromItem(item);
    const validBranches = offeredForSubj.length > 0
      ? rawBranches.filter((id) => offeredForSubj.includes(id))
      : rawBranches;
    const subjObj = subjects.find((s) => s.id === item.subject_id);
    const isSessionalSubj = subjObj?.category === "sessional";
    setEditingItem(item);
    setFormUseUnits(
      !isSessionalSubj ||
        item.unit_number > 1 ||
        (item.unit_title.trim() !== "" && item.unit_title.trim() !== "Sessional")
    );
    setFormState({
      session_id: item.session_id,
      semester_id: item.semester_id,
      branch_ids: validBranches.length > 0 ? validBranches : offeredForSubj,
      subject_id: item.subject_id,
      unit_number: item.unit_number,
      unit_title: item.unit_title,
      topic_title: item.topic_title,
      notes: item.notes ?? "",
      status: item.status,
      sort_order: item.sort_order,
    });
    setModalOpen(true);
  };

  const openBulkModal = (preset?: {
    subject_id?: string;
    unit_number?: number;
    unit_title?: string;
    semester_id?: string;
  }) => {
    const sessionId = currentSession?.id ?? "";
    const semesterId =
      preset?.semester_id ??
      (selectedSemesterId !== "all" ? selectedSemesterId : defaultSem?.id ?? "");
    const offeredForSem = getOfferedSubjectsForScope(semesterId, "all", sessionId);
    const fallbackSubjId = offeredForSem[0]?.id ?? filterSubjects[0]?.id ?? "";
    const subjId =
      preset?.subject_id ??
      (effectiveSelectedSubjectId !== "all" ? effectiveSelectedSubjectId : fallbackSubjId);
    const offeredBranchesForSubj = subjId
      ? getOfferedBranchIds(subjId, semesterId, sessionId)
      : [];
    const defaultBranches =
      selectedBranchId !== "all" && offeredBranchesForSubj.includes(selectedBranchId)
        ? [selectedBranchId]
        : offeredBranchesForSubj;

    const subjObj = subjects.find((s) => s.id === subjId);
    const isSessionalSubj = subjObj?.category === "sessional";
    setBulkUseUnits(Boolean(preset?.unit_title && preset.unit_title !== "Sessional"));
    setBulkState({
      session_id: sessionId,
      semester_id: semesterId,
      branch_ids: defaultBranches,
      subject_id: subjId,
      unit_number: preset?.unit_number ?? 1,
      unit_title: preset?.unit_title ?? (isSessionalSubj ? "Sessional" : ""),
      status: "upcoming",
      topics_text: "",
    });
    setBulkOpen(true);
  };

  const openImportModal = (preset?: { subject_id?: string }) => {
    const sessionId = currentSession?.id ?? "";
    const targetSemId =
      selectedSemesterId !== "all" ? selectedSemesterId : defaultSem?.id ?? "";
    const subjId =
      preset?.subject_id ??
      (effectiveSelectedSubjectId !== "all"
        ? effectiveSelectedSubjectId
        : filterSubjects[0]?.id ?? subjects[0]?.id ?? "");

    // Find best source semester + branch that already has topics for this subject
    let sourceSemId = targetSemId;
    let sourceBranchId = "";
    const findBranchWithTopics = (semId: string) =>
      branches.find(
        (b) =>
          (selectedBranchId === "all" || b.id !== selectedBranchId || semId !== targetSemId) &&
          getDedupedTopicsForBranch(sessionId, semId, subjId, b.id).length > 0
      )?.id ?? "";

    sourceBranchId = findBranchWithTopics(targetSemId);
    if (!sourceBranchId) {
      for (const sem of semesters) {
        const match = findBranchWithTopics(sem.id);
        if (match) {
          sourceSemId = sem.id;
          sourceBranchId = match;
          break;
        }
      }
    }
    if (!sourceBranchId) {
      sourceBranchId =
        branches.find((b) => b.id !== selectedBranchId)?.id ?? branches[0]?.id ?? "";
    }

    const offeredTargetIds = subjId
      ? getOfferedBranchIds(subjId, targetSemId, sessionId).filter(
          (id) => sourceSemId !== targetSemId || id !== sourceBranchId
        )
      : [];
    const defaultTargetIds =
      selectedBranchId !== "all" && offeredTargetIds.includes(selectedBranchId)
        ? [selectedBranchId]
        : offeredTargetIds.slice(0, 1);

    setImportState({
      session_id: sessionId,
      subject_id: subjId,
      source_semester_id: sourceSemId,
      source_branch_id: sourceBranchId,
      target_semester_id: targetSemId,
      target_branch_ids: defaultTargetIds,
      reset_status: true,
      skip_duplicates: true,
    });
    setImportOpen(true);
  };

  const toggleBranch = (
    list: string[],
    branchId: string,
    setter: (next: string[]) => void
  ) => {
    setter(
      list.includes(branchId)
        ? list.filter((id) => id !== branchId)
        : [...list, branchId]
    );
  };

  const handleSave = async (submitMode: "draft" | "pending" | "publish") => {
    if (formState.branch_ids.length === 0) {
      setFeedback({ tone: "danger", text: "Select at least one branch." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const isAllSelected =
        hasAllBranchesAccess &&
        branches.length > 0 &&
        formState.branch_ids.length === branches.length;
      const flatSessional = isFormSessional && !formUseUnits;
      const res = await saveContentAction({
        entityType: "syllabus_topics",
        targetId: editingItem?.id ?? null,
        submitMode,
        payload: {
          ...formState,
          unit_number: flatSessional ? 1 : formState.unit_number,
          unit_title: flatSessional ? "Sessional" : formState.unit_title,
          branch_ids: isAllSelected ? null : formState.branch_ids,
          branch_id:
            !isAllSelected && formState.branch_ids.length === 1
              ? formState.branch_ids[0]
              : null,
          notes: formState.notes.trim() || null,
        },
        uploadedFiles: [],
        removedDocumentIds: [],
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        setModalOpen(false);
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleInlineAdd = async (
    e: React.FormEvent,
    unitInfo: {
      subject_id: string;
      semester_id: string;
      session_id: string;
      branch_ids: string[] | null;
      unit_number: number;
      unit_title: string;
      nextSortOrder: number;
    }
  ) => {
    e.preventDefault();
    if (!inlineTitle.trim()) return;
    setInlineSaving(true);
    setFeedback(null);
    try {
      const res = await saveContentAction({
        entityType: "syllabus_topics",
        targetId: null,
        submitMode: isMain ? "publish" : "pending",
        payload: {
          session_id: unitInfo.session_id,
          semester_id: unitInfo.semester_id,
          branch_ids: unitInfo.branch_ids,
          branch_id:
            unitInfo.branch_ids && unitInfo.branch_ids.length === 1
              ? unitInfo.branch_ids[0]
              : null,
          subject_id: unitInfo.subject_id,
          unit_number: unitInfo.unit_number,
          unit_title: unitInfo.unit_title,
          topic_title: inlineTitle.trim(),
          notes: inlineNotes.trim() || null,
          status: inlineStatus,
          sort_order: unitInfo.nextSortOrder,
        },
        uploadedFiles: [],
        removedDocumentIds: [],
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        setInlineTitle("");
        setInlineNotes("");
        router.refresh();
      }
    } finally {
      setInlineSaving(false);
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkState.branch_ids.length === 0) {
      setFeedback({ tone: "danger", text: "Select at least one branch." });
      return;
    }
    setBulkSaving(true);
    setFeedback(null);
    try {
      const isAllSelected =
        hasAllBranchesAccess &&
        branches.length > 0 &&
        bulkState.branch_ids.length === branches.length;
      const flatBulkSessional = isBulkSessional && !bulkUseUnits;
      const res = await bulkCreateSyllabusTopicsAction({
        session_id: bulkState.session_id,
        semester_id: bulkState.semester_id,
        branch_ids: isAllSelected ? null : bulkState.branch_ids,
        subject_id: bulkState.subject_id,
        unit_number: flatBulkSessional ? 1 : bulkState.unit_number,
        unit_title: flatBulkSessional ? "Sessional" : bulkState.unit_title,
        status: bulkState.status,
        topics_text: bulkState.topics_text,
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        setBulkState((prev) => ({ ...prev, topics_text: "" }));
        setBulkOpen(false);
        router.refresh();
      }
    } finally {
      setBulkSaving(false);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (importState.target_branch_ids.length === 0) {
      setFeedback({ tone: "danger", text: "Select at least one target branch." });
      return;
    }
    setImportSaving(true);
    setFeedback(null);
    try {
      const res = await importSyllabusFromBranchAction({
        session_id: importState.session_id,
        subject_id: importState.subject_id,
        source_semester_id: importState.source_semester_id,
        source_branch_id: importState.source_branch_id,
        target_semester_id: importState.target_semester_id,
        target_branch_ids: importState.target_branch_ids,
        reset_status: importState.reset_status,
        skip_duplicates: importState.skip_duplicates,
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      if (res.ok) {
        setImportOpen(false);
        router.refresh();
      }
    } finally {
      setImportSaving(false);
    }
  };

  const handleQuickStatus = async (topicId: string, status: SyllabusStatus) => {
    setStatusBusyId(topicId);
    setFeedback(null);
    try {
      const res = await quickUpdateSyllabusStatusAction({ topicId, status });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      router.refresh();
    } finally {
      setStatusBusyId(null);
    }
  };

  const handleDelete = async (item: TopicRow) => {
    const label = `Unit ${item.unit_number}: ${item.topic_title}`;
    const promptMsg = isMain
      ? `Delete "${label}" permanently from the live syllabus?`
      : `Send a delete request for "${label}" to Main Admin?`;
    if (!window.confirm(promptMsg)) return;

    setDeletingId(item.id);
    setFeedback(null);
    try {
      const res = await deleteOrRequestDeleteAction({
        entityType: "syllabus_topics",
        targetId: item.id,
        sessionId: item.session_id,
        semesterId: item.semester_id,
        branchId: item.branch_id ?? null,
        branchIds: item.branch_ids ?? null,
        subjectId: item.subject_id,
        label,
      });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Syllabus</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
            {isMain
              ? "Organized by subject and unit. Pick a subject below to add or update topics quickly."
              : "Your syllabus edits stay queued in Pending Approvals until Main Admin approves them."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openImportModal()}
            className="btn-secondary text-xs"
          >
            <Copy className="h-4 w-4" />
            Import from Branch
          </button>
          <button
            type="button"
            onClick={() => openBulkModal()}
            className="btn-secondary text-xs"
          >
            <ListPlus className="h-4 w-4" />
            Bulk Add
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="btn-primary text-xs"
          >
            <FolderPlus className="h-4 w-4" />
            New Unit / Topic
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-sm font-medium"
          style={{
            backgroundColor:
              feedback.tone === "success"
                ? "var(--status-success-bg)"
                : "var(--status-danger-bg)",
            borderColor:
              feedback.tone === "success"
                ? "color-mix(in srgb, var(--status-success) 25%, transparent)"
                : "color-mix(in srgb, var(--status-danger) 25%, transparent)",
            color:
              feedback.tone === "success"
                ? "var(--status-success)"
                : "var(--status-danger)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Subject category pills */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={effectiveSelectedSubjectId === "all"}
            onClick={() => setSelectedSubjectId("all")}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor:
                effectiveSelectedSubjectId === "all" ? "var(--accent)" : "var(--surface)",
              borderColor:
                effectiveSelectedSubjectId === "all" ? "var(--accent)" : "var(--border)",
              color:
                effectiveSelectedSubjectId === "all" ? "var(--accent-fg)" : "var(--fg)",
            }}
          >
            <span>All Subjects</span>
            <span className="font-mono opacity-80">({baseFiltered.length})</span>
          </button>

          {filterSubjects.map((subj) => {
            const count = countsBySubject.get(subj.id)?.total ?? 0;
            const active = effectiveSelectedSubjectId === subj.id;
            return (
              <button
                key={subj.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedSubjectId(subj.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: active ? "var(--accent)" : "var(--surface)",
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  color: active ? "var(--accent-fg)" : "var(--fg-muted)",
                }}
              >
                <span>{subj.short_name}</span>
                <span className="font-mono opacity-80">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Compact secondary filter row */}
        <div className="grid gap-2 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--fg-muted)" }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search unit or topic..."
              aria-label="Search syllabus topics"
              className="field-input field-input-search"
            />
          </div>

          <select
            aria-label="Filter by semester"
            value={selectedSemesterId}
            onChange={(e) => setSelectedSemesterId(e.target.value)}
            className="field-input"
          >
            <option value="all">All semesters</option>
            {semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              aria-label="Filter by branch"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="field-input"
            >
              <option value="all">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.short_label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | SyllabusStatus)}
              className="field-input"
            >
              <option value="all">All status</option>
              <option value="upcoming">Soon</option>
              <option value="ongoing">Ongoing</option>
              <option value="completed">Done</option>
            </select>
          </div>
        </div>
      </div>

      {/* Categorized Subject -> Unit -> Topics View */}
      {subjects.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No subjects added yet.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Add subjects first in Branches &amp; Subjects, then organize their syllabus here.
          </p>
        </div>
      ) : visibleSubjects.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">No subjects are offered for this filter.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Link subjects to this branch and semester in Branches &amp; Subjects first, or switch filters above.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {totalVisibleTopics === 0 && (searchQuery || statusFilter !== "all") && (
            <div className="surface-card px-6 py-8 text-center">
              <p className="text-sm font-medium">No topics match your current filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setSelectedBranchId("all");
                  setSelectedSemesterId("all");
                }}
                className="btn-secondary mt-3 text-xs"
              >
                Clear filters
              </button>
            </div>
          )}

          {visibleSubjects.map((subject) => {
            const subjectTopics = baseFiltered
              .filter((t) => t.subject_id === subject.id)
              .sort(
                (a, b) =>
                  a.unit_number - b.unit_number ||
                  a.sort_order - b.sort_order ||
                  a.created_at.localeCompare(b.created_at)
              );

            const st = countsBySubject.get(subject.id) ?? {
              total: 0,
              completed: 0,
              ongoing: 0,
            };
            const pct = st.total > 0 ? Math.round((st.completed / st.total) * 100) : 0;

            // Group by unit number + unit title
            const unitMap = new Map<
              string,
              {
                key: string;
                unit_number: number;
                unit_title: string;
                semester_id: string;
                session_id: string;
                branch_ids: string[] | null;
                topics: TopicRow[];
              }
            >();
            for (const topic of subjectTopics) {
              const key = `${subject.id}::${topic.unit_number}::${topic.unit_title}`;
              const existing = unitMap.get(key);
              if (existing) {
                existing.topics.push(topic);
              } else {
                unitMap.set(key, {
                  key,
                  unit_number: topic.unit_number,
                  unit_title: topic.unit_title,
                  semester_id: topic.semester_id,
                  session_id: topic.session_id,
                  branch_ids:
                    Array.isArray(topic.branch_ids) && topic.branch_ids.length > 0
                      ? topic.branch_ids
                      : topic.branch_id
                        ? [topic.branch_id]
                        : null,
                  topics: [topic],
                });
              }
            }
            const units = Array.from(unitMap.values());

            return (
              <section key={subject.id} className="surface-card overflow-hidden">
                {/* Subject Header */}
                <div
                  className="flex flex-col justify-between gap-3 border-b px-5 py-4 sm:flex-row sm:items-center"
                  style={{
                    backgroundColor: "var(--surface-muted)",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">{subject.name}</h2>
                      {subject.category === "sessional" && (
                        <Badge tone="accent">Sessional</Badge>
                      )}
                      {subject.code && (
                        <Badge tone="neutral" className="font-mono">
                          {subject.code}
                        </Badge>
                      )}
                      <span
                        className="font-mono text-xs font-semibold"
                        style={{ color: "var(--accent)" }}
                      >
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      <progress
                        value={pct}
                        max={100}
                        className="h-1.5 w-36 overflow-hidden rounded-full sm:w-48"
                      />
                      <span
                        className="font-mono text-[11px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {st.completed}/{st.total} done · {st.ongoing} ongoing
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {units.length > 0 && (() => {
                      const allSubjectUnitsOpen = units.every(
                        (u) => openUnits[u.key] ?? forceAllUnitsOpen
                      );
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            const nextVal = !allSubjectUnitsOpen;
                            setOpenUnits((prev) => {
                              const next = { ...prev };
                              for (const u of units) next[u.key] = nextVal;
                              return next;
                            });
                          }}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          <ChevronDown
                            className="h-3.5 w-3.5 transition-transform duration-200"
                            style={{
                              transform: allSubjectUnitsOpen
                                ? "rotate(180deg)"
                                : "rotate(0deg)",
                            }}
                          />
                          {allSubjectUnitsOpen ? "Collapse all" : "Expand all"}
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => openImportModal({ subject_id: subject.id })}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Import
                    </button>
                    <button
                      type="button"
                      onClick={() => openBulkModal({ subject_id: subject.id })}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <ListPlus className="h-3.5 w-3.5" />
                      Bulk Add
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateModal({ subject_id: subject.id })}
                      className="btn-primary px-2.5 py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {subject.category === "sessional" ? "Add Item" : "Add Unit"}
                    </button>
                  </div>
                </div>

                {/* Units list */}
                {units.length === 0 ? (
                  <div className="px-5 py-7 text-center">
                    <p className="text-sm font-medium">
                      No syllabus added for {subject.short_name} yet.
                    </p>
                    <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
                      Click &ldquo;Add Unit&rdquo; or &ldquo;Bulk Add&rdquo; above to add topics cleanly under Unit 1, Unit 2, etc.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                    {units.map((unit) => {
                      const doneCount = unit.topics.filter(
                        (t) => t.status === "completed"
                      ).length;
                      const isInlineOpen = inlineUnitKey === unit.key;
                      const isUnitOpen =
                        openUnits[unit.key] !== undefined
                          ? openUnits[unit.key]
                          : forceAllUnitsOpen;

                      return (
                        <div key={unit.key} className="p-4 sm:p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              aria-expanded={isUnitOpen}
                              onClick={() =>
                                setOpenUnits((prev) => ({
                                  ...prev,
                                  [unit.key]: !isUnitOpen,
                                }))
                              }
                              className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-md py-0.5 text-left transition-colors hover:opacity-85"
                            >
                              <ChevronDown
                                className="h-4 w-4 shrink-0 transition-transform duration-200"
                                style={{
                                  color: "var(--fg-muted)",
                                  transform: isUnitOpen
                                    ? "rotate(180deg)"
                                    : "rotate(0deg)",
                                }}
                              />
                              <Badge tone="accent" className="font-mono">
                                Unit {unit.unit_number}
                              </Badge>
                              <h3 className="text-sm font-semibold">
                                {unit.unit_title}
                              </h3>
                              <span
                                className="font-mono text-[11px]"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                {doneCount}/{unit.topics.length} done
                              </span>
                            </button>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextInline = isInlineOpen ? null : unit.key;
                                  setInlineUnitKey(nextInline);
                                  if (nextInline) {
                                    setOpenUnits((prev) => ({
                                      ...prev,
                                      [unit.key]: true,
                                    }));
                                  }
                                  setInlineTitle("");
                                  setInlineNotes("");
                                  setInlineStatus("upcoming");
                                }}
                                className="btn-secondary px-2.5 py-1 text-[11px]"
                              >
                                {isInlineOpen ? (
                                  <>
                                    <X className="h-3 w-3" />
                                    Close
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3 w-3" />
                                    Add Topic
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openBulkModal({
                                    subject_id: subject.id,
                                    unit_number: unit.unit_number,
                                    unit_title: unit.unit_title,
                                    semester_id: unit.semester_id,
                                  })
                                }
                                className="btn-secondary px-2.5 py-1 text-[11px]"
                              >
                                <ListPlus className="h-3 w-3" />
                                Bulk
                              </button>
                            </div>
                          </div>

                          {/* Topic rows inside unit */}
                          {isUnitOpen && (
                          <ul className="mt-3 space-y-2">
                            {unit.topics.map((topic) => {
                              const branchBadge = formatBranchLabel(topic);
                              const busyStatus = statusBusyId === topic.id;
                              const busyDelete = deletingId === topic.id;

                              return (
                                <li
                                  key={topic.id}
                                  className="flex flex-col justify-between gap-2.5 rounded-lg border px-3.5 py-2.5 sm:flex-row sm:items-center"
                                  style={{ borderColor: "var(--border)" }}
                                >
                                  <div className="flex min-w-0 items-start gap-2.5">
                                    {topic.status === "completed" ? (
                                      <CheckCircle2
                                        className="mt-0.5 h-4 w-4 shrink-0"
                                        style={{ color: "var(--status-success)" }}
                                      />
                                    ) : topic.status === "ongoing" ? (
                                      <Clock
                                        className="mt-0.5 h-4 w-4 shrink-0"
                                        style={{ color: "var(--status-warn)" }}
                                      />
                                    ) : (
                                      <Circle
                                        className="mt-0.5 h-4 w-4 shrink-0"
                                        style={{ color: "var(--fg-muted)" }}
                                      />
                                    )}
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-sm font-medium">
                                          {topic.topic_title}
                                        </span>
                                        {branchBadge && (
                                          <Badge tone="neutral">{branchBadge}</Badge>
                                        )}
                                      </div>
                                      {topic.notes && (
                                        <p
                                          className="mt-0.5 text-xs"
                                          style={{ color: "var(--fg-muted)" }}
                                        >
                                          {topic.notes}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                    <div
                                      role="group"
                                      aria-label={`Status for ${topic.topic_title}`}
                                      className="inline-flex items-center rounded-md border p-0.5"
                                      style={{
                                        backgroundColor: "var(--surface-muted)",
                                        borderColor: "var(--border)",
                                      }}
                                    >
                                      {busyStatus && (
                                        <Loader2
                                          className="mx-1.5 h-3 w-3 animate-spin"
                                          style={{ color: "var(--accent)" }}
                                        />
                                      )}
                                      {(["upcoming", "ongoing", "completed"] as const).map(
                                        (opt) => {
                                          const active = topic.status === opt;
                                          const label =
                                            opt === "upcoming"
                                              ? "Soon"
                                              : opt === "ongoing"
                                                ? "Ongoing"
                                                : "Done";
                                          return (
                                            <button
                                              key={opt}
                                              type="button"
                                              disabled={busyStatus || active}
                                              onClick={() =>
                                                handleQuickStatus(topic.id, opt)
                                              }
                                              className="rounded px-2 py-1 text-[11px] font-medium transition-colors disabled:cursor-default"
                                              style={{
                                                backgroundColor: active
                                                  ? opt === "completed"
                                                    ? "var(--status-success-bg)"
                                                    : opt === "ongoing"
                                                      ? "var(--status-warn-bg)"
                                                      : "var(--surface)"
                                                  : "transparent",
                                                color: active
                                                  ? opt === "completed"
                                                    ? "var(--status-success)"
                                                    : opt === "ongoing"
                                                      ? "var(--status-warn)"
                                                      : "var(--fg)"
                                                  : "var(--fg-muted)",
                                              }}
                                            >
                                              {label}
                                            </button>
                                          );
                                        }
                                      )}
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => openEditModal(topic)}
                                      aria-label={`Edit ${topic.topic_title}`}
                                      className="btn-secondary px-2 py-1.5 text-xs"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyDelete}
                                      onClick={() => handleDelete(topic)}
                                      aria-label={`Delete ${topic.topic_title}`}
                                      className="btn-danger px-2 py-1.5 text-xs"
                                    >
                                      {busyDelete ? (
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

                          {/* Inline Quick-Add form right inside this Unit */}
                          {isInlineOpen && (
                            <form
                              onSubmit={(e) =>
                                handleInlineAdd(e, {
                                  subject_id: subject.id,
                                  semester_id: unit.semester_id,
                                  session_id: unit.session_id,
                                  branch_ids: unit.branch_ids,
                                  unit_number: unit.unit_number,
                                  unit_title: unit.unit_title,
                                  nextSortOrder:
                                    unit.topics.reduce(
                                      (m, t) => Math.max(m, t.sort_order),
                                      0
                                    ) + 1,
                                })
                              }
                              className="mt-3 flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center"
                              style={{
                                backgroundColor: "var(--surface-muted)",
                                borderColor: "var(--accent-border)",
                              }}
                            >
                              <input
                                type="text"
                                required
                                autoFocus
                                value={inlineTitle}
                                onChange={(e) => setInlineTitle(e.target.value)}
                                placeholder={`New topic for Unit ${unit.unit_number}…`}
                                className="field-input flex-1"
                              />
                              <input
                                type="text"
                                value={inlineNotes}
                                onChange={(e) => setInlineNotes(e.target.value)}
                                placeholder="Short note (optional)"
                                className="field-input sm:w-44"
                              />
                              <select
                                aria-label="Initial topic status"
                                value={inlineStatus}
                                onChange={(e) =>
                                  setInlineStatus(e.target.value as SyllabusStatus)
                                }
                                className="field-input sm:w-28"
                              >
                                <option value="upcoming">Soon</option>
                                <option value="ongoing">Ongoing</option>
                                <option value="completed">Done</option>
                              </select>
                              <button
                                type="submit"
                                disabled={inlineSaving}
                                className="btn-primary shrink-0 text-xs"
                              >
                                {inlineSaving ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Plus className="h-3.5 w-3.5" />
                                )}
                                {inlineSaving ? "Adding…" : "Add"}
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Full Create / Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingItem
            ? isMain
              ? isFormSessional
                ? "Edit Sessional Item"
                : "Edit Syllabus Topic"
              : "Propose Edit — Syllabus Topic"
            : isFormSessional
              ? "Add Sessional Item"
              : "Add Syllabus Unit / Topic"
        }
        description={
          isMain
            ? "Publish directly to the student syllabus view."
            : "Changes stay in Pending Approvals until approved."
        }
        maxWidthClass="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(isMain ? "publish" : "pending");
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="s-subject" className="mb-1 block text-xs font-medium">
                Subject *
              </label>
              <select
                id="s-subject"
                required
                value={formState.subject_id}
                onChange={(e) => {
                  const nextSubj = e.target.value;
                  const nextOffered = nextSubj
                    ? getOfferedBranchIds(
                        nextSubj,
                        formState.semester_id,
                        formState.session_id || currentSession?.id
                      )
                    : [];
                  setFormState((p) => ({
                    ...p,
                    subject_id: nextSubj,
                    branch_ids: nextOffered,
                  }));
                }}
                className="field-input"
              >
                <option value="">Select subject</option>
                {formOfferedSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.short_name}
                    {s.code ? ` (${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="s-semester" className="mb-1 block text-xs font-medium">
                Semester *
              </label>
              <select
                id="s-semester"
                required
                value={formState.semester_id}
                onChange={(e) => {
                  const nextSem = e.target.value;
                  const nextSubs = getOfferedSubjectsForScope(
                    nextSem,
                    "all",
                    formState.session_id || currentSession?.id
                  );
                  const nextSubj = nextSubs.some((s) => s.id === formState.subject_id)
                    ? formState.subject_id
                    : nextSubs[0]?.id ?? "";
                  const nextOffered = nextSubj
                    ? getOfferedBranchIds(
                        nextSubj,
                        nextSem,
                        formState.session_id || currentSession?.id
                      )
                    : [];
                  setFormState((p) => ({
                    ...p,
                    semester_id: nextSem,
                    subject_id: nextSubj,
                    branch_ids: nextOffered,
                  }));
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
          </div>

          <fieldset>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <legend className="text-xs font-medium">Applies To Branches *</legend>
              {formOfferedBranchIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setFormState((p) => ({
                      ...p,
                      branch_ids:
                        p.branch_ids.length === formOfferedBranchIds.length
                          ? []
                          : formOfferedBranchIds,
                    }))
                  }
                  className="text-[11px] font-medium hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  {formState.branch_ids.length === formOfferedBranchIds.length
                    ? "Clear all"
                    : "Select all"}
                </button>
              )}
            </div>
            {formOfferedBranches.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--status-warn)" }}>
                No branches offer this subject in the selected semester. Link it in Branches &amp; Subjects first.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {formOfferedBranches.map((b) => {
                  const selected = formState.branch_ids.includes(b.id);
                  return (
                    <label
                      key={b.id}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium"
                      style={{
                        borderColor: selected ? "var(--accent)" : "var(--border-strong)",
                        backgroundColor: selected ? "var(--accent-soft)" : "var(--surface)",
                        color: selected ? "var(--accent)" : "var(--fg)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          toggleBranch(formState.branch_ids, b.id, (next) =>
                            setFormState((p) => ({ ...p, branch_ids: next }))
                          )
                        }
                        className="h-3.5 w-3.5"
                      />
                      {b.short_label}
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          {isFormSessional && (
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs" style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-muted)" }}>
              <span className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={formUseUnits}
                  onChange={(e) => setFormUseUnits(e.target.checked)}
                  className="h-3.5 w-3.5"
                />
                Group into custom units (optional)
              </span>
              <span className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
                {formUseUnits ? "Grouped by unit" : "Flat 1-tap list"}
              </span>
            </label>
          )}

          {(!isFormSessional || formUseUnits) && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="s-unit-num" className="mb-1 block text-xs font-medium">
                  Unit # *
                </label>
                <input
                  id="s-unit-num"
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={formState.unit_number}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      unit_number: Number(e.target.value) || 1,
                    }))
                  }
                  className="field-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="s-unit-title" className="mb-1 block text-xs font-medium">
                  Unit Title *
                </label>
                <input
                  id="s-unit-title"
                  type="text"
                  required
                  value={formState.unit_title}
                  onChange={(e) =>
                    setFormState((p) => ({ ...p, unit_title: e.target.value }))
                  }
                  placeholder="e.g. Matrices & Eigenvalues"
                  className="field-input"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="s-topic-title" className="mb-1 block text-xs font-medium">
              {isFormSessional ? "Experiment / Activity Title *" : "Topic Title *"}
            </label>
            <input
              id="s-topic-title"
              type="text"
              required
              value={formState.topic_title}
              onChange={(e) =>
                setFormState((p) => ({ ...p, topic_title: e.target.value }))
              }
              placeholder={
                isFormSessional
                  ? "e.g. Acid-Base Titration or Binary Search in C"
                  : "e.g. Cayley-Hamilton Theorem"
              }
              className="field-input"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="s-status" className="mb-1 block text-xs font-medium">
                Status
              </label>
              <select
                id="s-status"
                value={formState.status}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    status: e.target.value as SyllabusStatus,
                  }))
                }
                className="field-input"
              >
                <option value="upcoming">Upcoming</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label htmlFor="s-session" className="mb-1 block text-xs font-medium">
                Academic Session *
              </label>
              <select
                id="s-session"
                required
                value={formState.session_id}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, session_id: e.target.value }))
                }
                className="field-input"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {s.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="s-notes" className="mb-1 block text-xs font-medium">
              Optional Notes
            </label>
            <textarea
              id="s-notes"
              rows={2}
              value={formState.notes}
              onChange={(e) =>
                setFormState((p) => ({ ...p, notes: e.target.value }))
              }
              placeholder="e.g. Focus on numericals from Exercise 2.3"
              className="field-input"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary text-xs">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {saving
                ? "Saving…"
                : isMain
                  ? "Publish Topic"
                  : "Submit for Approval"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk Add Modal */}
      <ModalDialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk Add Syllabus Topics"
        description="Paste one topic per line — bullet points and numbers are removed automatically."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleBulkSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="b-subject" className="mb-1 block text-xs font-medium">
                Subject *
              </label>
              <select
                id="b-subject"
                required
                value={bulkState.subject_id}
                onChange={(e) => {
                  const nextSubj = e.target.value;
                  const nextOffered = nextSubj
                    ? getOfferedBranchIds(
                        nextSubj,
                        bulkState.semester_id,
                        bulkState.session_id || currentSession?.id
                      )
                    : [];
                  setBulkState((p) => ({
                    ...p,
                    subject_id: nextSubj,
                    branch_ids: nextOffered,
                  }));
                }}
                className="field-input"
              >
                <option value="">Select subject</option>
                {bulkOfferedSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.short_name}
                    {s.code ? ` (${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="b-semester" className="mb-1 block text-xs font-medium">
                Semester *
              </label>
              <select
                id="b-semester"
                required
                value={bulkState.semester_id}
                onChange={(e) => {
                  const nextSem = e.target.value;
                  const nextSubs = getOfferedSubjectsForScope(
                    nextSem,
                    "all",
                    bulkState.session_id || currentSession?.id
                  );
                  const nextSubj = nextSubs.some((s) => s.id === bulkState.subject_id)
                    ? bulkState.subject_id
                    : nextSubs[0]?.id ?? "";
                  const nextOffered = nextSubj
                    ? getOfferedBranchIds(
                        nextSubj,
                        nextSem,
                        bulkState.session_id || currentSession?.id
                      )
                    : [];
                  setBulkState((p) => ({
                    ...p,
                    semester_id: nextSem,
                    subject_id: nextSubj,
                    branch_ids: nextOffered,
                  }));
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
          </div>

          <fieldset>
            <legend className="mb-1.5 text-xs font-medium">Applies To Branches *</legend>
            {bulkOfferedBranches.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--status-warn)" }}>
                No branches offer this subject in the selected semester. Link it in Branches &amp; Subjects first.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {bulkOfferedBranches.map((b) => {
                  const selected = bulkState.branch_ids.includes(b.id);
                  return (
                    <label
                      key={b.id}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium"
                      style={{
                        borderColor: selected ? "var(--accent)" : "var(--border-strong)",
                        backgroundColor: selected ? "var(--accent-soft)" : "var(--surface)",
                        color: selected ? "var(--accent)" : "var(--fg)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          toggleBranch(bulkState.branch_ids, b.id, (next) =>
                            setBulkState((p) => ({ ...p, branch_ids: next }))
                          )
                        }
                        className="h-3.5 w-3.5"
                      />
                      {b.short_label}
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          {isBulkSessional && (
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs" style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-muted)" }}>
              <span className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={bulkUseUnits}
                  onChange={(e) => setBulkUseUnits(e.target.checked)}
                  className="h-3.5 w-3.5"
                />
                Group into custom units (optional)
              </span>
              <span className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
                {bulkUseUnits ? "Grouped by unit" : "Flat 1-tap list"}
              </span>
            </label>
          )}

          {(!isBulkSessional || bulkUseUnits) && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="b-unit-num" className="mb-1 block text-xs font-medium">
                  Unit # *
                </label>
                <input
                  id="b-unit-num"
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={bulkState.unit_number}
                  onChange={(e) =>
                    setBulkState((p) => ({
                      ...p,
                      unit_number: Number(e.target.value) || 1,
                    }))
                  }
                  className="field-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="b-unit-title" className="mb-1 block text-xs font-medium">
                  Unit Title *
                </label>
                <input
                  id="b-unit-title"
                  type="text"
                  required
                  value={bulkState.unit_title}
                  onChange={(e) =>
                    setBulkState((p) => ({ ...p, unit_title: e.target.value }))
                  }
                  placeholder="e.g. Differential Calculus"
                  className="field-input"
                />
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="b-status" className="mb-1 block text-xs font-medium">
                Initial Status
              </label>
              <select
                id="b-status"
                value={bulkState.status}
                onChange={(e) =>
                  setBulkState((p) => ({
                    ...p,
                    status: e.target.value as SyllabusStatus,
                  }))
                }
                className="field-input"
              >
                <option value="upcoming">Upcoming</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label htmlFor="b-session" className="mb-1 block text-xs font-medium">
                Session *
              </label>
              <select
                id="b-session"
                required
                value={bulkState.session_id}
                onChange={(e) =>
                  setBulkState((p) => ({ ...p, session_id: e.target.value }))
                }
                className="field-input"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="b-topics" className="mb-1 block text-xs font-medium">
              {isBulkSessional ? "Experiments / Activities (one per line) * " : "Topics (one per line) * "}
              <span className="font-mono font-normal" style={{ color: "var(--fg-muted)" }}>
                {bulkLineCount > 0 ? `· ${bulkLineCount} ${isBulkSessional ? "item(s)" : "topic(s)"}` : ""}
              </span>
            </label>
            <textarea
              id="b-topics"
              required
              rows={7}
              value={bulkState.topics_text}
              onChange={(e) =>
                setBulkState((p) => ({ ...p, topics_text: e.target.value }))
              }
              placeholder={"1. Rolle's Theorem\n2. Mean Value Theorem\n3. Taylor's Series"}
              className="field-input font-mono text-xs"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={bulkSaving || bulkLineCount === 0}
              className="btn-primary text-xs"
            >
              {bulkSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {bulkSaving
                ? "Adding…"
                : `Add ${bulkLineCount || ""} Topic${bulkLineCount === 1 ? "" : "s"}`}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Import Syllabus from Another Branch Modal */}
      <ModalDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Syllabus from Another Branch"
        description="Copy units and topics of a subject from one branch to another without sharing completion progress."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="imp-subject" className="mb-1 block text-xs font-medium">
                Subject *
              </label>
              <select
                id="imp-subject"
                required
                value={importState.subject_id}
                onChange={(e) => {
                  const nextSubj = e.target.value;
                  const offeredTargets = nextSubj
                    ? getOfferedBranchIds(
                        nextSubj,
                        importState.target_semester_id,
                        importState.session_id || currentSession?.id
                      ).filter(
                        (id) =>
                          importState.source_semester_id !== importState.target_semester_id ||
                          id !== importState.source_branch_id
                      )
                    : [];
                  setImportState((p) => ({
                    ...p,
                    subject_id: nextSubj,
                    target_branch_ids: offeredTargets.slice(0, 1),
                  }));
                }}
                className="field-input"
              >
                <option value="">Select subject</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.short_name}
                    {s.code ? ` (${s.code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="imp-session" className="mb-1 block text-xs font-medium">
                Academic Session *
              </label>
              <select
                id="imp-session"
                required
                value={importState.session_id}
                onChange={(e) =>
                  setImportState((p) => ({ ...p, session_id: e.target.value }))
                }
                className="field-input"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {s.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Source section */}
          <div
            className="space-y-3 rounded-lg border p-3.5"
            style={{
              backgroundColor: "var(--surface-muted)",
              borderColor: "var(--border)",
            }}
          >
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--fg-muted)" }}>
              Copy From (Source)
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="imp-src-sem" className="mb-1 block text-xs font-medium">
                  Source Semester *
                </label>
                <select
                  id="imp-src-sem"
                  required
                  value={importState.source_semester_id}
                  onChange={(e) => {
                    const nextSrcSem = e.target.value;
                    setImportState((p) => ({
                      ...p,
                      source_semester_id: nextSrcSem,
                      target_branch_ids:
                        nextSrcSem === p.target_semester_id
                          ? p.target_branch_ids.filter((id) => id !== p.source_branch_id)
                          : p.target_branch_ids,
                    }));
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
                <label htmlFor="imp-src-branch" className="mb-1 block text-xs font-medium">
                  Source Branch *
                </label>
                <select
                  id="imp-src-branch"
                  required
                  value={importState.source_branch_id}
                  onChange={(e) => {
                    const nextSrcBranch = e.target.value;
                    setImportState((p) => ({
                      ...p,
                      source_branch_id: nextSrcBranch,
                      target_branch_ids:
                        p.source_semester_id === p.target_semester_id
                          ? p.target_branch_ids.filter((id) => id !== nextSrcBranch)
                          : p.target_branch_ids,
                    }));
                  }}
                  className="field-input"
                >
                  {importSourceBranchOptions.map(({ branch, count }) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.short_label} ({count} topic{count === 1 ? "" : "s"})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Target section */}
          <div
            className="space-y-3 rounded-lg border p-3.5"
            style={{
              backgroundColor: "var(--surface-muted)",
              borderColor: "var(--border)",
            }}
          >
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--fg-muted)" }}>
              Import Into (Target)
            </p>
            <div>
              <label htmlFor="imp-tgt-sem" className="mb-1 block text-xs font-medium">
                Target Semester *
              </label>
              <select
                id="imp-tgt-sem"
                required
                value={importState.target_semester_id}
                onChange={(e) => {
                  const nextTgtSem = e.target.value;
                  const offered = importState.subject_id
                    ? getOfferedBranchIds(
                        importState.subject_id,
                        nextTgtSem,
                        importState.session_id || currentSession?.id
                      ).filter(
                        (id) =>
                          importState.source_semester_id !== nextTgtSem ||
                          id !== importState.source_branch_id
                      )
                    : [];
                  setImportState((p) => ({
                    ...p,
                    target_semester_id: nextTgtSem,
                    target_branch_ids: p.target_branch_ids.filter((id) =>
                      offered.includes(id)
                    ),
                  }));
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

            <fieldset>
              <legend className="mb-1.5 text-xs font-medium">Target Branch(es) *</legend>
              {importTargetOfferedBranches.length === 0 ? (
                <p className="text-xs" style={{ color: "var(--status-warn)" }}>
                  No other branches offer this subject in the selected target semester. Link it in Branches &amp; Subjects first.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {importTargetOfferedBranches.map((b) => {
                    const selected = importState.target_branch_ids.includes(b.id);
                    return (
                      <label
                        key={b.id}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium"
                        style={{
                          borderColor: selected ? "var(--accent)" : "var(--border-strong)",
                          backgroundColor: selected ? "var(--accent-soft)" : "var(--surface)",
                          color: selected ? "var(--accent)" : "var(--fg)",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() =>
                            toggleBranch(importState.target_branch_ids, b.id, (next) =>
                              setImportState((p) => ({ ...p, target_branch_ids: next }))
                            )
                          }
                          className="h-3.5 w-3.5"
                        />
                        {b.short_label}
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          </div>

          {/* Options */}
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={importState.reset_status}
                onChange={(e) =>
                  setImportState((p) => ({ ...p, reset_status: e.target.checked }))
                }
                className="h-3.5 w-3.5"
              />
              <span>Reset imported topics to &ldquo;Soon&rdquo; (Upcoming)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={importState.skip_duplicates}
                onChange={(e) =>
                  setImportState((p) => ({ ...p, skip_duplicates: e.target.checked }))
                }
                className="h-3.5 w-3.5"
              />
              <span>Skip topics that already exist in the target branch</span>
            </label>
          </div>

          {/* Live preview summary */}
          <div
            className="rounded-lg border px-3.5 py-2.5 text-xs"
            style={{
              backgroundColor:
                importPreview.newCount > 0 ? "var(--accent-soft)" : "var(--surface-muted)",
              borderColor:
                importPreview.newCount > 0 ? "var(--accent-border)" : "var(--border)",
              color: importPreview.newCount > 0 ? "var(--fg)" : "var(--fg-muted)",
            }}
          >
            {importPreview.totalSource === 0 ? (
              <span>No topics found in the selected source branch and semester.</span>
            ) : importPreview.newCount === 0 ? (
              <span>
                All {importPreview.totalSource} topic{importPreview.totalSource === 1 ? "" : "s"} already exist in the selected target branch.
              </span>
            ) : (
              <span>
                Ready to import <strong>{importPreview.newCount}</strong> topic
                {importPreview.newCount === 1 ? "" : "s"} across{" "}
                <strong>{importPreview.unitCount}</strong> unit
                {importPreview.unitCount === 1 ? "" : "s"}
                {importPreview.duplicateCount > 0
                  ? ` (${importPreview.duplicateCount} duplicate${importPreview.duplicateCount === 1 ? "" : "s"} will be skipped)`
                  : ""}
                .
              </span>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                importSaving ||
                importPreview.newCount === 0 ||
                importState.target_branch_ids.length === 0
              }
              className="btn-primary text-xs"
            >
              {importSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {importSaving
                ? "Importing…"
                : isMain
                  ? `Import ${importPreview.newCount || ""} Topic${importPreview.newCount === 1 ? "" : "s"}`
                  : `Submit ${importPreview.newCount || ""} Topic${importPreview.newCount === 1 ? "" : "s"}`}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
