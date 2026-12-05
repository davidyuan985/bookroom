"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { mutate, useApi } from "@/lib/api";
import {
  type Course,
  type NotebookSource,
  type Progress,
  type Resource,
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

export function NotebookPage() {
  const params = useSearchParams();
  const initialCourseId = params.get("courseId") || "";
  const initialResourceId = params.get("resourceId") || "";

  const coursesApi = useApi<{ items: Course[] }>("/courses?limit=100");
  const aiStatus = useApi<{ configured: boolean; model: string }>("/ai/status");

  const [courseId, setCourseId] = useState(initialCourseId);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeResourceId, setActiveResourceId] = useState(initialResourceId);
  const [activeLocator, setActiveLocator] = useState("");
  const [jumpTrigger, setJumpTrigger] = useState<{
    page: number;
    seq: number;
  } | null>(null);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sourceFilter, setSourceFilter] = useState("");

  const attemptRef = useRef<{ question: string; key: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const hydratedCourseRef = useRef<string>("");

  const courses = coursesApi.data?.items ?? [];

  useEffect(() => {
    if (courseId || !courses.length) return;
    const followedWithRes = courses.find((c) => c.followed && c.resourceCount > 0);
    const anyWithRes = courses.find((c) => c.resourceCount > 0);
    setCourseId((followedWithRes ?? anyWithRes ?? courses[0]).id);
  }, [courseId, courses]);

  const sourcesApi = useApi<{ items: NotebookSource[] }>(
    courseId ? `/notebook/sources?courseId=${courseId}` : null,
  );
  const sources = sourcesApi.data?.items ?? [];

  useEffect(() => {
    if (!courseId || !sourcesApi.data) return;
    if (hydratedCourseRef.current === courseId) return;
    hydratedCourseRef.current = courseId;

    const items = sourcesApi.data.items;
    const textItems = items.filter((s) => s.hasText);
    const preTarget = items.find((s) => s.id === initialResourceId);
    if (preTarget) {
      setActiveResourceId(preTarget.id);
      setSelectedIds(
        preTarget.hasText
          ? [preTarget.id]
          : textItems.slice(0, 2).map((s) => s.id),
      );
    } else {
      setSelectedIds(textItems.slice(0, 3).map((s) => s.id));
      setActiveResourceId(items[0]?.id ?? "");
    }
  }, [courseId, sourcesApi.data, initialResourceId]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        composerRef.current &&
        !composerRef.current.contains(e.target as Node)
      ) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [pickerOpen]);

  const activeResourceApi = useApi<Resource>(
    activeResourceId ? `/resources/${activeResourceId}` : null,
  );
  const activeProgressApi = useApi<{ progress: Progress | null }>(
    activeResourceId ? `/resources/${activeResourceId}/progress` : null,
  );

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [turns.length, busy]);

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
    setSourceFilter("");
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
    if (targetId && targetId !== activeResourceId) {
      setActiveResourceId(targetId);
    }
    const pageNum = Number(/\d+/.exec(locator)?.[0]);
    if (pageNum >= 1) {
      setJumpTrigger({ page: pageNum, seq: Date.now() });
    }
    window.dispatchEvent(
      new CustomEvent("bookroom:locate", { detail: { locator } }),
    );
  }

  async function askQuestion(override?: string) {
    const q = (override ?? question).trim();
    if (!q || busy || !courseId || !selectedIds.length) return;
    const reuse =
      attemptRef.current?.question === q
        ? attemptRef.current.key
        : crypto.randomUUID();
    attemptRef.current = { question: q, key: reuse };
    if (!override) setQuestion("");
    setPickerOpen(false);
    setBusy(true);
    setError("");
    try {
      const res = await mutate<Answer>("/notebook/ask", {
        courseId,
        resourceIds: selectedIds,
        question: q,
        history: turns.slice(-4).map((t) => ({ role: t.role, content: t.content })),
        ...(activeResourceId ? { activeResourceId } : {}),
        ...(activeLocator ? { activeLocator } : {}),
        requestKey: reuse,
      });
      attemptRef.current = null;
      setRemaining(res.remaining);
      setTurns((prev) => [
        ...prev,
        { role: "user", content: q },
        { role: "assistant", content: res.answer, sources: res.sources },
      ]);
    } catch (e) {
      setError((e as Error).message);
      if (!override) setQuestion(q);
    } finally {
      setBusy(false);
    }
  }

  const courseOptions = useMemo(() => {
    const parents = courses.filter((c) => !c.parentId);
    const ordered: { id: string; label: string; count: number }[] = [];
    for (const p of parents) {
      ordered.push({ id: p.id, label: p.name, count: p.resourceCount });
      for (const ch of courses.filter((c) => c.parentId === p.id)) {
        ordered.push({
          id: ch.id,
          label: `└ ${ch.name}`,
          count: ch.resourceCount,
        });
      }
    }
    for (const orphan of courses.filter(
      (c) => c.parentId && !parents.some((p) => p.id === c.parentId),
    )) {
      ordered.push({
        id: orphan.id,
        label: orphan.name,
        count: orphan.resourceCount,
      });
    }
    return ordered;
  }, [courses]);

  const filteredSources = useMemo(() => {
    const q = sourceFilter.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.format.toLowerCase().includes(q),
    );
  }, [sources, sourceFilter]);

  const selectedSources = useMemo(
    () =>
      selectedIds
        .map((id) => sources.find((s) => s.id === id))
        .filter((s): s is NotebookSource => Boolean(s)),
    [selectedIds, sources],
  );

  const readySourcesCount = sources.filter((s) => s.hasText).length;

  return (
    <div className="notebook-page">
      <PageTitle
        eyebrow="SUBJECT NOTEBOOK WORKSPACE"
        title="同科伴读 Notebook"
        description="左侧沉浸阅读文档原文，右侧在输入框旁按需折叠选取同科资料并随时提问。"
        action={
          <div className="notebook-course-picker">
            <label htmlFor="notebook-course-select">当前科目：</label>
            <select
              id="notebook-course-select"
              value={courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
            >
              {courseOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}（{c.count} 份）
                </option>
              ))}
            </select>
          </div>
        }
      />

      <div className="notebook-workspace">
        {/* Left: Focused Document Preview */}
        <section className="notebook-preview-panel" aria-label="在线文档同屏预览">
          <div className="notebook-panel-head notebook-preview-head">
            <div className="notebook-preview-switcher">
              <BookOpen size={16} />
              <select
                aria-label="切换左侧预览资料"
                value={activeResourceId}
                onChange={(e) => setActiveResourceId(e.target.value)}
                disabled={!sources.length}
              >
                {sources.length ? (
                  sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.format.toUpperCase()})
                    </option>
                  ))
                ) : (
                  <option value="">该科目暂无已发布资料</option>
                )}
              </select>
            </div>
            {activeResourceId && (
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
            {sourcesApi.loading && !sourcesApi.data ? (
              <Loading />
            ) : !activeResourceId ? (
              <Empty title="该科目暂无可预览资料">
                <Link href="/uploads">去上传本科目资料</Link>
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

        {/* Right: AI Chat + Collapsible Source Picker near Composer */}
        <section className="notebook-chat-panel" aria-label="Notebook 联合问答对话">
          <div className="notebook-panel-head">
            <div>
              <strong>
                <Sparkles size={15} /> Notebook 伴读助教
              </strong>
              <small className="muted">
                {aiStatus.data && !aiStatus.data.configured
                  ? "当前未配置模型密钥"
                  : remaining !== null
                    ? `DeepSeek V4.1f 1017 · 今日余 ${remaining}/50 次`
                    : "DeepSeek V4.1f 1017 满血模型 · 每日全局 50 次"}
              </small>
            </div>
            {turns.length > 0 && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setTurns([]);
                  setError("");
                }}
              >
                <RotateCcw size={14} />
                清空
              </button>
            )}
          </div>

          <div className="notebook-chat-log" ref={scrollRef}>
            {!turns.length && (
              <div className="notebook-chat-intro">
                <p>
                  当前已挂载 <strong>{selectedIds.length}</strong>{" "}
                  份本科目资料（点击下方「来源」按钮可随时折叠增删）。试试这样问：
                </p>
                <div className="notebook-starter-chips">
                  {[
                    "梳理这几份资料的核心知识点框架",
                    "总结当前章节的高频考点与易错点",
                    "结合题库与讲义解释关键公式推导",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="assistant-followup-btn"
                      disabled={busy || !selectedIds.length}
                      onClick={() => void askQuestion(prompt)}
                    >
                      {prompt}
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
              return (
                <div key={idx} className="assistant-turn assistant">
                  <span className="assistant-role">Notebook 解答</span>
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
          </div>

          <ErrorBox message={error} />

          {/* Composer with collapsible source popover anchored above input */}
          <div className="notebook-composer-wrap" ref={composerRef}>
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
                          const ready = sources.filter((s) => s.hasText).slice(0, 10);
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

                {sources.length > 4 && (
                  <input
                    type="search"
                    className="notebook-popover-search"
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    placeholder="按标题或格式筛选本科目资料…"
                  />
                )}

                <ul className="notebook-popover-list">
                  {filteredSources.length ? (
                    filteredSources.map((s) => {
                      const checked = selectedIds.includes(s.id);
                      const viewing = activeResourceId === s.id;
                      return (
                        <li
                          key={s.id}
                          className={`notebook-popover-row ${viewing ? "viewing" : ""} ${!s.hasText ? "no-text" : ""}`}
                        >
                          <label className="notebook-popover-label">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!s.hasText}
                              onChange={() => toggleSource(s)}
                            />
                            <FileTypeBadge format={s.format} compact />
                            <span className="notebook-popover-meta">
                              <strong>{s.title}</strong>
                              <small className="muted">
                                {sizeText(s.totalSize)} · {s.textHint}
                              </small>
                            </span>
                          </label>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => {
                              setActiveResourceId(s.id);
                              setPickerOpen(false);
                            }}
                          >
                            {viewing ? "预览中" : "预览"}
                          </button>
                        </li>
                      );
                    })
                  ) : (
                    <li className="notebook-popover-empty muted">
                      {sources.length ? "没有匹配的资料。" : "该科目暂无已发布资料。"}
                    </li>
                  )}
                </ul>
              </div>
            )}

            <div className="notebook-composer-sources">
              <button
                type="button"
                className={`notebook-source-trigger ${pickerOpen ? "open" : ""}`}
                aria-expanded={pickerOpen}
                onClick={() => setPickerOpen((v) => !v)}
              >
                <FolderOpen size={14} />
                <span>
                  来源 {selectedIds.length}/{readySourcesCount || sources.length}
                </span>
                {pickerOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              </button>
              <div className="notebook-selected-chips">
                {selectedSources.slice(0, 2).map((s) => (
                  <span key={s.id} className="notebook-source-chip" title={s.title}>
                    <button
                      type="button"
                      className="notebook-chip-preview"
                      onClick={() => setActiveResourceId(s.id)}
                    >
                      {s.title}
                    </button>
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
            </div>

            <form
              className="notebook-chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                void askQuestion();
              }}
            >
              <textarea
                rows={2}
                value={question}
                maxLength={800}
                disabled={busy}
                placeholder={
                  selectedIds.length
                    ? "围绕已选同科资料提问（Ctrl+Enter 发送）…"
                    : "请先点上方「来源」勾选至少 1 份含文本资料…"
                }
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void askQuestion();
                  }
                }}
              />
              <button
                type="submit"
                className="button"
                disabled={busy || !question.trim() || !selectedIds.length}
              >
                <Send size={15} />
                发送
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
