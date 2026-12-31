"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookOpenCheck,
  Calendar,
  FileText,
  FolderOpen,
  GripVertical,
  HelpCircle,
  LayoutList,
  ListPlus,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ModalDialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { PdfUploader } from "@/components/admin/pdf-uploader";
import {
  bulkCreateSyllabusTopicsAction,
  deleteOrRequestDeleteAction,
  quickUpdateSyllabusStatusAction,
  reorderContentItemsAction,
  saveContentAction,
} from "@/lib/actions/admin";
import {
  ANNOUNCEMENT_PRIORITY_LABELS,
  ENTITY_LABELS,
  EXAM_TYPE_LABELS,
  OPPORTUNITY_TYPE_LABELS,
  SYLLABUS_STATUS_LABELS,
} from "@/lib/constants";
import { formatShortDate, getTodayISO, toISTDateInput } from "@/lib/utils";
import type {
  AcademicSession,
  AdminRole,
  Branch,
  ContentEntityType,
  DocumentAttachment,
  PendingFileMeta,
  Semester,
  Subject,
} from "@/types/database";

const SUPPORTS_FILES: Record<ContentEntityType, boolean> = {
  daily_updates: false,
  class_notes: true,
  assignments: true,
  syllabus_topics: false,
  important_questions: true,
  exams: true,
  opportunities: true,
  announcements: true,
};

function getItemTitle(type: ContentEntityType, item: any): string {
  switch (type) {
    case "daily_updates":
      return `${formatShortDate(item.update_date)} — ${item.subject?.short_name ?? "Update"}`;
    case "class_notes":
      return item.title;
    case "assignments":
      return item.title;
    case "syllabus_topics":
      return `Unit ${item.unit_number}: ${item.topic_title}`;
    case "important_questions":
      return item.question_text;
    case "exams":
      return item.title;
    case "opportunities":
      return item.title;
    case "announcements":
      return item.title;
  }
}

export function ContentManager({
  entityType,
  role,
  userId,
  items,
  reorderOffset = 0,
  branches,
  semesters,
  sessions,
  subjects,
  hasAllBranchesAccess = true,
  unitSuggestionsBySubject,
  unitTitleByKey,
}: {
  entityType: ContentEntityType;
  role: AdminRole;
  userId: string;
  items: any[];
  reorderOffset?: number;
  branches: Branch[];
  semesters: Semester[];
  sessions: AcademicSession[];
  subjects: Subject[];
  hasAllBranchesAccess?: boolean;
  unitSuggestionsBySubject?: Record<string, string[]>;
  unitTitleByKey?: Record<string, string>;
}) {
  const router = useRouter();
  const isMain = role === "main_admin";
  const currentSession = sessions.find((s) => s.is_current) ?? sessions[0];
  const defaultSem = semesters.find((s) => s.is_default) ?? semesters[0];

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [formState, setFormState] = useState<Record<string, any>>({});
  const [uploadedFiles, setUploadedFiles] = useState<PendingFileMeta[]>([]);
  const [removedDocIds, setRemovedDocIds] = useState<string[]>([]);
  const [summaryNote, setSummaryNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [orderedItems, setOrderedItems] = useState<any[]>(items);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [notesTab, setNotesTab] = useState<"daily" | "chapters">("daily");
  const [questionsTab, setQuestionsTab] = useState<"questions" | "pyqs">("questions");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [unitSuggestOpen, setUnitSuggestOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [semesterFilter, setSemesterFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grouped" | "flat">("grouped");

  const getNoteUnitLabel = (item: any): string | null => {
    const explicit = typeof item.unit_name === "string" ? item.unit_name.trim() : "";
    if (explicit) return explicit;
    if (!item.unit_number) return null;
    return unitTitleByKey?.[`${item.subject_id}:${item.unit_number}`] || `Unit ${item.unit_number}`;
  };

  const activeUnitSuggestions = (() => {
    if (entityType !== "class_notes" && entityType !== "daily_updates") return [];
    const subjectList = unitSuggestionsBySubject?.[formState.subject_id] ?? [];
    const typed = String(formState.unit_name ?? "").trim().toLowerCase();
    if (!typed) return subjectList;
    return subjectList.filter(
      (name) => name.toLowerCase().includes(typed) && name.toLowerCase() !== typed
    );
  })();

  useEffect(() => {
    setOrderedItems(items);
  }, [items]);

  const dailyNoteItems = useMemo(
    () =>
      entityType === "class_notes"
        ? orderedItems.filter((entry) => !entry.is_chapter_complete)
        : [],
    [entityType, orderedItems]
  );
  const chapterNoteItems = useMemo(
    () =>
      entityType === "class_notes"
        ? orderedItems.filter((entry) => Boolean(entry.is_chapter_complete))
        : [],
    [entityType, orderedItems]
  );
  const impQuestionItems = useMemo(
    () =>
      entityType === "important_questions"
        ? orderedItems.filter((entry) => !entry.is_pyq)
        : [],
    [entityType, orderedItems]
  );
  const pyqQuestionItems = useMemo(
    () =>
      entityType === "important_questions"
        ? orderedItems.filter((entry) => Boolean(entry.is_pyq))
        : [],
    [entityType, orderedItems]
  );
  const visibleItems = useMemo(
    () =>
      entityType === "class_notes"
        ? notesTab === "chapters"
          ? chapterNoteItems
          : dailyNoteItems
        : entityType === "important_questions"
          ? questionsTab === "pyqs"
            ? pyqQuestionItems
            : impQuestionItems
          : orderedItems,
    [
      entityType,
      notesTab,
      questionsTab,
      chapterNoteItems,
      dailyNoteItems,
      impQuestionItems,
      pyqQuestionItems,
      orderedItems,
    ]
  );

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    categoryFilter !== "all" ||
    branchFilter !== "all" ||
    semesterFilter !== "all";

  const categoryFilterOptions = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const item of visibleItems) {
      let key = "";
      let label = "";
      if (entityType === "opportunities") {
        key = String(item.opportunity_type ?? "other");
        label =
          OPPORTUNITY_TYPE_LABELS[key as keyof typeof OPPORTUNITY_TYPE_LABELS] ?? "Opportunity";
      } else if (entityType === "announcements") {
        key = String(item.priority ?? "normal");
        label =
          ANNOUNCEMENT_PRIORITY_LABELS[key as keyof typeof ANNOUNCEMENT_PRIORITY_LABELS] ??
          "Notice";
      } else {
        key = String(item.subject_id ?? "other");
        label = String(item.subject?.short_name || item.subject?.name || "Subject");
      }
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { label, count: 1 });
    }
    return [
      { key: "all", label: "All", count: visibleItems.length },
      ...Array.from(counts.entries()).map(([key, val]) => ({
        key,
        label: val.label,
        count: val.count,
      })),
    ];
  }, [entityType, visibleItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleItems.filter((item) => {
      if (categoryFilter !== "all") {
        if (entityType === "opportunities" && item.opportunity_type !== categoryFilter) {
          return false;
        }
        if (entityType === "announcements" && item.priority !== categoryFilter) {
          return false;
        }
        if (
          entityType !== "opportunities" &&
          entityType !== "announcements" &&
          item.subject_id !== categoryFilter
        ) {
          return false;
        }
      }

      if (branchFilter !== "all") {
        const ids: string[] | null =
          Array.isArray(item.branch_ids) && item.branch_ids.length > 0
            ? item.branch_ids
            : item.branch_id
              ? [item.branch_id]
              : null;
        if (ids && ids.length > 0 && !ids.includes(branchFilter)) {
          return false;
        }
      }

      if (semesterFilter !== "all" && item.semester_id && item.semester_id !== semesterFilter) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        getItemTitle(entityType, item),
        item.subject?.short_name ?? "",
        item.subject?.name ?? "",
        item.unit_name ?? "",
        item.chapter_name ?? "",
        item.class_overview ?? "",
        item.homework_text ?? "",
        item.summary ?? "",
        item.organizer ?? "",
        item.body ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entityType, visibleItems, categoryFilter, branchFilter, semesterFilter, searchQuery]);

  const groupedSections = useMemo(() => {
    type GroupDef = {
      key: string;
      label: string;
      items: any[];
      addPreset?: {
        subject_id?: string;
        update_date?: string;
        topic_date?: string;
        opportunity_type?: string;
        priority?: string;
      };
    };
    const map = new Map<string, GroupDef>();
    for (const item of filteredItems) {
      let key = "";
      let label = "";
      let addPreset: GroupDef["addPreset"] = undefined;

      if (entityType === "daily_updates") {
        key = String(item.update_date ?? "undated");
        label = item.update_date ? formatShortDate(item.update_date) : "Undated";
        if (item.update_date) addPreset = { update_date: item.update_date };
      } else if (entityType === "class_notes") {
        key = String(item.topic_date ?? "undated");
        label = item.topic_date ? formatShortDate(item.topic_date) : "Undated";
        if (item.topic_date) addPreset = { topic_date: item.topic_date };
      } else if (entityType === "opportunities") {
        key = String(item.opportunity_type ?? "other");
        label =
          OPPORTUNITY_TYPE_LABELS[key as keyof typeof OPPORTUNITY_TYPE_LABELS] ?? "Opportunity";
        addPreset = { opportunity_type: key };
      } else if (entityType === "announcements") {
        key = String(item.priority ?? "normal");
        label =
          ANNOUNCEMENT_PRIORITY_LABELS[key as keyof typeof ANNOUNCEMENT_PRIORITY_LABELS] ??
          "Notice";
        addPreset = { priority: key };
      } else {
        key = String(item.subject_id ?? "other");
        label = String(item.subject?.name || item.subject?.short_name || "General");
        if (item.subject_id) addPreset = { subject_id: item.subject_id };
      }

      const existing = map.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(key, { key, label, items: [item], addPreset });
      }
    }
    const groups = Array.from(map.values());
    if (entityType === "daily_updates" || entityType === "class_notes") {
      groups.sort((a, b) => {
        if (a.key === "undated") return 1;
        if (b.key === "undated") return -1;
        return b.key.localeCompare(a.key);
      });
    }
    return groups;
  }, [entityType, filteredItems]);

  const canReorder = isMain && entityType !== "syllabus_topics" && visibleItems.length > 1;

  const commitReorder = async (nextItems: any[]) => {
    const previousItems = orderedItems;
    setOrderedItems(nextItems);
    setReordering(true);
    setFeedback(null);
    try {
      const res = await reorderContentItemsAction({
        entityType,
        orderedIds: nextItems.map((entry) => entry.id),
        offset: reorderOffset,
      });
      if (!res.ok) {
        setOrderedItems(previousItems);
        setFeedback({ tone: "danger", text: res.message });
        return;
      }
      setFeedback({ tone: "success", text: res.message });
      router.refresh();
    } catch {
      setOrderedItems(previousItems);
      setFeedback({ tone: "danger", text: "Could not save the new order." });
    } finally {
      setReordering(false);
    }
  };

  const applyVisibleOrder = (nextVisible: any[]) => {
    if (entityType !== "class_notes") {
      void commitReorder(nextVisible);
      return;
    }
    const combined =
      notesTab === "chapters"
        ? [...dailyNoteItems, ...nextVisible]
        : [...nextVisible, ...chapterNoteItems];
    void commitReorder(combined);
  };

  const moveItemByIds = (sourceId: string, targetId: string) => {
    if (reordering || sourceId === targetId) return;
    const fromIdx = visibleItems.findIndex((entry) => entry.id === sourceId);
    const toIdx = visibleItems.findIndex((entry) => entry.id === targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
    const next = [...visibleItems];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    applyVisibleOrder(next);
  };

  const moveItemByDelta = (index: number, delta: -1 | 1) => {
    if (reordering) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= visibleItems.length) return;
    const next = [...visibleItems];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    applyVisibleOrder(next);
  };
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkState, setBulkState] = useState<{
    session_id: string;
    semester_id: string;
    branch_ids: string[];
    subject_id: string;
    unit_number: number;
    unit_title: string;
    status: "upcoming" | "ongoing" | "completed";
    topics_text: string;
  }>({
    session_id: currentSession?.id ?? "",
    semester_id: defaultSem?.id ?? "",
    branch_ids: branches.map((b) => b.id),
    subject_id: subjects[0]?.id ?? "",
    unit_number: 1,
    unit_title: "",
    status: "upcoming",
    topics_text: "",
  });

  const bulkLineCount = bulkState.topics_text
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter(Boolean).length;

  const handleQuickSyllabusStatus = async (
    topicId: string,
    nextStatus: "upcoming" | "ongoing" | "completed"
  ) => {
    setStatusBusyId(topicId);
    setFeedback(null);
    try {
      const res = await quickUpdateSyllabusStatusAction({ topicId, status: nextStatus });
      setFeedback({ tone: res.ok ? "success" : "danger", text: res.message });
      router.refresh();
    } finally {
      setStatusBusyId(null);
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
      const res = await bulkCreateSyllabusTopicsAction({
        session_id: bulkState.session_id,
        semester_id: bulkState.semester_id,
        branch_ids: isAllSelected ? null : bulkState.branch_ids,
        subject_id: bulkState.subject_id,
        unit_number: bulkState.unit_number,
        unit_title: bulkState.unit_title,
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

  const isGlobalEntity = entityType === "opportunities" || entityType === "announcements";
  const allBranchIds = branches.map((b) => b.id);

  const formatBranchBadge = (item: any): string => {
    const ids: string[] | null =
      Array.isArray(item.branch_ids) && item.branch_ids.length > 0
        ? item.branch_ids
        : item.branch_id
          ? [item.branch_id]
          : null;
    if (!ids || ids.length === 0 || (hasAllBranchesAccess && ids.length === branches.length)) {
      return "All branches";
    }
    return ids
      .map((id) => branches.find((b) => b.id === id)?.short_label)
      .filter(Boolean)
      .join(" · ");
  };

  const openCreate = (
    presetChapterComplete?: boolean,
    overrides?: {
      subject_id?: string;
      update_date?: string;
      topic_date?: string;
      opportunity_type?: string;
      priority?: string;
    }
  ) => {
    const isChapterMode =
      entityType === "class_notes"
        ? (presetChapterComplete ?? notesTab === "chapters")
        : false;
    const prefilledBranchIds =
      branchFilter !== "all" ? [branchFilter] : allBranchIds;
    const prefilledSemesterId = isGlobalEntity
      ? semesterFilter !== "all"
        ? semesterFilter
        : ""
      : semesterFilter !== "all"
        ? semesterFilter
        : defaultSem?.id ?? "";
    const prefilledSubjectId = isGlobalEntity
      ? ""
      : overrides?.subject_id ||
        (categoryFilter !== "all" ? categoryFilter : subjects[0]?.id ?? "");

    setEditingItem(null);
    setUploadedFiles([]);
    setRemovedDocIds([]);
    setSummaryNote("");
    setFormState({
      session_id: currentSession?.id ?? "",
      semester_id: prefilledSemesterId,
      branch_id: "",
      branch_ids: prefilledBranchIds,
      subject_id: prefilledSubjectId,
      update_date: overrides?.update_date || getTodayISO(),
      topic_date: overrides?.topic_date || getTodayISO(),
      exam_date: getTodayISO(),
      announcement_date: getTodayISO(),
      unit_number: entityType === "syllabus_topics" ? 1 : null,
      unit_name: "",
      status: "ongoing",
      sort_order: 0,
      exam_type: "mid_sem",
      opportunity_type:
        overrides?.opportunity_type ||
        (entityType === "opportunities" && categoryFilter !== "all"
          ? categoryFilter
          : "hackathon"),
      mode: "Online",
      external_links_text: "",
      priority:
        overrides?.priority ||
        (entityType === "announcements" && categoryFilter !== "all"
          ? categoryFilter
          : "important"),
      is_pinned: false,
      is_pyq: entityType === "important_questions" ? questionsTab === "pyqs" : false,
      is_professor_marked: false,
      is_chapter_complete: isChapterMode,
      chapter_status: "ongoing",
    });
    setModalOpen(true);
  };

  const openEdit = (item: any) => {
    setEditingItem(item);
    setUploadedFiles([]);
    setRemovedDocIds([]);
    setSummaryNote(item.update_note ?? "");
    const extLinksText = Array.isArray(item.external_links)
      ? item.external_links
          .map((l: { label?: string; url?: string }) => `${l.label ?? ""} | ${l.url ?? ""}`)
          .join("\n")
      : "";
    const existingBranchIds: string[] =
      Array.isArray(item.branch_ids) && item.branch_ids.length > 0
        ? item.branch_ids
        : item.branch_id
          ? [item.branch_id]
          : allBranchIds;
    const resolvedUnitName =
      entityType === "class_notes"
        ? item.unit_name ??
          (item.unit_number
            ? unitTitleByKey?.[`${item.subject_id}:${item.unit_number}`] ?? ""
            : "")
        : item.unit_name ?? "";
    setFormState({
      ...item,
      branch_id: item.branch_id ?? "",
      branch_ids: existingBranchIds,
      semester_id: item.semester_id ?? "",
      unit_name: resolvedUnitName,
      due_at: toISTDateInput(item.due_at),
      registration_deadline: item.registration_deadline
        ? String(item.registration_deadline).slice(0, 16)
        : "",
      external_links_text: extLinksText,
      unit_number:
        entityType === "syllabus_topics"
          ? (item.unit_number ?? 1)
          : (item.unit_number ?? null),
      is_pyq: Boolean(item.is_pyq),
      is_chapter_complete: Boolean(item.is_chapter_complete),
      chapter_status: item.chapter_status ?? "ongoing",
    });
    setModalOpen(true);
  };

  const updateField = (key: string, value: any) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const toggleFormBranch = (branchId: string) => {
    setFormState((prev) => {
      const current: string[] = Array.isArray(prev.branch_ids) ? prev.branch_ids : [];
      const next = current.includes(branchId)
        ? current.filter((id) => id !== branchId)
        : [...current, branchId];
      return { ...prev, branch_ids: next };
    });
  };

  const handleSave = async (submitMode: "draft" | "pending" | "publish") => {
    const selectedBranches: string[] = Array.isArray(formState.branch_ids)
      ? formState.branch_ids
      : [];
    if (selectedBranches.length === 0) {
      setFeedback({ tone: "danger", text: "Select at least one branch." });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const payload = { ...formState };
      const isAllSelected =
        hasAllBranchesAccess &&
        branches.length > 0 &&
        selectedBranches.length === branches.length;
      payload.branch_ids = isAllSelected ? null : selectedBranches;
      payload.branch_id =
        !isAllSelected && selectedBranches.length === 1 ? selectedBranches[0] : null;
      if (entityType === "assignments" && typeof payload.due_at === "string") {
        const trimmedDue = payload.due_at.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDue)) {
          payload.due_at = `${trimmedDue}T23:59:59+05:30`;
        }
      }
      if (entityType === "opportunities") {
        if (payload.registration_deadline && payload.registration_deadline.length === 16) {
          payload.registration_deadline = new Date(payload.registration_deadline).toISOString();
        }
        const rawLines = String(payload.external_links_text ?? "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        payload.external_links = rawLines.map((line) => {
          const [labelPart, ...urlParts] = line.split("|");
          if (urlParts.length === 0) {
            return { label: "Resource Link", url: labelPart.trim() };
          }
          return { label: labelPart.trim(), url: urlParts.join("|").trim() };
        });
        delete payload.external_links_text;
      }
      const res = await saveContentAction({
        entityType,
        targetId: editingItem?.id ?? null,
        submitMode,
        payload,
        uploadedFiles,
        removedDocumentIds: removedDocIds,
        summaryNote,
      });
      if (!res.ok) {
        setFeedback({ tone: "danger", text: res.message });
        return;
      }
      setFeedback({ tone: "success", text: res.message });
      setModalOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: any) => {
    const label = getItemTitle(entityType, item);
    const promptMsg = isMain
      ? `Delete "${label}" permanently from the live portal?`
      : `Send a delete request for "${label}" to Main Admin?`;
    if (!window.confirm(promptMsg)) return;

    setDeletingId(item.id);
    setFeedback(null);
    try {
      const res = await deleteOrRequestDeleteAction({
        entityType,
        targetId: item.id,
        sessionId: item.session_id,
        semesterId: item.semester_id ?? null,
        branchId: item.branch_id ?? null,
        branchIds: item.branch_ids ?? null,
        subjectId: item.subject_id ?? null,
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {ENTITY_LABELS[entityType]}
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--fg-muted)" }}>
            {isMain
              ? canReorder
                ? "Changes go live immediately. Drag any tile (or use the arrows) to change its display order."
                : "Changes you publish go live immediately for students."
              : "Your edits stay safely queued in Pending Approvals until Main Admin approves them."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {entityType === "syllabus_topics" && (
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="btn-secondary"
            >
              <ListPlus className="h-4 w-4" />
              Bulk Add
            </button>
          )}
          <button type="button" onClick={() => openCreate()} className="btn-primary">
            <Plus className="h-4 w-4" />
            {entityType === "class_notes"
              ? notesTab === "chapters"
                ? "Add Complete Notes"
                : "Add Daily Note"
              : entityType === "important_questions"
                ? questionsTab === "pyqs"
                  ? "Add PYQ"
                  : "Add Important Q"
                : "Add New"}
          </button>
        </div>
      </div>

      {entityType === "class_notes" && (
        <div
          role="tablist"
          aria-label="Class Notes section"
          className="grid w-full grid-cols-2 gap-1 rounded-lg border p-1 sm:inline-flex sm:w-auto"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={notesTab === "daily"}
            onClick={() => setNotesTab("daily")}
            className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:py-1.5"
            style={{
              backgroundColor: notesTab === "daily" ? "var(--surface)" : "transparent",
              color: notesTab === "daily" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: notesTab === "daily" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">Daily Notes</span>
            <span className="hidden sm:inline">Today&apos;s / Daily Notes</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  notesTab === "daily" ? "var(--accent-soft)" : "var(--surface)",
                color: notesTab === "daily" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {dailyNoteItems.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={notesTab === "chapters"}
            onClick={() => setNotesTab("chapters")}
            className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:py-1.5"
            style={{
              backgroundColor: notesTab === "chapters" ? "var(--surface)" : "transparent",
              color: notesTab === "chapters" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: notesTab === "chapters" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">Complete Notes</span>
            <span className="hidden sm:inline">Complete Chapter Notes</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  notesTab === "chapters" ? "var(--accent-soft)" : "var(--surface)",
                color: notesTab === "chapters" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {chapterNoteItems.length}
            </span>
          </button>
        </div>
      )}

      {entityType === "important_questions" && (
        <div
          role="tablist"
          aria-label="Important Qs and PYQs section"
          className="grid w-full grid-cols-2 gap-1 rounded-lg border p-1 sm:inline-flex sm:w-auto"
          style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={questionsTab === "questions"}
            onClick={() => setQuestionsTab("questions")}
            className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:py-1.5"
            style={{
              backgroundColor: questionsTab === "questions" ? "var(--surface)" : "transparent",
              color: questionsTab === "questions" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: questionsTab === "questions" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">Important Qs</span>
            <span className="hidden sm:inline">Important Questions</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  questionsTab === "questions" ? "var(--accent-soft)" : "var(--surface)",
                color: questionsTab === "questions" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {impQuestionItems.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={questionsTab === "pyqs"}
            onClick={() => setQuestionsTab("pyqs")}
            className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-xs font-medium transition-colors sm:px-3 sm:py-1.5"
            style={{
              backgroundColor: questionsTab === "pyqs" ? "var(--surface)" : "transparent",
              color: questionsTab === "pyqs" ? "var(--accent)" : "var(--fg-muted)",
              boxShadow: questionsTab === "pyqs" ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate sm:hidden">PYQs</span>
            <span className="hidden sm:inline">PYQs (Previous Year Papers)</span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px]"
              style={{
                backgroundColor:
                  questionsTab === "pyqs" ? "var(--accent-soft)" : "var(--surface)",
                color: questionsTab === "pyqs" ? "var(--accent)" : "var(--fg-muted)",
              }}
            >
              {pyqQuestionItems.length}
            </span>
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-lg border px-4 py-2.5 text-sm font-medium"
          style={{
            backgroundColor:
              feedback.tone === "success" ? "var(--status-success-bg)" : "var(--status-danger-bg)",
            borderColor:
              feedback.tone === "success"
                ? "color-mix(in srgb, var(--status-success) 25%, transparent)"
                : "color-mix(in srgb, var(--status-danger) 25%, transparent)",
            color:
              feedback.tone === "success" ? "var(--status-success)" : "var(--status-danger)",
          }}
        >
          {feedback.text}
        </div>
      )}

      {reordering && (
        <div
          role="status"
          className="inline-flex items-center gap-2 text-xs font-medium"
          style={{ color: "var(--fg-muted)" }}
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Saving new order…
        </div>
      )}

      {/* Categorization & Filter Bar */}
      {visibleItems.length > 0 && (
        <div
          className="surface-card space-y-3 p-3.5 sm:p-4"
          aria-label="Filter and categorize entries"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: "var(--fg-muted)" }}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${ENTITY_LABELS[entityType].toLowerCase()}…`}
                className="field-input w-full py-1.5 pl-8.5 pr-7 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 hover:bg-[var(--surface-muted)]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {branches.length > 1 && (
                <select
                  aria-label="Filter by branch"
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="field-input py-1.5 text-xs"
                >
                  <option value="all">All branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.short_label}
                    </option>
                  ))}
                </select>
              )}

              {!isGlobalEntity && semesters.length > 1 && (
                <select
                  aria-label="Filter by semester"
                  value={semesterFilter}
                  onChange={(e) => setSemesterFilter(e.target.value)}
                  className="field-input py-1.5 text-xs"
                >
                  <option value="all">All semesters</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}

              <div
                role="group"
                aria-label="Layout mode"
                className="inline-flex rounded-lg border p-0.5"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setViewMode("grouped")}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: viewMode === "grouped" ? "var(--surface)" : "transparent",
                    color: viewMode === "grouped" ? "var(--accent)" : "var(--fg-muted)",
                  }}
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Categorized
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("flat")}
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: viewMode === "flat" ? "var(--surface)" : "transparent",
                    color: viewMode === "flat" ? "var(--accent)" : "var(--fg-muted)",
                  }}
                >
                  <LayoutList className="h-3.5 w-3.5" />
                  {isMain && entityType !== "syllabus_topics" ? "Flat / Reorder" : "Flat List"}
                </button>
              </div>
            </div>
          </div>

          {categoryFilterOptions.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {categoryFilterOptions.map((opt) => {
                const active = categoryFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setCategoryFilter(opt.key)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "var(--surface)",
                      borderColor: active ? "var(--accent-border)" : "var(--border)",
                      color: active ? "var(--accent)" : "var(--fg-muted)",
                    }}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono text-[10px] opacity-80">{opt.count}</span>
                  </button>
                );
              })}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCategoryFilter("all");
                    setBranchFilter("all");
                    setSemesterFilter("all");
                  }}
                  className="ml-auto text-xs font-medium underline-offset-4 hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {visibleItems.length === 0 ? (
        <div className="surface-card px-6 py-12 text-center">
          <p className="text-sm font-medium">
            {entityType === "class_notes"
              ? notesTab === "chapters"
                ? "No complete chapter notes yet."
                : "No daily lecture notes yet."
              : "No entries yet."}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            {entityType === "class_notes"
              ? notesTab === "chapters"
                ? "Click \"Add Complete Notes\" to upload a compiled PDF for an ongoing or completed chapter."
                : "Click \"Add Daily Note\" to post today's lecture notes."
              : "Click \"Add New\" to create the first entry."}
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="surface-card px-6 py-10 text-center">
          <p className="text-sm font-medium">No entries match your filters.</p>
          <p className="mt-1 text-xs" style={{ color: "var(--fg-muted)" }}>
            Try clearing your search or switching back to All.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setCategoryFilter("all");
              setBranchFilter("all");
              setSemesterFilter("all");
            }}
            className="btn-secondary mt-3 text-xs"
          >
            Clear filters
          </button>
        </div>
      ) : viewMode === "grouped" ? (
        <div className="space-y-4">
          {groupedSections.map((group) => (
            <section
              key={group.key}
              className="surface-card overflow-hidden"
              style={{ borderColor: "var(--border)" }}
            >
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
                style={{
                  backgroundColor: "var(--surface-muted)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <h2 className="truncate text-sm font-semibold">{group.label}</h2>
                  <Badge tone="neutral" className="font-mono">
                    {group.items.length} {group.items.length === 1 ? "item" : "items"}
                  </Badge>
                </div>
                {group.addPreset && (
                  <button
                    type="button"
                    onClick={() => openCreate(undefined, group.addPreset)}
                    className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-[var(--surface)]"
                    style={{
                      borderColor: "var(--border-strong)",
                      color: "var(--accent)",
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add here
                  </button>
                )}
              </div>

              <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                {group.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {entityType === "opportunities" ? (
                          <Badge tone="accent">
                            {OPPORTUNITY_TYPE_LABELS[
                              item.opportunity_type as keyof typeof OPPORTUNITY_TYPE_LABELS
                            ] ?? "Opportunity"}
                          </Badge>
                        ) : entityType === "announcements" ? (
                          <Badge
                            tone={
                              item.priority === "urgent"
                                ? "danger"
                                : item.priority === "important"
                                  ? "warn"
                                  : "accent"
                            }
                          >
                            {ANNOUNCEMENT_PRIORITY_LABELS[
                              item.priority as keyof typeof ANNOUNCEMENT_PRIORITY_LABELS
                            ] ?? "Notice"}
                          </Badge>
                        ) : (
                          <Badge tone="accent">{item.subject?.short_name ?? "Subject"}</Badge>
                        )}
                        <Badge tone="neutral">{formatBranchBadge(item)}</Badge>
                        {item.semester?.label ? (
                          <Badge tone="neutral">{item.semester.label}</Badge>
                        ) : isGlobalEntity ? (
                          <Badge tone="neutral">All sems</Badge>
                        ) : null}
                        {entityType === "announcements" && item.is_pinned && (
                          <Badge tone="neutral">Pinned</Badge>
                        )}
                        {entityType === "syllabus_topics" && (
                          <Badge
                            tone={
                              item.status === "completed"
                                ? "success"
                                : item.status === "ongoing"
                                  ? "warn"
                                  : "neutral"
                            }
                          >
                            {
                              SYLLABUS_STATUS_LABELS[
                                item.status as keyof typeof SYLLABUS_STATUS_LABELS
                              ]
                            }
                          </Badge>
                        )}
                        {entityType === "important_questions" && item.chapter_name && (
                          <Badge tone="neutral">{item.chapter_name}</Badge>
                        )}
                        {entityType === "important_questions" && item.is_professor_marked && (
                          <Badge tone="warn">
                            <Bookmark className="h-3 w-3" />
                            Prof. Marked
                          </Badge>
                        )}
                        {entityType === "daily_updates" && item.unit_name && (
                          <Badge tone="neutral" className="max-w-full truncate">
                            {item.unit_name}
                          </Badge>
                        )}
                        {entityType === "class_notes" && getNoteUnitLabel(item) && (
                          <Badge tone="neutral" className="max-w-full truncate">
                            {getNoteUnitLabel(item)}
                          </Badge>
                        )}
                        {entityType === "class_notes" && item.is_chapter_complete && (
                          <Badge tone={item.chapter_status === "completed" ? "success" : "warn"}>
                            Complete Notes ·{" "}
                            {item.chapter_status === "completed" ? "Completed" : "Ongoing"}
                          </Badge>
                        )}
                        {entityType === "exams" && (
                          <Badge tone="neutral">
                            {EXAM_TYPE_LABELS[item.exam_type as keyof typeof EXAM_TYPE_LABELS]}
                          </Badge>
                        )}
                        {Array.isArray(item.documents) && item.documents.length > 0 && (
                          <Badge tone="neutral" className="font-mono">
                            {item.documents.length}{" "}
                            {item.documents.length === 1 ? "file" : "files"}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1.5 truncate text-sm font-medium">
                        {getItemTitle(entityType, item)}
                      </p>
                      {entityType === "daily_updates" && item.class_overview && (
                        <p
                          className="mt-0.5 line-clamp-1 text-xs"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          {item.class_overview}
                        </p>
                      )}
                      {entityType === "assignments" && (
                        <p
                          className="mt-0.5 font-mono text-xs"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Due: {formatShortDate(item.due_at)}
                        </p>
                      )}
                      {entityType === "exams" && (
                        <p
                          className="mt-0.5 font-mono text-xs"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Date: {formatShortDate(item.exam_date)}
                        </p>
                      )}
                      {entityType === "opportunities" && (
                        <p
                          className="mt-0.5 font-mono text-xs"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          {[
                            item.organizer,
                            item.registration_deadline
                              ? `Deadline: ${formatShortDate(item.registration_deadline)}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Open announcement"}
                        </p>
                      )}
                      {entityType === "announcements" && (
                        <p
                          className="mt-0.5 font-mono text-xs"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Posted: {formatShortDate(item.announcement_date)}
                          {item.expires_on ? ` · Expires ${formatShortDate(item.expires_on)}` : ""}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {entityType === "syllabus_topics" && (
                        <div
                          role="group"
                          aria-label="Quick status toggle"
                          className="inline-flex rounded-md border p-0.5"
                          style={{
                            backgroundColor: "var(--surface-muted)",
                            borderColor: "var(--border)",
                          }}
                        >
                          {(["upcoming", "ongoing", "completed"] as const).map((st) => {
                            const active = item.status === st;
                            const label =
                              st === "upcoming" ? "Soon" : st === "ongoing" ? "Ongoing" : "Done";
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={statusBusyId === item.id || active}
                                onClick={() => handleQuickSyllabusStatus(item.id, st)}
                                className="rounded px-2 py-1 text-[11px] font-medium transition-colors disabled:cursor-default"
                                style={{
                                  backgroundColor: active
                                    ? st === "completed"
                                      ? "var(--status-success-bg)"
                                      : st === "ongoing"
                                        ? "var(--status-warn-bg)"
                                        : "var(--surface)"
                                    : "transparent",
                                  color: active
                                    ? st === "completed"
                                      ? "var(--status-success)"
                                      : st === "ongoing"
                                        ? "var(--status-warn)"
                                        : "var(--fg)"
                                    : "var(--fg-muted)",
                                }}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        {isMain ? "Edit" : "Propose Edit"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item)}
                        aria-label={`Delete ${getItemTitle(entityType, item)}`}
                        className="btn-danger px-2.5 py-1.5 text-xs"
                      >
                        {deletingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="surface-card divide-y" style={{ borderColor: "var(--border)" }}>
          {filteredItems.map((item, idx) => {
            const allowDragHere = canReorder && !hasActiveFilters;
            const isDragging = draggedId === item.id;
            const isDropTarget =
              dragOverId === item.id && draggedId !== null && draggedId !== item.id;
            return (
              <div
                key={item.id}
                draggable={allowDragHere && !reordering}
                onDragStart={(e) => {
                  if (!allowDragHere || reordering) return;
                  setDraggedId(item.id);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", item.id);
                }}
                onDragOver={(e) => {
                  if (!allowDragHere || !draggedId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverId !== item.id) {
                    setDragOverId(item.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverId === item.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceId = draggedId || e.dataTransfer.getData("text/plain");
                  setDraggedId(null);
                  setDragOverId(null);
                  if (sourceId && sourceId !== item.id) {
                    moveItemByIds(sourceId, item.id);
                  }
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${isDragging ? "opacity-50" : ""} ${allowDragHere && !reordering ? "cursor-grab active:cursor-grabbing" : ""}`}
                style={{
                  backgroundColor: isDropTarget ? "var(--accent-soft)" : undefined,
                  boxShadow: isDropTarget ? "inset 0 2px 0 0 var(--accent)" : undefined,
                }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  {allowDragHere && (
                    <span
                      aria-hidden="true"
                      title="Drag to reorder"
                      className="mt-0.5 shrink-0 select-none"
                      style={{ color: "var(--fg-subtle)" }}
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entityType === "opportunities" ? (
                        <Badge tone="accent">
                          {OPPORTUNITY_TYPE_LABELS[
                            item.opportunity_type as keyof typeof OPPORTUNITY_TYPE_LABELS
                          ] ?? "Opportunity"}
                        </Badge>
                      ) : entityType === "announcements" ? (
                        <Badge
                          tone={
                            item.priority === "urgent"
                              ? "danger"
                              : item.priority === "important"
                                ? "warn"
                                : "accent"
                          }
                        >
                          {ANNOUNCEMENT_PRIORITY_LABELS[
                            item.priority as keyof typeof ANNOUNCEMENT_PRIORITY_LABELS
                          ] ?? "Notice"}
                        </Badge>
                      ) : (
                        <Badge tone="accent">{item.subject?.short_name ?? "Subject"}</Badge>
                      )}
                      <Badge tone="neutral">{formatBranchBadge(item)}</Badge>
                      {item.semester?.label ? (
                        <Badge tone="neutral">{item.semester.label}</Badge>
                      ) : isGlobalEntity ? (
                        <Badge tone="neutral">All sems</Badge>
                      ) : null}
                      {entityType === "announcements" && item.is_pinned && (
                        <Badge tone="neutral">Pinned</Badge>
                      )}
                      {entityType === "syllabus_topics" && (
                        <Badge
                          tone={
                            item.status === "completed"
                              ? "success"
                              : item.status === "ongoing"
                                ? "warn"
                                : "neutral"
                          }
                        >
                          {
                            SYLLABUS_STATUS_LABELS[
                              item.status as keyof typeof SYLLABUS_STATUS_LABELS
                            ]
                          }
                        </Badge>
                      )}
                      {entityType === "important_questions" && item.chapter_name && (
                        <Badge tone="neutral">{item.chapter_name}</Badge>
                      )}
                      {entityType === "important_questions" && item.is_professor_marked && (
                        <Badge tone="warn">
                          <Bookmark className="h-3 w-3" />
                          Prof. Marked
                        </Badge>
                      )}
                      {entityType === "daily_updates" && item.unit_name && (
                        <Badge tone="neutral" className="max-w-full truncate">
                          {item.unit_name}
                        </Badge>
                      )}
                      {entityType === "class_notes" && getNoteUnitLabel(item) && (
                        <Badge tone="neutral" className="max-w-full truncate">
                          {getNoteUnitLabel(item)}
                        </Badge>
                      )}
                      {entityType === "class_notes" && item.is_chapter_complete && (
                        <Badge tone={item.chapter_status === "completed" ? "success" : "warn"}>
                          Complete Notes ·{" "}
                          {item.chapter_status === "completed" ? "Completed" : "Ongoing"}
                        </Badge>
                      )}
                      {entityType === "exams" && (
                        <Badge tone="neutral">
                          {EXAM_TYPE_LABELS[item.exam_type as keyof typeof EXAM_TYPE_LABELS]}
                        </Badge>
                      )}
                      {Array.isArray(item.documents) && item.documents.length > 0 && (
                        <Badge tone="neutral" className="font-mono">
                          {item.documents.length}{" "}
                          {item.documents.length === 1 ? "file" : "files"}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1.5 truncate text-sm font-medium">
                      {getItemTitle(entityType, item)}
                    </p>
                    {entityType === "assignments" && (
                      <p className="mt-0.5 font-mono text-xs" style={{ color: "var(--fg-muted)" }}>
                        Due: {formatShortDate(item.due_at)}
                      </p>
                    )}
                    {entityType === "exams" && (
                      <p className="mt-0.5 font-mono text-xs" style={{ color: "var(--fg-muted)" }}>
                        Date: {formatShortDate(item.exam_date)}
                      </p>
                    )}
                    {entityType === "opportunities" && (
                      <p className="mt-0.5 font-mono text-xs" style={{ color: "var(--fg-muted)" }}>
                        {[
                          item.organizer,
                          item.registration_deadline
                            ? `Deadline: ${formatShortDate(item.registration_deadline)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Open announcement"}
                      </p>
                    )}
                    {entityType === "announcements" && (
                      <p className="mt-0.5 font-mono text-xs" style={{ color: "var(--fg-muted)" }}>
                        Posted: {formatShortDate(item.announcement_date)}
                        {item.expires_on ? ` · Expires ${formatShortDate(item.expires_on)}` : ""}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {allowDragHere && (
                    <div
                      role="group"
                      aria-label={`Reorder ${getItemTitle(entityType, item)}`}
                      className="inline-flex items-center rounded-md border"
                      style={{ borderColor: "var(--border-strong)" }}
                    >
                      <button
                        type="button"
                        disabled={reordering || idx === 0}
                        onClick={() => moveItemByDelta(idx, -1)}
                        aria-label={`Move ${getItemTitle(entityType, item)} up`}
                        title="Move up"
                        className="p-1.5 transition-colors disabled:opacity-35"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={reordering || idx === filteredItems.length - 1}
                        onClick={() => moveItemByDelta(idx, 1)}
                        aria-label={`Move ${getItemTitle(entityType, item)} down`}
                        title="Move down"
                        className="border-l p-1.5 transition-colors disabled:opacity-35"
                        style={{
                          borderColor: "var(--border-strong)",
                          color: "var(--fg-muted)",
                        }}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  {entityType === "syllabus_topics" && (
                    <div
                      role="group"
                      aria-label="Quick status toggle"
                      className="inline-flex rounded-md border p-0.5"
                      style={{
                        backgroundColor: "var(--surface-muted)",
                        borderColor: "var(--border)",
                      }}
                    >
                      {(["upcoming", "ongoing", "completed"] as const).map((st) => {
                        const active = item.status === st;
                        const label =
                          st === "upcoming" ? "Soon" : st === "ongoing" ? "Ongoing" : "Done";
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={statusBusyId === item.id || active}
                            onClick={() => handleQuickSyllabusStatus(item.id, st)}
                            className="rounded px-2 py-1 text-[11px] font-medium transition-colors disabled:cursor-default"
                            style={{
                              backgroundColor: active
                                ? st === "completed"
                                  ? "var(--status-success-bg)"
                                  : st === "ongoing"
                                    ? "var(--status-warn-bg)"
                                    : "var(--surface)"
                                : "transparent",
                              color: active
                                ? st === "completed"
                                  ? "var(--status-success)"
                                  : st === "ongoing"
                                    ? "var(--status-warn)"
                                    : "var(--fg)"
                                : "var(--fg-muted)",
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {isMain ? "Edit" : "Propose Edit"}
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item)}
                    aria-label={`Delete ${getItemTitle(entityType, item)}`}
                    className="btn-danger px-2.5 py-1.5 text-xs"
                  >
                    {deletingId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`${editingItem ? (isMain ? "Edit" : "Propose Edit —") : "New"} ${
          entityType === "class_notes"
            ? formState.is_chapter_complete
              ? "Complete Chapter Notes"
              : "Daily Lecture Note"
            : ENTITY_LABELS[entityType]
        }`}
        description={
          isMain
            ? "Publish immediately to the student site."
            : "Current live content stays untouched until Main Admin approves your submission."
        }
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(isMain ? "publish" : "pending");
          }}
          className="space-y-4"
        >
          {/* Common Scope Selectors */}
          <div className="grid gap-3 sm:grid-cols-2">
            {!isGlobalEntity && (
              <div>
                <label htmlFor="f-subject" className="mb-1 block text-xs font-medium">
                  Subject *
                </label>
                <select
                  id="f-subject"
                  required
                  value={formState.subject_id ?? ""}
                  onChange={(e) => updateField("subject_id", e.target.value)}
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
            )}

            <fieldset className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <legend className="text-xs font-medium">
                  Applies To Branches *
                </legend>
                <button
                  type="button"
                  onClick={() => {
                    const current: string[] = Array.isArray(formState.branch_ids)
                      ? formState.branch_ids
                      : [];
                    updateField(
                      "branch_ids",
                      current.length === branches.length ? [] : allBranchIds
                    );
                  }}
                  className="text-[11px] font-medium hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  {(formState.branch_ids?.length ?? 0) === branches.length
                    ? "Clear all"
                    : "Select all"}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => {
                  const selected =
                    Array.isArray(formState.branch_ids) &&
                    formState.branch_ids.includes(b.id);
                  return (
                    <label
                      key={b.id}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors"
                      style={{
                        borderColor: selected ? "var(--accent)" : "var(--border-strong)",
                        backgroundColor: selected ? "var(--accent-soft)" : "var(--surface)",
                        color: selected ? "var(--accent)" : "var(--fg)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleFormBranch(b.id)}
                        className="h-3.5 w-3.5"
                      />
                      {b.short_label}
                    </label>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px]" style={{ color: "var(--fg-muted)" }}>
                Pick any 1, 2, 3, or all branches.
              </p>
            </fieldset>

            <div>
              <label htmlFor="f-semester" className="mb-1 block text-xs font-medium">
                Semester {isGlobalEntity ? "" : "*"}
              </label>
              <select
                id="f-semester"
                required={!isGlobalEntity}
                value={formState.semester_id ?? ""}
                onChange={(e) => updateField("semester_id", e.target.value)}
                className="field-input"
              >
                {isGlobalEntity && <option value="">All semesters</option>}
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="f-session" className="mb-1 block text-xs font-medium">
                Academic Session *
              </label>
              <select
                id="f-session"
                required
                value={formState.session_id ?? ""}
                onChange={(e) => updateField("session_id", e.target.value)}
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

          {/* Entity-specific Fields */}
          {entityType === "daily_updates" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-update-date" className="mb-1 block text-xs font-medium">
                    Class Date *
                  </label>
                  <input
                    id="f-update-date"
                    type="date"
                    required
                    value={formState.update_date ?? ""}
                    onChange={(e) => updateField("update_date", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-hw-due" className="mb-1 block text-xs font-medium">
                    Homework Due Date
                  </label>
                  <input
                    id="f-hw-due"
                    type="date"
                    value={formState.homework_due_date ?? ""}
                    onChange={(e) => updateField("homework_due_date", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>
              <div className="relative">
                <label htmlFor="f-daily-unit-name" className="mb-1 block text-xs font-medium">
                  Unit Name (optional)
                </label>
                <input
                  id="f-daily-unit-name"
                  type="text"
                  autoComplete="off"
                  maxLength={180}
                  placeholder="e.g. Matrices & Linear Algebra"
                  value={formState.unit_name ?? ""}
                  onFocus={() => setUnitSuggestOpen(true)}
                  onBlur={() => setUnitSuggestOpen(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && unitSuggestOpen) {
                      e.stopPropagation();
                      setUnitSuggestOpen(false);
                    }
                  }}
                  onChange={(e) => {
                    updateField("unit_name", e.target.value);
                    setUnitSuggestOpen(true);
                  }}
                  className="field-input"
                />
                {unitSuggestOpen && activeUnitSuggestions.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Unit name suggestions"
                    className="absolute top-full right-0 left-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-lg border py-1 shadow-lg"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border-strong)",
                    }}
                  >
                    {activeUnitSuggestions.map((suggestion) => (
                      <li key={suggestion} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            updateField("unit_name", suggestion);
                            setUnitSuggestOpen(false);
                          }}
                          className="block w-full truncate px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--surface-muted)]"
                          style={{ color: "var(--fg)" }}
                        >
                          {suggestion}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <label htmlFor="f-overview" className="mb-1 block text-xs font-medium">
                  Today&apos;s Class Overview
                </label>
                <textarea
                  id="f-overview"
                  rows={3}
                  value={formState.class_overview ?? ""}
                  onChange={(e) => updateField("class_overview", e.target.value)}
                  className="field-input"
                  placeholder="Topics covered in class today..."
                />
              </div>
              <div>
                <label htmlFor="f-hw" className="mb-1 block text-xs font-medium">
                  Tomorrow&apos;s Homework
                </label>
                <textarea
                  id="f-hw"
                  rows={3}
                  value={formState.homework_text ?? ""}
                  onChange={(e) => updateField("homework_text", e.target.value)}
                  className="field-input"
                  placeholder="Problems, reading, or programs assigned..."
                />
              </div>
              <div>
                <label htmlFor="f-highlights" className="mb-1 block text-xs font-medium">
                  Quick Highlight / Notice (optional)
                </label>
                <input
                  id="f-highlights"
                  type="text"
                  value={formState.highlights ?? ""}
                  onChange={(e) => updateField("highlights", e.target.value)}
                  className="field-input"
                  placeholder="e.g. Lab check tomorrow, bring graph paper"
                />
              </div>
            </>
          )}

          {entityType === "class_notes" && (
            <>
              {formState.is_chapter_complete && (
                <div
                  className="rounded-lg border p-3"
                  style={{ backgroundColor: "var(--surface-muted)", borderColor: "var(--border)" }}
                >
                  <label htmlFor="f-chapter-status" className="mb-1 block text-xs font-medium">
                    Chapter Status *
                  </label>
                  <select
                    id="f-chapter-status"
                    value={formState.chapter_status ?? "ongoing"}
                    onChange={(e) => updateField("chapter_status", e.target.value)}
                    className="field-input"
                  >
                    <option value="ongoing">Ongoing (Complete notes till date)</option>
                    <option value="completed">Completed (Full chapter notes)</option>
                  </select>
                  <p className="mt-1 text-[11px]" style={{ color: "var(--fg-muted)" }}>
                    Attach the compiled chapter PDF below. You can replace the PDF anytime as new lectures are added.
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="f-title" className="mb-1 block text-xs font-medium">
                  {formState.is_chapter_complete ? "Chapter / Pack Title *" : "Note Title *"}
                </label>
                <input
                  id="f-title"
                  type="text"
                  required
                  value={formState.title ?? ""}
                  onChange={(e) => updateField("title", e.target.value)}
                  className="field-input"
                  placeholder={
                    formState.is_chapter_complete
                      ? "e.g. Unit 1 Complete Notes — Matrices & Linear Algebra"
                      : "e.g. Lecture 12: Eigenvalues & Cayley-Hamilton"
                  }
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-topic-date" className="mb-1 block text-xs font-medium">
                    {formState.is_chapter_complete ? "Updated Till Date *" : "Lecture Date *"}
                  </label>
                  <input
                    id="f-topic-date"
                    type="date"
                    required
                    value={formState.topic_date ?? ""}
                    onChange={(e) => updateField("topic_date", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div className="relative">
                  <label htmlFor="f-unit-name" className="mb-1 block text-xs font-medium">
                    {formState.is_chapter_complete ? "Unit / Chapter Name *" : "Unit Name"}
                  </label>
                  <input
                    id="f-unit-name"
                    type="text"
                    autoComplete="off"
                    required={Boolean(formState.is_chapter_complete)}
                    maxLength={180}
                    placeholder="e.g. Atomic Structure"
                    value={formState.unit_name ?? ""}
                    onFocus={() => setUnitSuggestOpen(true)}
                    onBlur={() => setUnitSuggestOpen(false)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && unitSuggestOpen) {
                        e.stopPropagation();
                        setUnitSuggestOpen(false);
                      }
                    }}
                    onChange={(e) => {
                      updateField("unit_name", e.target.value);
                      setUnitSuggestOpen(true);
                    }}
                    className="field-input"
                  />
                  {unitSuggestOpen && activeUnitSuggestions.length > 0 && (
                    <ul
                      role="listbox"
                      aria-label="Unit name suggestions"
                      className="absolute top-full right-0 left-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-lg border py-1 shadow-lg"
                      style={{
                        backgroundColor: "var(--surface)",
                        borderColor: "var(--border-strong)",
                      }}
                    >
                      {activeUnitSuggestions.map((suggestion) => (
                        <li key={suggestion} role="option" aria-selected={false}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              updateField("unit_name", suggestion);
                              setUnitSuggestOpen(false);
                            }}
                            className="block w-full truncate px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--surface-muted)]"
                            style={{ color: "var(--fg)" }}
                          >
                            {suggestion}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <div>
                <label htmlFor="f-summary" className="mb-1 block text-xs font-medium">
                  {formState.is_chapter_complete ? "Topics Covered Till Date (optional)" : "Short Summary"}
                </label>
                <input
                  id="f-summary"
                  type="text"
                  value={formState.summary ?? ""}
                  onChange={(e) => updateField("summary", e.target.value)}
                  className="field-input"
                  placeholder={
                    formState.is_chapter_complete
                      ? "e.g. Covers lectures 1–9 up to Cayley-Hamilton theorem"
                      : undefined
                  }
                />
              </div>
              <div>
                <label htmlFor="f-content" className="mb-1 block text-xs font-medium">
                  Detailed Notes (optional if attaching PDF)
                </label>
                <textarea
                  id="f-content"
                  rows={5}
                  value={formState.content_markdown ?? ""}
                  onChange={(e) => updateField("content_markdown", e.target.value)}
                  className="field-input"
                />
              </div>
            </>
          )}

          {entityType === "assignments" && (
            <>
              <div>
                <label htmlFor="f-assign-title" className="mb-1 block text-xs font-medium">
                  Assignment Title *
                </label>
                <input
                  id="f-assign-title"
                  type="text"
                  required
                  value={formState.title ?? ""}
                  onChange={(e) => updateField("title", e.target.value)}
                  className="field-input"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="f-due" className="mb-1 block text-xs font-medium">
                    Last Date
                  </label>
                  <input
                    id="f-due"
                    type="date"
                    value={formState.due_at ?? ""}
                    onChange={(e) => updateField("due_at", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-mode" className="mb-1 block text-xs font-medium">
                    Submission Format
                  </label>
                  <input
                    id="f-mode"
                    type="text"
                    value={formState.submission_mode ?? ""}
                    onChange={(e) => updateField("submission_mode", e.target.value)}
                    placeholder="Handwritten A4"
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-marks" className="mb-1 block text-xs font-medium">
                    Max Marks
                  </label>
                  <input
                    id="f-marks"
                    type="number"
                    step="0.5"
                    min={0}
                    value={formState.max_marks ?? ""}
                    onChange={(e) => updateField("max_marks", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="f-instr" className="mb-1 block text-xs font-medium">
                  Professor&apos;s Instructions
                </label>
                <textarea
                  id="f-instr"
                  rows={3}
                  value={formState.professor_instructions ?? ""}
                  onChange={(e) => updateField("professor_instructions", e.target.value)}
                  className="field-input"
                  placeholder="Cover page details, penalties, submission rules..."
                />
              </div>
              <div>
                <label htmlFor="f-how" className="mb-1 block text-xs font-medium">
                  How to Make the Assignment (Step-by-Step Guide)
                </label>
                <textarea
                  id="f-how"
                  rows={4}
                  value={formState.how_to_make ?? ""}
                  onChange={(e) => updateField("how_to_make", e.target.value)}
                  className="field-input"
                  placeholder="1. Prepare cover page... 2. Copy each question..."
                />
              </div>
            </>
          )}

          {entityType === "syllabus_topics" && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="f-sy-unit" className="mb-1 block text-xs font-medium">
                    Unit No. *
                  </label>
                  <input
                    id="f-sy-unit"
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={formState.unit_number ?? 1}
                    onChange={(e) => updateField("unit_number", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="f-sy-unit-title" className="mb-1 block text-xs font-medium">
                    Unit Title *
                  </label>
                  <input
                    id="f-sy-unit-title"
                    type="text"
                    required
                    value={formState.unit_title ?? ""}
                    onChange={(e) => updateField("unit_title", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="f-sy-topic" className="mb-1 block text-xs font-medium">
                  Topic Title *
                </label>
                <input
                  id="f-sy-topic"
                  type="text"
                  required
                  value={formState.topic_title ?? ""}
                  onChange={(e) => updateField("topic_title", e.target.value)}
                  className="field-input"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-sy-status" className="mb-1 block text-xs font-medium">
                    Status *
                  </label>
                  <select
                    id="f-sy-status"
                    value={formState.status ?? "ongoing"}
                    onChange={(e) => updateField("status", e.target.value)}
                    className="field-input"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-sy-order" className="mb-1 block text-xs font-medium">
                    Sort Order
                  </label>
                  <input
                    id="f-sy-order"
                    type="number"
                    min={0}
                    value={formState.sort_order ?? 0}
                    onChange={(e) => updateField("sort_order", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="f-sy-notes" className="mb-1 block text-xs font-medium">
                  Notes (optional)
                </label>
                <input
                  id="f-sy-notes"
                  type="text"
                  value={formState.notes ?? ""}
                  onChange={(e) => updateField("notes", e.target.value)}
                  className="field-input"
                />
              </div>
            </>
          )}

          {entityType === "important_questions" && (
            <>
              <label
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm"
                style={{
                  borderColor: formState.is_pyq ? "var(--accent)" : "var(--border)",
                  backgroundColor: formState.is_pyq ? "var(--accent-soft)" : "var(--surface)",
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(formState.is_pyq)}
                  onChange={(e) => updateField("is_pyq", e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="font-medium">
                  Previous Year Question Paper (PYQ)
                </span>
              </label>
              <div>
                <label htmlFor="f-q-text" className="mb-1 block text-xs font-medium">
                  {formState.is_pyq ? "PYQ Title / Paper Details *" : "Question Text *"}
                </label>
                <textarea
                  id="f-q-text"
                  rows={3}
                  required
                  value={formState.question_text ?? ""}
                  onChange={(e) => updateField("question_text", e.target.value)}
                  placeholder={
                    formState.is_pyq
                      ? "e.g. 2024 End-Sem PYQ — Engineering Mathematics I"
                      : "Enter the important question..."
                  }
                  className="field-input"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-q-chapter" className="mb-1 block text-xs font-medium">
                    Chapter Name
                  </label>
                  <input
                    id="f-q-chapter"
                    type="text"
                    value={formState.chapter_name ?? ""}
                    onChange={(e) => updateField("chapter_name", e.target.value)}
                    placeholder="e.g. Matrices & Determinants"
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-q-marks" className="mb-1 block text-xs font-medium">
                    Marks Weightage
                  </label>
                  <input
                    id="f-q-marks"
                    type="text"
                    value={formState.marks ?? ""}
                    onChange={(e) => updateField("marks", e.target.value)}
                    placeholder="e.g. 5 Marks / 10 Marks"
                    className="field-input"
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm" style={{ borderColor: "var(--border)" }}>
                <input
                  type="checkbox"
                  checked={Boolean(formState.is_professor_marked)}
                  onChange={(e) => updateField("is_professor_marked", e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="font-medium">Marked directly by professor</span>
              </label>
              <div>
                <label htmlFor="f-q-pnote" className="mb-1 block text-xs font-medium">
                  Professor Note (optional)
                </label>
                <input
                  id="f-q-pnote"
                  type="text"
                  value={formState.professor_note ?? ""}
                  onChange={(e) => updateField("professor_note", e.target.value)}
                  className="field-input"
                  placeholder="e.g. Repeated in last 3 mid-sem papers"
                />
              </div>
              <div>
                <label htmlFor="f-q-hint" className="mb-1 block text-xs font-medium">
                  Answer Hint / Key Points
                </label>
                <textarea
                  id="f-q-hint"
                  rows={2}
                  value={formState.answer_hint ?? ""}
                  onChange={(e) => updateField("answer_hint", e.target.value)}
                  className="field-input"
                />
              </div>
            </>
          )}

          {entityType === "exams" && (
            <>
              <div>
                <label htmlFor="f-e-title" className="mb-1 block text-xs font-medium">
                  Exam Title *
                </label>
                <input
                  id="f-e-title"
                  type="text"
                  required
                  value={formState.title ?? ""}
                  onChange={(e) => updateField("title", e.target.value)}
                  className="field-input"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-e-type" className="mb-1 block text-xs font-medium">
                    Type *
                  </label>
                  <select
                    id="f-e-type"
                    value={formState.exam_type ?? "mid_sem"}
                    onChange={(e) => updateField("exam_type", e.target.value)}
                    className="field-input"
                  >
                    {Object.entries(EXAM_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-e-date" className="mb-1 block text-xs font-medium">
                    Exam Date *
                  </label>
                  <input
                    id="f-e-date"
                    type="date"
                    required
                    value={formState.exam_date ?? ""}
                    onChange={(e) => updateField("exam_date", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="f-e-start" className="mb-1 block text-xs font-medium">
                    Start Time
                  </label>
                  <input
                    id="f-e-start"
                    type="text"
                    placeholder="10:00 AM"
                    value={formState.start_time ?? ""}
                    onChange={(e) => updateField("start_time", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-e-end" className="mb-1 block text-xs font-medium">
                    End Time
                  </label>
                  <input
                    id="f-e-end"
                    type="text"
                    placeholder="12:00 PM"
                    value={formState.end_time ?? ""}
                    onChange={(e) => updateField("end_time", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-e-room" className="mb-1 block text-xs font-medium">
                    Room / Venue
                  </label>
                  <input
                    id="f-e-room"
                    type="text"
                    placeholder="Hall 204"
                    value={formState.room ?? ""}
                    onChange={(e) => updateField("room", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="f-e-scope" className="mb-1 block text-xs font-medium">
                  Syllabus Covered
                </label>
                <textarea
                  id="f-e-scope"
                  rows={2}
                  value={formState.syllabus_scope ?? ""}
                  onChange={(e) => updateField("syllabus_scope", e.target.value)}
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="f-e-instr" className="mb-1 block text-xs font-medium">
                  Exam Instructions
                </label>
                <textarea
                  id="f-e-instr"
                  rows={2}
                  value={formState.instructions ?? ""}
                  onChange={(e) => updateField("instructions", e.target.value)}
                  className="field-input"
                />
              </div>
            </>
          )}

          {entityType === "opportunities" && (
            <>
              <div>
                <label htmlFor="f-o-title" className="mb-1 block text-xs font-medium">
                  Title *
                </label>
                <input
                  id="f-o-title"
                  type="text"
                  required
                  value={formState.title ?? ""}
                  onChange={(e) => updateField("title", e.target.value)}
                  placeholder="e.g. Smart India Hackathon 2027"
                  className="field-input"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="f-o-type" className="mb-1 block text-xs font-medium">
                    Type *
                  </label>
                  <select
                    id="f-o-type"
                    value={formState.opportunity_type ?? "hackathon"}
                    onChange={(e) => updateField("opportunity_type", e.target.value)}
                    className="field-input"
                  >
                    {Object.entries(OPPORTUNITY_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="f-o-mode" className="mb-1 block text-xs font-medium">
                    Mode
                  </label>
                  <select
                    id="f-o-mode"
                    value={formState.mode ?? "Online"}
                    onChange={(e) => updateField("mode", e.target.value)}
                    className="field-input"
                  >
                    <option value="Online">Online</option>
                    <option value="Offline">Offline</option>
                    <option value="Hybrid">Hybrid</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-o-team" className="mb-1 block text-xs font-medium">
                    Team Size
                  </label>
                  <input
                    id="f-o-team"
                    type="text"
                    value={formState.team_size ?? ""}
                    onChange={(e) => updateField("team_size", e.target.value)}
                    placeholder="e.g. 2–4 members"
                    className="field-input"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-o-org" className="mb-1 block text-xs font-medium">
                    Organizer
                  </label>
                  <input
                    id="f-o-org"
                    type="text"
                    value={formState.organizer ?? ""}
                    onChange={(e) => updateField("organizer", e.target.value)}
                    placeholder="e.g. Devfolio / IEEE / College Club"
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-o-prize" className="mb-1 block text-xs font-medium">
                    Prize / Perks
                  </label>
                  <input
                    id="f-o-prize"
                    type="text"
                    value={formState.prize_pool ?? ""}
                    onChange={(e) => updateField("prize_pool", e.target.value)}
                    placeholder="e.g. ₹1,00,000 + Internship"
                    className="field-input"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="f-o-deadline" className="mb-1 block text-xs font-medium">
                    Registration Deadline
                  </label>
                  <input
                    id="f-o-deadline"
                    type="datetime-local"
                    value={formState.registration_deadline ?? ""}
                    onChange={(e) => updateField("registration_deadline", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-o-start" className="mb-1 block text-xs font-medium">
                    Event Start Date
                  </label>
                  <input
                    id="f-o-start"
                    type="date"
                    value={formState.event_start_date ?? ""}
                    onChange={(e) => updateField("event_start_date", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-o-end" className="mb-1 block text-xs font-medium">
                    Event End Date
                  </label>
                  <input
                    id="f-o-end"
                    type="date"
                    value={formState.event_end_date ?? ""}
                    onChange={(e) => updateField("event_end_date", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="f-o-loc" className="mb-1 block text-xs font-medium">
                  Location / Venue
                </label>
                <input
                  id="f-o-loc"
                  type="text"
                  value={formState.location ?? ""}
                  onChange={(e) => updateField("location", e.target.value)}
                  placeholder="e.g. Remote / Campus Auditorium"
                  className="field-input"
                />
              </div>

              <div>
                <label htmlFor="f-o-url" className="mb-1 block text-xs font-medium">
                  Primary Registration / Apply Link
                </label>
                <input
                  id="f-o-url"
                  type="url"
                  value={formState.registration_url ?? ""}
                  onChange={(e) => updateField("registration_url", e.target.value)}
                  placeholder="https://unstop.com/..."
                  className="field-input"
                />
              </div>

              <div>
                <label htmlFor="f-o-links" className="mb-1 block text-xs font-medium">
                  Extra Links (one per line: Label | https://...)
                </label>
                <textarea
                  id="f-o-links"
                  rows={3}
                  value={formState.external_links_text ?? ""}
                  onChange={(e) => updateField("external_links_text", e.target.value)}
                  placeholder={"Rulebook | https://example.com/rules\nDiscord | https://discord.gg/..."}
                  className="field-input font-mono text-xs"
                />
              </div>

              <div>
                <label htmlFor="f-o-details" className="mb-1 block text-xs font-medium">
                  Details, Tracks &amp; Eligibility
                </label>
                <textarea
                  id="f-o-details"
                  rows={4}
                  value={formState.details ?? ""}
                  onChange={(e) => updateField("details", e.target.value)}
                  placeholder="Describe themes, eligibility, judging criteria, or tips..."
                  className="field-input"
                />
              </div>
            </>
          )}

          {entityType === "announcements" && (
            <>
              <div>
                <label htmlFor="f-a-title" className="mb-1 block text-xs font-medium">
                  Announcement Headline *
                </label>
                <input
                  id="f-a-title"
                  type="text"
                  required
                  value={formState.title ?? ""}
                  onChange={(e) => updateField("title", e.target.value)}
                  placeholder="e.g. Tomorrow's Physics Lab Moved to Room 302"
                  className="field-input"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="f-a-priority" className="mb-1 block text-xs font-medium">
                    Priority *
                  </label>
                  <select
                    id="f-a-priority"
                    value={formState.priority ?? "important"}
                    onChange={(e) => updateField("priority", e.target.value)}
                    className="field-input"
                  >
                    <option value="normal">Notice</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="f-a-date" className="mb-1 block text-xs font-medium">
                    Date *
                  </label>
                  <input
                    id="f-a-date"
                    type="date"
                    required
                    value={formState.announcement_date ?? ""}
                    onChange={(e) => updateField("announcement_date", e.target.value)}
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-a-exp" className="mb-1 block text-xs font-medium">
                    Hide After (optional)
                  </label>
                  <input
                    id="f-a-exp"
                    type="date"
                    value={formState.expires_on ?? ""}
                    onChange={(e) => updateField("expires_on", e.target.value)}
                    className="field-input"
                  />
                </div>
              </div>

              <label
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm"
                style={{ borderColor: "var(--border)" }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(formState.is_pinned)}
                  onChange={(e) => updateField("is_pinned", e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="font-medium">
                  Pin to top (also displays a notice strip on Today&apos;s Overview)
                </span>
              </label>

              <div>
                <label htmlFor="f-a-body" className="mb-1 block text-xs font-medium">
                  Message *
                </label>
                <textarea
                  id="f-a-body"
                  rows={4}
                  required
                  value={formState.body ?? ""}
                  onChange={(e) => updateField("body", e.target.value)}
                  placeholder="Write the full announcement details..."
                  className="field-input"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-a-cta-label" className="mb-1 block text-xs font-medium">
                    Link Button Label (optional)
                  </label>
                  <input
                    id="f-a-cta-label"
                    type="text"
                    value={formState.action_label ?? ""}
                    onChange={(e) => updateField("action_label", e.target.value)}
                    placeholder="e.g. Open Form / Read Circular"
                    className="field-input"
                  />
                </div>
                <div>
                  <label htmlFor="f-a-cta-url" className="mb-1 block text-xs font-medium">
                    Link URL (optional)
                  </label>
                  <input
                    id="f-a-cta-url"
                    type="url"
                    value={formState.action_url ?? ""}
                    onChange={(e) => updateField("action_url", e.target.value)}
                    placeholder="https://..."
                    className="field-input"
                  />
                </div>
              </div>
            </>
          )}

          {/* Existing PDFs on edit */}
          {SUPPORTS_FILES[entityType] &&
            editingItem &&
            Array.isArray(editingItem.documents) &&
            editingItem.documents.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--fg-muted)" }}>
                  Current Live Attachment(s)
                </p>
                {editingItem.documents.map((doc: DocumentAttachment) => {
                  const markedRemove = removedDocIds.includes(doc.id);
                  return (
                    <div
                      key={doc.id}
                      className="flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border px-3 py-2 text-xs"
                      style={{
                        borderColor: "var(--border)",
                        opacity: markedRemove ? 0.55 : 1,
                      }}
                    >
                      <span
                        title={doc.file_name}
                        className={
                          markedRemove
                            ? "min-w-0 flex-1 truncate line-through"
                            : "min-w-0 flex-1 truncate font-medium"
                        }
                      >
                        {doc.file_name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRemovedDocIds((prev) =>
                            prev.includes(doc.id)
                              ? prev.filter((x) => x !== doc.id)
                              : [...prev, doc.id]
                          )
                        }
                        className="shrink-0 whitespace-nowrap text-xs font-medium"
                        style={{ color: markedRemove ? "var(--accent)" : "var(--status-danger)" }}
                      >
                        {markedRemove ? "Undo remove" : "Mark to remove"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

          {SUPPORTS_FILES[entityType] && (
            <PdfUploader
              userId={userId}
              bucket={isMain ? "public-docs" : "pending-docs"}
              uploadedFiles={uploadedFiles}
              onChange={setUploadedFiles}
            />
          )}

          <div>
            <label htmlFor="f-summary-note" className="mb-1 block text-xs font-medium">
              Short note about this update (optional)
            </label>
            <input
              id="f-summary-note"
              type="text"
              value={summaryNote}
              onChange={(e) => setSummaryNote(e.target.value)}
              placeholder="e.g. Updated PDF with solved numericals"
              className="field-input"
            />
          </div>

          <div
            className="flex flex-wrap items-center justify-end gap-2 border-t pt-4"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave("draft")}
              className="btn-secondary"
            >
              Save Draft
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isMain ? "Publish Live" : "Submit for Approval"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk-Add Syllabus Topics Modal */}
      {entityType === "syllabus_topics" && (
        <ModalDialog
          open={bulkOpen}
          onClose={() => setBulkOpen(false)}
          title="Bulk-Add Syllabus Topics"
          description="Paste one topic per line (up to 60 at once). Bullet points and numbering are cleaned automatically."
          maxWidthClass="max-w-2xl"
        >
          <form onSubmit={handleBulkSubmit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="bk-subj" className="mb-1 block text-xs font-medium">
                  Subject *
                </label>
                <select
                  id="bk-subj"
                  required
                  value={bulkState.subject_id}
                  onChange={(e) =>
                    setBulkState((prev) => ({ ...prev, subject_id: e.target.value }))
                  }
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
                <label htmlFor="bk-sem" className="mb-1 block text-xs font-medium">
                  Semester *
                </label>
                <select
                  id="bk-sem"
                  required
                  value={bulkState.semester_id}
                  onChange={(e) =>
                    setBulkState((prev) => ({ ...prev, semester_id: e.target.value }))
                  }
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
                <label htmlFor="bk-unit-num" className="mb-1 block text-xs font-medium">
                  Unit Number *
                </label>
                <input
                  id="bk-unit-num"
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={bulkState.unit_number}
                  onChange={(e) =>
                    setBulkState((prev) => ({
                      ...prev,
                      unit_number: Number(e.target.value) || 1,
                    }))
                  }
                  className="field-input"
                />
              </div>
              <div>
                <label htmlFor="bk-status" className="mb-1 block text-xs font-medium">
                  Initial Status *
                </label>
                <select
                  id="bk-status"
                  value={bulkState.status}
                  onChange={(e) =>
                    setBulkState((prev) => ({
                      ...prev,
                      status: e.target.value as "upcoming" | "ongoing" | "completed",
                    }))
                  }
                  className="field-input"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="ongoing">Ongoing</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="bk-unit-title" className="mb-1 block text-xs font-medium">
                Unit Title *
              </label>
              <input
                id="bk-unit-title"
                required
                value={bulkState.unit_title}
                onChange={(e) =>
                  setBulkState((prev) => ({ ...prev, unit_title: e.target.value }))
                }
                placeholder="e.g. Matrices & Linear Systems"
                className="field-input"
              />
            </div>

            <fieldset>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <legend className="text-xs font-medium">Applies To Branches *</legend>
                <button
                  type="button"
                  onClick={() =>
                    setBulkState((prev) => ({
                      ...prev,
                      branch_ids:
                        prev.branch_ids.length === branches.length ? [] : allBranchIds,
                    }))
                  }
                  className="text-[11px] font-medium hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  {bulkState.branch_ids.length === branches.length
                    ? "Clear all"
                    : "Select all"}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => {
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
                          setBulkState((prev) => ({
                            ...prev,
                            branch_ids: prev.branch_ids.includes(b.id)
                              ? prev.branch_ids.filter((id) => id !== b.id)
                              : [...prev.branch_ids, b.id],
                          }))
                        }
                        className="h-3.5 w-3.5"
                      />
                      {b.short_label}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="bk-lines" className="text-xs font-medium">
                  Topics (one per line) *
                </label>
                <span className="font-mono text-[11px]" style={{ color: "var(--accent)" }}>
                  {bulkLineCount} topic{bulkLineCount === 1 ? "" : "s"} detected
                </span>
              </div>
              <textarea
                id="bk-lines"
                rows={7}
                required
                value={bulkState.topics_text}
                onChange={(e) =>
                  setBulkState((prev) => ({ ...prev, topics_text: e.target.value }))
                }
                placeholder={
                  "Rank of a Matrix\nRow Echelon Form\nGauss-Jordan Elimination\nEigenvalues and Eigenvectors\nCayley-Hamilton Theorem"
                }
                className="field-input"
              />
            </div>

            <div
              className="flex flex-wrap items-center justify-end gap-2 border-t pt-4"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={bulkSaving} className="btn-primary">
                {bulkSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                {isMain
                  ? `Add ${bulkLineCount || ""} Topics Live`
                  : `Submit ${bulkLineCount || ""} Topics`}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}

