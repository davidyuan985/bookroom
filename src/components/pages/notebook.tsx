"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  ExternalLink,
  FolderOpen,
  LoaderCircle,
  MessageSquareText,
  Network,
  RotateCcw,
  Send,
  Sigma,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { mutate, refresh, useApi } from "@/lib/api";
import {
  type Course,
  type NotebookSource,
  type Progress,
  type Resource,
  materialTypes,
  sizeText,
} from "@/lib/models";
import {
  AssistantMarkdown,
  type Answer,
  type Turn,
  splitFollowups,
} from "../assistant";
import { FileTypeBadge } from "../file-badge";
import { DocumentPreview } from "../reader";
import { Empty, ErrorBox, Loading, PageTitle } from "../ui";

const PREVIEWABLE_FORMATS = new Set([
  "pdf",
  "epub",
  "txt",
  "docx",
  "ppt",
  "pptx",
  "jpg",
  "png",
  "webp",
]);

const NOTEBOOK_PRESET_BUTTONS = [
  {
    id: "quiz",
    label: "随堂小检测",
    desc: "5 题巩固 + 文末解析",
    Icon: ClipboardCheck,
  },
  {
    id: "outline",
    label: "核心知识框架",
    desc: "章节定理与逻辑脉络",
    Icon: Network,
  },
  {
    id: "mistakes",
    label: "重难点与易错点",
    desc: "高频考点与条件边界",
    Icon: AlertTriangle,
  },
  {
    id: "formulas",
    label: "公式与例题精讲",
    desc: "核心公式推导与例题",
    Icon: Sigma,
  },
] as const;

type NotebookPresetKey = (typeof NOTEBOOK_PRESET_BUTTONS)[number]["id"];

type NotebookNoteItem = {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  kind: string;
  content: string;
  sourceIds: string[];
  createdAt: string;
};

const NOTE_KIND_LABELS: Record<string, string> = {
  QUIZ: "随堂小测",
  OUTLINE: "知识框架",
  MISTAKES: "重难点",
  FORMULAS: "公式精讲",
  NOTE: "课程笔记",
};

function isPreviewable(format: string) {
  return PREVIEWABLE_FORMATS.has(format.toLowerCase());
}

export function NotebookPage() {
  const params = useSearchParams();
  const initialCourseId = params.get("courseId") || "";
  const initialResourceId = params.get("resourceId") || "";

  const coursesApi = useApi<{ items: Course[] }>("/courses?all=1");
  const aiStatus = useApi<{ configured: boolean; model: string }>("/ai/status");
  const aiQuota = useApi<{ used: number; limit: number; remaining: number }>(
    "/me/ai-quota",
  );

  const [courseId, setCourseId] = useState(initialCourseId);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeResourceId, setActiveResourceId] = useState(initialResourceId);
  const [activeLocator, setActiveLocator] = useState("");
  const [jumpTrigger, setJumpTrigger] = useState<{
    page: number;
    seq: number;
  } | null>(null);
  const [question, setQuestion] = useState("");
  const [activePreset, setActivePreset] = useState<NotebookPresetKey | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"chat" | "notes">("chat");
  const [savingTurnIdx, setSavingTurnIdx] = useState<number | null>(null);
  const [savedTurnIdxs, setSavedTurnIdxs] = useState<number[]>([]);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState("ALL");
  const [onlyTextReady, setOnlyTextReady] = useState(false);
  const [sourcePageLimit, setSourcePageLimit] = useState(12);
  const [dockHidden, setDockHidden] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);

  const attemptRef = useRef<{ question: string; key: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const hydratedCourseRef = useRef<string>("");
  const lastScrollYRef = useRef<number>(0);

  const courses = coursesApi.data?.items ?? [];

  useEffect(() => {
    if (courseId || !courses.length) return;
    const followedWithRes = courses.find((c) => c.followed && c.resourceCount > 0);
    const anyWithRes = courses.find((c) => c.resourceCount > 0);
    setCourseId((followedWithRes ?? anyWithRes ?? courses[0]).id);
  }, [courseId, courses]);

  const sourcesApi = useApi<{ course?: { id: string }; items: NotebookSource[] }>(
    courseId ? `/notebook/sources?courseId=${courseId}` : null,
  );
  const notesApi = useApi<{ items: NotebookNoteItem[] }>(
    courseId ? `/notebook/notes?courseId=${courseId}` : null,
  );
  const sources = useMemo(
    () =>
      sourcesApi.data?.course?.id === courseId ? sourcesApi.data.items : [],
    [sourcesApi.data, courseId],
  );

  const previewableSources = useMemo(
    () => sources.filter((s) => isPreviewable(s.format)),
    [sources],
  );

  const usableSources = useMemo(
    () => sources.filter((s) => s.hasText || isPreviewable(s.format)),
    [sources],
  );

  useEffect(() => {
    if (
      !courseId ||
      !sourcesApi.data ||
      sourcesApi.data.course?.id !== courseId
    )
      return;
    if (hydratedCourseRef.current === courseId) return;
    hydratedCourseRef.current = courseId;

    const items = sourcesApi.data.items;
    const previewItems = items.filter((s) => isPreviewable(s.format));
    const textItems = items.filter((s) => s.hasText);
    const preTarget = items.find((s) => s.id === initialResourceId);

    if (preTarget && isPreviewable(preTarget.format)) {
      setActiveResourceId(preTarget.id);
    } else {
      setActiveResourceId(previewItems[0]?.id ?? "");
    }

    let restored = false;
    try {
      const raw = localStorage.getItem(`bookroom-notebook:${courseId}`);
      if (raw) {
        const saved = JSON.parse(raw) as {
          turns?: Turn[];
          selectedIds?: string[];
        };
        if (Array.isArray(saved.turns) && saved.turns.length) {
          setTurns(saved.turns.slice(-24));
        }
        if (Array.isArray(saved.selectedIds) && !preTarget?.hasText) {
          const validIds = saved.selectedIds.filter((id) =>
            textItems.some((t) => t.id === id),
          );
          if (validIds.length) {
            setSelectedIds(validIds.slice(0, 10));
            restored = true;
          }
        }
      }
    } catch {
      // ignore storage errors
    }

    if (preTarget?.hasText) {
      setSelectedIds([preTarget.id]);
    } else if (!restored) {
      setSelectedIds(textItems.slice(0, 3).map((s) => s.id));
    }
  }, [courseId, sourcesApi.data, initialResourceId]);

  useEffect(() => {
    if (!courseId || hydratedCourseRef.current !== courseId) return;
    try {
      localStorage.setItem(
        `bookroom-notebook:${courseId}`,
        JSON.stringify({
          turns: turns.slice(-24),
          selectedIds,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [courseId, turns, selectedIds]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (dockRef.current && !dockRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [pickerOpen]);

  // Show dock when scrolling down (往下滑) and hide when scrolling up (上滑)
  useEffect(() => {
    lastScrollYRef.current = window.scrollY;
    const keepVisible = () =>
      chatOpen || pickerOpen || inputFocused || busy;

    const onScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastScrollYRef.current;
      if (currentY <= 32 || keepVisible()) {
        setDockHidden(false);
        lastScrollYRef.current = currentY;
        return;
      }
      if (delta > 10) {
        setDockHidden(false);
        lastScrollYRef.current = currentY;
      } else if (delta < -10) {
        setDockHidden(true);
        lastScrollYRef.current = currentY;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (keepVisible()) {
        setDockHidden(false);
        return;
      }
      if (e.deltaY > 12) {
        setDockHidden(false);
      } else if (e.deltaY < -12 && window.scrollY > 32) {
        setDockHidden(true);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onWheel);
    };
  }, [chatOpen, pickerOpen, inputFocused, busy]);

  const activeResourceApi = useApi<Resource>(
    activeResourceId &&
      previewableSources.some((s) => s.id === activeResourceId)
      ? `/resources/${activeResourceId}`
      : null,
  );
  const activeProgressApi = useApi<{ progress: Progress | null }>(
    activeResourceId &&
      previewableSources.some((s) => s.id === activeResourceId)
      ? `/resources/${activeResourceId}/progress`
      : null,
  );

  useEffect(() => {
    if (chatOpen) {
      scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
    }
  }, [turns.length, busy, chatOpen]);

  useEffect(() => {
    if (!busy) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  function handleCourseChange(nextCourseId: string) {
    setCourseId(nextCourseId);
    hydratedCourseRef.current = "";
    setSelectedIds([]);
    setActiveResourceId("");
    setActiveLocator("");
    setTurns([]);
    setError("");
    setPickerOpen(false);
    setChatOpen(false);
    setDrawerTab("chat");
    setSavedTurnIdxs([]);
    setDockHidden(false);
    setSourceFilter("");
    setSourceTypeFilter("ALL");
    setOnlyTextReady(false);
    setSourcePageLimit(12);
    setActivePreset(null);
    attemptRef.current = null;
  }

  function toggleSource(s: NotebookSource) {
    if (!s.hasText) return;
    setSelectedIds((prev) => {
      if (prev.includes(s.id)) return prev.filter((id) => id !== s.id);
      if (prev.length >= 10) return prev;
      return [...prev, s.id];
    });
  }

  const handleProgress = useCallback((p: Progress) => {
    setActiveLocator(
      p.format === "pdf"
        ? `第 ${p.position} 页`
        : p.format === "epub"
          ? p.position
          : `位置 ${p.position}`,
    );
  }, []);

  function handleLocateCitation(locator: string, resourceId?: string) {
    const targetId = resourceId || activeResourceId;
    if (
      targetId &&
      targetId !== activeResourceId &&
      previewableSources.some((s) => s.id === targetId)
    ) {
      setActiveResourceId(targetId);
    }
    const pageNum = Number(/\d+/.exec(locator)?.[0]);
    if (pageNum >= 1) {
      setJumpTrigger({ page: pageNum, seq: Date.now() });
    }
    window.dispatchEvent(
      new CustomEvent("bookroom:locate", { detail: { locator } }),
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveTurnAsNote(turnIdx: number, content: string) {
    if (!courseId || savingTurnIdx !== null) return;
    const prevUser = [...turns.slice(0, turnIdx)]
      .reverse()
      .find((t) => t.role === "user");
    const rawTitle = (prevUser?.content || "课程伴读笔记").trim();
    const title = rawTitle.slice(0, 60);
    const kind = rawTitle.includes("小检测")
      ? "QUIZ"
      : rawTitle.includes("框架")
        ? "OUTLINE"
        : rawTitle.includes("易错") || rawTitle.includes("重难点")
          ? "MISTAKES"
          : rawTitle.includes("公式")
            ? "FORMULAS"
            : "NOTE";
    setSavingTurnIdx(turnIdx);
    setError("");
    try {
      await mutate("/notebook/notes", {
        courseId,
        title,
        kind,
        content: splitFollowups(content).body,
        sourceIds: selectedIds,
      });
      setSavedTurnIdxs((prev) =>
        prev.includes(turnIdx) ? prev : [...prev, turnIdx],
      );
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingTurnIdx(null);
    }
  }

  async function removeSavedNote(noteId: string) {
    setDeletingNoteId(noteId);
    setError("");
    try {
      await mutate(`/notebook/notes/${noteId}`, undefined, "DELETE");
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeletingNoteId(null);
    }
  }

  function selectPreset(pid: NotebookPresetKey) {
    setActivePreset((prev) => (prev === pid ? null : pid));
    setChatOpen(true);
    setDockHidden(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  async function askQuestion(override?: string) {
    const rawText = (override ?? question).trim();
    const presetMeta = activePreset
      ? NOTEBOOK_PRESET_BUTTONS.find((p) => p.id === activePreset) ?? null
      : null;
    if ((!rawText && !presetMeta) || busy || !courseId || !selectedIds.length)
      return;
    const displayQuestion = presetMeta
      ? rawText
        ? `${presetMeta.label} · ${rawText}`
        : presetMeta.label
      : rawText;
    const attemptSig = presetMeta ? `${presetMeta.id}:${rawText}` : rawText;
    const reuse =
      attemptRef.current?.question === attemptSig
        ? attemptRef.current.key
        : crypto.randomUUID();
    attemptRef.current = { question: attemptSig, key: reuse };
    if (!override) setQuestion("");
    const sentPreset = override ? null : presetMeta?.id ?? null;
    if (!override) setActivePreset(null);
    setPickerOpen(false);
    setChatOpen(true);
    setDockHidden(false);
    setBusy(true);
    setError("");
    try {
      const res = await mutate<Answer>("/notebook/ask", {
        courseId,
        resourceIds: selectedIds,
        ...(sentPreset ? { preset: sentPreset } : {}),
        ...(rawText ? { question: rawText } : {}),
        history: turns.slice(-4).map((t) => ({ role: t.role, content: t.content })),
        ...(activeResourceId ? { activeResourceId } : {}),
        ...(activeLocator ? { activeLocator } : {}),
        preferNearbyPages: true,
        requestKey: reuse,
      });
      attemptRef.current = null;
      setRemaining(res.remaining);
      setTurns((prev) => [
        ...prev,
        { role: "user", content: displayQuestion },
        { role: "assistant", content: res.answer, sources: res.sources },
      ]);
    } catch (e) {
      setError((e as Error).message);
      if (!override) {
        setQuestion(rawText);
        if (sentPreset) setActivePreset(sentPreset);
      }
    } finally {
      setBusy(false);
    }
  }

  const categories = useMemo(
    () => courses.filter((c) => !c.parentId),
    [courses],
  );
  const activeCourseObj = useMemo(
    () => courses.find((c) => c.id === courseId) ?? null,
    [courses, courseId],
  );
  const activeCategoryId = activeCourseObj
    ? activeCourseObj.parentId || activeCourseObj.id
    : categories[0]?.id || "";
  const subcoursesForCategory = useMemo(
    () => courses.filter((c) => c.parentId === activeCategoryId),
    [courses, activeCategoryId],
  );

  const availableMaterialTypes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of usableSources) {
      const mt = s.materialType || "OTHER";
      counts.set(mt, (counts.get(mt) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [usableSources]);

  const filteredUsableSources = useMemo(() => {
    const q = sourceFilter.trim().toLowerCase();
    return usableSources.filter((s) => {
      if (sourceTypeFilter !== "ALL" && (s.materialType || "OTHER") !== sourceTypeFilter)
        return false;
      if (onlyTextReady && !s.hasText) return false;
      if (
        q &&
        !s.title.toLowerCase().includes(q) &&
        !s.format.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [usableSources, sourceFilter, sourceTypeFilter, onlyTextReady]);
  const pagedSources = filteredUsableSources.slice(0, sourcePageLimit);

  const selectedSources = useMemo(
    () =>
      selectedIds
        .map((id) => sources.find((s) => s.id === id))
        .filter((s): s is NotebookSource => Boolean(s)),
    [selectedIds, sources],
  );

  const readySourcesCount = usableSources.filter((s) => s.hasText).length;
  const effectiveRemaining = remaining ?? aiQuota.data?.remaining ?? null;
  const activeIsPreviewable =
    Boolean(activeResourceId) &&
    previewableSources.some((s) => s.id === activeResourceId);
  const activeSourceObj = activeResourceId
    ? sources.find((s) => s.id === activeResourceId) ?? null
    : null;
  const isMultiPageActive = Boolean(
    (activeSourceObj &&
      (["pdf", "ppt", "pptx", "epub", "docx"].includes(activeSourceObj.format) ||
        activeSourceObj.chunkCount > 3)) ||
      selectedSources.some(
        (s) =>
          ["pdf", "ppt", "pptx", "epub", "docx"].includes(s.format) ||
          s.chunkCount > 3,
      ),
  );

  return (
    <div className="notebook-page">
      <PageTitle
        eyebrow="SUBJECT NOTEBOOK WORKSPACE"
        title="同科伴读 Notebook"
        description="上方阅读可在线预览的文档（已自动过滤 MP3 等非可视文件），底部悬浮框可随时向 DeepSeek 提问。"
        action={
          <div className="notebook-course-picker" style={{ flexWrap: "wrap", gap: 8 }}>
            <label htmlFor="notebook-category-select">1. 大类：</label>
            <select
              id="notebook-category-select"
              value={activeCategoryId}
              onChange={(e) => {
                const catId = e.target.value;
                const subs = courses.filter((c) => c.parentId === catId);
                const firstNonEmpty = subs.find((s) => s.resourceCount > 0) || subs[0];
                handleCourseChange(firstNonEmpty?.id || catId);
              }}
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <label htmlFor="notebook-course-select">2. 科目：</label>
            <select
              id="notebook-course-select"
              value={courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
            >
              {activeCategoryId && (
                <option value={activeCategoryId}>
                  全部（{categories.find((c) => c.id === activeCategoryId)?.name || "大类"}）
                </option>
              )}
              {subcoursesForCategory.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}（{c.resourceCount} 份）
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Full-width top reader (visual formats only) */}
      <section className="notebook-preview-panel" aria-label="在线文档预览">
        <div className="notebook-panel-head notebook-preview-head">
          <div className="notebook-preview-switcher">
            <BookOpen size={16} />
            <select
              aria-label="切换上方阅读资料"
              value={activeIsPreviewable ? activeResourceId : ""}
              onChange={(e) => setActiveResourceId(e.target.value)}
              disabled={!previewableSources.length}
            >
              {previewableSources.length ? (
                previewableSources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.format.toUpperCase()})
                  </option>
                ))
              ) : (
                <option value="">该科目暂无可在线阅读的可视资料</option>
              )}
            </select>
          </div>
          {activeIsPreviewable && (
            <div className="notebook-preview-links">
              <a
                className="text-button"
                href={`/api/files/${activeResourceId}?download=1`}
              >
                <Download size={14} />
                下载
              </a>
              <Link
                className="text-button"
                href={`/resources/${activeResourceId}/read`}
              >
                <ExternalLink size={14} />
                全屏阅读
              </Link>
            </div>
          )}
        </div>
        <div className="notebook-preview-body">
          {sourcesApi.loading && sourcesApi.data?.course?.id !== courseId ? (
            <Loading />
          ) : !activeIsPreviewable ? (
            <Empty title="该科目暂无可在线预览的文档">
              <span>
                上方阅读区仅展示 PDF / DOCX / EPUB / TXT / 图片等可视文件；
                {readySourcesCount > 0
                  ? "可直接在下方悬浮问 AI 栏勾选本科目文本资料提问。"
                  : "可前往资料库下载原文件。"}
              </span>
            </Empty>
          ) : activeResourceApi.loading && !activeResourceApi.data ? (
            <Loading />
          ) : activeResourceApi.data ? (
            <DocumentPreview
              resource={activeResourceApi.data}
              initial={activeProgressApi.data?.progress ?? null}
              onProgress={handleProgress}
              font={16}
              jumpTrigger={jumpTrigger}
            />
          ) : (
            <ErrorBox message={activeResourceApi.error} />
          )}
        </div>
      </section>

      {/* Bottom viewport-fixed AI ask dock (hides on scroll up, reveals on scroll down) */}
      <div
        ref={dockRef}
        className={`notebook-floating-dock ${dockHidden ? "hidden" : ""}`}
        aria-label="Notebook 底部随屏伴读问 AI 悬浮栏"
      >
        {chatOpen && (
          <div className="notebook-chat-drawer">
            <div className="notebook-panel-head">
              <div>
                <strong>
                  <Sparkles size={15} /> Notebook 伴读助教
                </strong>
                <small className="muted">
                  {aiStatus.data && !aiStatus.data.configured
                    ? "当前未配置模型密钥"
                    : effectiveRemaining !== null
                      ? `DeepSeek V4.1f 1017 · 今日余 ${effectiveRemaining}/50 次`
                      : "DeepSeek V4.1f 1017 满血模型 · 每日全局 50 次"}
                </small>
              </div>
              <div className="notebook-popover-actions">
                <button
                  type="button"
                  className={
                    drawerTab === "chat"
                      ? "button small"
                      : "button secondary small"
                  }
                  onClick={() => setDrawerTab("chat")}
                >
                  对话
                </button>
                <button
                  type="button"
                  className={
                    drawerTab === "notes"
                      ? "button small"
                      : "button secondary small"
                  }
                  onClick={() => setDrawerTab("notes")}
                >
                  已存笔记 ({notesApi.data?.items.length ?? 0})
                </button>
                {drawerTab === "chat" && turns.length > 0 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setTurns([]);
                      setSavedTurnIdxs([]);
                      setError("");
                      if (courseId) {
                        try {
                          localStorage.removeItem(
                            `bookroom-notebook:${courseId}`,
                          );
                        } catch {
                          // ignore
                        }
                      }
                    }}
                  >
                    <RotateCcw size={14} />
                    清空
                  </button>
                )}
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => setChatOpen(false)}
                >
                  收起
                </button>
              </div>
            </div>

            <div className="notebook-chat-log" ref={scrollRef}>
              {drawerTab === "notes" ? (
                notesApi.data?.items.length ? (
                  <div className="notebook-notes-list">
                    {notesApi.data.items.map((n) => (
                      <article key={n.id} className="notebook-saved-note">
                        <div className="notebook-saved-note-head">
                          <div>
                            <span className="badge">
                              {NOTE_KIND_LABELS[n.kind] || "课程笔记"}
                            </span>
                            <strong>{n.title}</strong>
                          </div>
                          <button
                            type="button"
                            className="text-button danger-text"
                            disabled={deletingNoteId === n.id}
                            onClick={() => void removeSavedNote(n.id)}
                          >
                            <Trash2 size={13} />
                            删除
                          </button>
                        </div>
                        <details className="notebook-saved-note-body">
                          <summary>展开查看完整笔记</summary>
                          <div className="assistant-text" style={{ marginTop: 8 }}>
                            <AssistantMarkdown
                              content={n.content}
                              sources={[]}
                              onLocate={handleLocateCitation}
                            />
                          </div>
                        </details>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="notebook-chat-intro">
                    <p className="muted">
                      该科目还没有保存任何云端笔记。在对话回答下方点击「保存到课程笔记」即可长期沉淀，换设备也能查看。
                    </p>
                  </div>
                )
              ) : (
                <>
                  {!turns.length && (
                    <div className="notebook-chat-intro">
                      <p>
                        当前已挂载 <strong>{selectedIds.length}</strong>{" "}
                        份本科目资料，点击下方功能先装入输入框补充要求，或直接提问：
                      </p>
                      <div className="notebook-preset-grid">
                        {NOTEBOOK_PRESET_BUTTONS.map(({ id: pid, label, desc, Icon }) => (
                          <button
                            key={pid}
                            type="button"
                            className={`notebook-preset-card ${activePreset === pid ? "selected" : ""}`}
                            disabled={busy || !selectedIds.length}
                            onClick={() => selectPreset(pid)}
                          >
                            <span className="notebook-preset-icon">
                              <Icon size={16} strokeWidth={1.8} />
                            </span>
                            <span className="notebook-preset-text">
                              <strong>{label}</strong>
                              <small>{desc}</small>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {turns.map((turn, idx) => {
                    if (turn.role === "user") {
                      return (
                        <div key={idx} className="assistant-turn user">
                          <span className="assistant-role">我的提问</span>
                          <div className="assistant-text">{turn.content}</div>
                        </div>
                      );
                    }
                    const parsed = splitFollowups(turn.content);
                    const isSaved = savedTurnIdxs.includes(idx);
                    return (
                      <div key={idx} className="assistant-turn assistant">
                        <div className="assistant-turn-head">
                          <span className="assistant-role">Notebook 解答</span>
                          <button
                            type="button"
                            className="text-button"
                            disabled={savingTurnIdx === idx || isSaved}
                            onClick={() => void saveTurnAsNote(idx, turn.content)}
                          >
                            {isSaved ? (
                              <>
                                <BookmarkCheck size={13} /> 已存笔记
                              </>
                            ) : (
                              <>
                                <BookmarkPlus size={13} />{" "}
                                {savingTurnIdx === idx ? "保存中…" : "保存到课程笔记"}
                              </>
                            )}
                          </button>
                        </div>
                        <div className="assistant-text">
                          <AssistantMarkdown
                            content={parsed.body}
                            sources={turn.sources}
                            onLocate={handleLocateCitation}
                          />
                        </div>
                        {parsed.followups.length > 0 && (
                          <div className="assistant-followups">
                            {parsed.followups.map((item) => (
                              <button
                                key={item}
                                type="button"
                                className="assistant-followup-btn"
                                disabled={busy}
                                onClick={() => void askQuestion(item)}
                              >
                                {item}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {busy && (
                    <div className="assistant-turn assistant pending">
                      <span className="assistant-role">
                        <LoaderCircle size={14} className="spin" /> 正在综合检索并整理回答…
                        {elapsedSec > 0 ? `（${elapsedSec}s）` : ""}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {pickerOpen && (
          <div
            className="notebook-source-popover"
            role="dialog"
            aria-label="选择本科目参考来源"
          >
            <div className="notebook-popover-head">
              <div>
                <strong>参考来源（仅当前科目）</strong>
                <small className="muted">
                  已选 {selectedIds.length}/10 份 · 共 {readySourcesCount} 份含文本可问答
                </small>
              </div>
              <div className="notebook-popover-actions">
                {readySourcesCount > 0 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      const ready = usableSources
                        .filter((s) => s.hasText)
                        .slice(0, 10);
                      if (selectedIds.length === ready.length) setSelectedIds([]);
                      else setSelectedIds(ready.map((s) => s.id));
                    }}
                  >
                    {selectedIds.length ? "清空" : "全选"}
                  </button>
                )}
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => setPickerOpen(false)}
                >
                  完成
                </button>
              </div>
            </div>

            {usableSources.length > 0 && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  marginBottom: 8,
                  alignItems: "center",
                }}
              >
                <button
                  type="button"
                  className={
                    sourceTypeFilter === "ALL"
                      ? "button small"
                      : "button secondary small"
                  }
                  onClick={() => {
                    setSourceTypeFilter("ALL");
                    setSourcePageLimit(12);
                  }}
                >
                  全部 ({usableSources.length})
                </button>
                {availableMaterialTypes.map(([mt, cnt]) => (
                  <button
                    key={mt}
                    type="button"
                    className={
                      sourceTypeFilter === mt
                        ? "button small"
                        : "button secondary small"
                    }
                    onClick={() => {
                      setSourceTypeFilter(mt);
                      setSourcePageLimit(12);
                    }}
                  >
                    {materialTypes[mt] || mt} ({cnt})
                  </button>
                ))}
                <label
                  style={{
                    marginLeft: "auto",
                    fontSize: 12,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={onlyTextReady}
                    onChange={(e) => {
                      setOnlyTextReady(e.target.checked);
                      setSourcePageLimit(12);
                    }}
                  />
                  仅看可问答
                </label>
              </div>
            )}

            {usableSources.length > 4 && (
              <input
                type="search"
                className="notebook-popover-search"
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value);
                  setSourcePageLimit(12);
                }}
                placeholder="按标题或格式筛选当前分类资料…"
              />
            )}

            <ul className="notebook-popover-list">
              {pagedSources.length ? (
                pagedSources.map((s) => {
                  const checked = selectedIds.includes(s.id);
                  const previewable = isPreviewable(s.format);
                  const viewing = previewable && activeResourceId === s.id;
                  return (
                    <li
                      key={s.id}
                      className={`notebook-popover-row ${viewing ? "viewing" : ""} ${!s.hasText ? "no-text" : ""}`}
                    >
                      <input
                        id={`nb-src-${s.id}`}
                        type="checkbox"
                        className="notebook-row-check"
                        checked={checked}
                        disabled={!s.hasText}
                        onChange={() => toggleSource(s)}
                      />
                      <FileTypeBadge format={s.format} compact />
                      <label
                        htmlFor={`nb-src-${s.id}`}
                        className="notebook-popover-meta"
                      >
                        <strong title={s.title}>{s.title}</strong>
                        <small className="muted">
                          {sizeText(s.totalSize)} ·{" "}
                          {s.hasText ? `${s.chunkCount} 段正文` : s.textHint}
                        </small>
                      </label>
                      {previewable ? (
                        <button
                          type="button"
                          className={`notebook-row-preview-btn ${viewing ? "viewing" : ""}`}
                          onClick={() => {
                            setActiveResourceId(s.id);
                            setPickerOpen(false);
                          }}
                        >
                          {viewing ? "当前" : "预览"}
                        </button>
                      ) : (
                        <span
                          className="notebook-row-preview-empty"
                          aria-hidden="true"
                        />
                      )}
                    </li>
                  );
                })
              ) : (
                <li className="notebook-popover-empty muted">
                  {usableSources.length
                    ? "没有匹配的资料。"
                    : "该科目暂无可用资料。"}
                </li>
              )}
              {filteredUsableSources.length > pagedSources.length && (
                <li style={{ padding: "8px 10px", textAlign: "center" }}>
                  <button
                    type="button"
                    className="button secondary small"
                    onClick={() => setSourcePageLimit((n) => n + 12)}
                  >
                    展开更多（还有 {filteredUsableSources.length - pagedSources.length} 份）
                  </button>
                </li>
              )}
            </ul>
          </div>
        )}

        <div className="notebook-dock-bar">
          <div className="notebook-preset-strip" role="group" aria-label="快捷指令">
            {NOTEBOOK_PRESET_BUTTONS.map(({ id: pid, label, Icon }) => (
              <button
                key={`dock-${pid}`}
                type="button"
                className={`notebook-preset-pill ${activePreset === pid ? "selected" : ""}`}
                disabled={busy || !selectedIds.length}
                onClick={() => selectPreset(pid)}
              >
                <Icon size={13} strokeWidth={1.9} />
                <span>{label}</span>
              </button>
            ))}
            {isMultiPageActive && (
              <span className="notebook-nearby-hint">
                <BookOpen size={12} />
                <span>
                  多页资料将着重参考当前近邻页面
                  {activeLocator ? `（${activeLocator}）` : ""}
                </span>
              </span>
            )}
          </div>
          <div className="notebook-composer-sources">
            <button
              type="button"
              className={`notebook-source-trigger ${pickerOpen ? "open" : ""}`}
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((v) => !v)}
            >
              <FolderOpen size={14} />
              <span>
                来源 {selectedIds.length}/{readySourcesCount || usableSources.length}
              </span>
              {pickerOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
            <div className="notebook-selected-chips">
              {selectedSources.slice(0, 2).map((s) => (
                <span key={s.id} className="notebook-source-chip" title={s.title}>
                  {isPreviewable(s.format) ? (
                    <button
                      type="button"
                      className="notebook-chip-preview"
                      onClick={() => setActiveResourceId(s.id)}
                    >
                      {s.title}
                    </button>
                  ) : (
                    <span className="notebook-chip-preview">{s.title}</span>
                  )}
                  <button
                    type="button"
                    className="notebook-chip-remove"
                    aria-label={`移除 ${s.title}`}
                    onClick={() => toggleSource(s)}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {selectedSources.length > 2 && (
                <button
                  type="button"
                  className="notebook-chip-more"
                  onClick={() => setPickerOpen(true)}
                >
                  +{selectedSources.length - 2} 份
                </button>
              )}
            </div>
            <button
              type="button"
              className={`notebook-chat-toggle ${chatOpen ? "open" : ""}`}
              onClick={() => setChatOpen((v) => !v)}
            >
              <MessageSquareText size={14} />
              <span>
                {chatOpen
                  ? "收起对话"
                  : turns.length
                    ? `查看回答 (${Math.ceil(turns.length / 2)})`
                    : "展开对话"}
              </span>
              {effectiveRemaining !== null && (
                <small>余 {effectiveRemaining}/50</small>
              )}
            </button>
          </div>

          <ErrorBox message={error} />

          <form
            className="notebook-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void askQuestion();
            }}
          >
            <div className="notebook-input-box">
              {activePreset && (() => {
                const meta = NOTEBOOK_PRESET_BUTTONS.find(
                  (p) => p.id === activePreset,
                );
                if (!meta) return null;
                const PresetIcon = meta.Icon;
                return (
                  <span className="notebook-input-capsule">
                    <PresetIcon size={13} strokeWidth={2} />
                    <span>{meta.label}</span>
                    <button
                      type="button"
                      className="notebook-capsule-close"
                      aria-label={`移除 ${meta.label}`}
                      onClick={() => setActivePreset(null)}
                    >
                      <X size={12} />
                    </button>
                  </span>
                );
              })()}
              <textarea
                ref={inputRef}
                rows={1}
                value={question}
                maxLength={800}
                disabled={busy}
                placeholder={
                  !selectedIds.length
                    ? "请先点左侧「来源」勾选至少 1 份含文本资料…"
                    : activePreset
                      ? `${isMultiPageActive ? "着重参考近邻页面 · " : ""}补充章节/页码范围（如第120-150页）或具体要求（也可直接发送）…`
                      : `${isMultiPageActive ? "着重参考近邻页面 · " : ""}围绕已选资料提问，或指定页码如「第120-150页」（Ctrl+Enter 发送）…`
                }
                onFocus={() => {
                  setInputFocused(true);
                  setDockHidden(false);
                }}
                onBlur={() => setInputFocused(false)}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void askQuestion();
                  }
                }}
              />
            </div>
            <button
              type="submit"
              className="button"
              disabled={
                busy ||
                (!question.trim() && !activePreset) ||
                !selectedIds.length
              }
            >
              {busy ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />}
              发送
            </button>
          </form>
        </div>
      </div>

      {dockHidden && (
        <button
          type="button"
          className="notebook-dock-reopen"
          onClick={() => setDockHidden(false)}
        >
          <Sparkles size={15} />
          <span>问 AI{turns.length ? ` (${Math.ceil(turns.length / 2)})` : ""}</span>
        </button>
      )}
    </div>
  );
}
