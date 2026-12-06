"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Upload,
  FileText,
  ImagePlus,
  ChevronUp,
  ChevronDown,
  Trash2,
  Sparkles,
  Check,
  Download,
  Plus,
} from "lucide-react";
import { api, mutate, refresh, useApi } from "@/lib/api";
import {
  Course,
  Resource,
  ScopedVisibility,
  courseIconOptions,
  materialTypes,
  answerLabels,
  kinds,
  sizeText,
} from "@/lib/models";
import { PageTitle, Field, ErrorBox, Loading, Empty } from "./ui";
import { DOCXReader } from "./document-readers";
import { VisibilityPicker } from "./visibility-picker";
const imageExt = /\.(jpe?g|png|webp)$/i;
const ignorePreviewProgress = () => {};
const jobLabels: Record<string, string> = {
  PENDING: "等待智能整理",
  DONE: "建议已就绪",
  QUEUED: "等待智能整理",
  PROCESSING: "正在智能整理",
  RUNNING: "正在智能整理",
  READY: "建议已就绪",
  SUCCEEDED: "建议已就绪",
  COMPLETED: "建议已就绪",
  FAILED: "整理失败",
};
export function UploadPage() {
  const [page, setPage] = useState(1);
  const router = useRouter(),
    params = useSearchParams(),
    mine = useApi<{
      items: Resource[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/uploads?page=${page}&limit=20`),
    courses = useApi<{ items: Course[] }>("/courses?limit=50"),
    status = useApi<{
      configured: boolean;
      cloudProcessing: boolean;
      lightArrange?: boolean;
    }>("/ai/status");
  const batch = useRef<{ signature: string; key: string } | null>(null);
  const [files, setFiles] = useState<File[]>([]),
    [group, setGroup] = useState(true),
    [courseId, setCourseId] = useState(params.get("courseId") || ""),
    [useAi, setUseAi] = useState(true),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(""),
    [error, setError] = useState(""),
    [done, setDone] = useState(""),
    [courseModal, setCourseModal] = useState(false),
    [newCourseName, setNewCourseName] = useState(""),
    [newCourseParentId, setNewCourseParentId] = useState(""),
    [newCourseIconKey, setNewCourseIconKey] = useState("book"),
    [newCourseDesc, setNewCourseDesc] = useState(""),
    [courseCreating, setCourseCreating] = useState(false),
    [courseModalErr, setCourseModalErr] = useState("");
  async function createQuickCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!newCourseName.trim() || courseCreating) return;
    setCourseCreating(true);
    setCourseModalErr("");
    try {
      const created = await mutate<Course>("/courses", {
        name: newCourseName.trim(),
        iconKey: newCourseIconKey,
        ...(newCourseParentId ? { parentId: newCourseParentId } : {}),
        ...(newCourseDesc.trim() ? { description: newCourseDesc.trim() } : {}),
      });
      await courses.reload();
      refresh();
      setCourseId(created.id);
      setNewCourseName("");
      setNewCourseDesc("");
      setNewCourseParentId("");
      setCourseModal(false);
    } catch (err) {
      setCourseModalErr((err as Error).message);
    } finally {
      setCourseCreating(false);
    }
  }
  function addFiles(list: FileList | null) {
    if (!list) return;
    setError("");
    const next = [...files, ...Array.from(list)];
    if (next.length > 20) {
      setError("一次最多选择 20 个文件。");
      return;
    }
    for (const f of next) {
      if (!/\.(pdf|epub|txt|docx|pptx|xlsx|mp3|jpe?g|png|webp)$/i.test(f.name)) {
        setError(`暂不支持 ${f.name} 的格式。`);
        return;
      }
      const max = imageExt.test(f.name)
        ? 20
        : f.name.toLowerCase().endsWith(".txt")
          ? 10
          : 200;
      if (f.size > max * 1024 * 1024 || f.size === 0) {
        setError(`${f.name} 必须非空且不超过 ${max}MiB。`);
        return;
      }
    }
    if (
      group &&
      next
        .filter((f) => imageExt.test(f.name))
        .reduce((n, f) => n + f.size, 0) >
        100 * 1024 * 1024
    ) {
      setError("一组图片总大小最多 100MiB。");
      return;
    }
    setFiles(next);
  }
  function reorder(index: number, delta: number) {
    setFiles((old) => {
      const list = [...old];
      [list[index], list[index + delta]] = [list[index + delta], list[index]];
      return list;
    });
  }
  async function upload() {
    if (!files.length || busy) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const metadata = [];
      for (let i = 0; i < files.length; i++) {
        setProgress(`正在检查文件 ${i + 1}/${files.length}`);
        const f = files[i];
        const hash = await crypto.subtle.digest(
          "SHA-256",
          await f.arrayBuffer(),
        );
        metadata.push({
          fileName: f.name,
          size: f.size,
          sha256: Array.from(new Uint8Array(hash))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join(""),
        });
      }
      const signature = JSON.stringify({
        metadata,
        group,
        courseId,
        requestId: params.get("requestId"),
      });
      if (batch.current?.signature !== signature)
        batch.current = { signature, key: crypto.randomUUID() };
      const result = await mutate<{ items: Resource[] }>("/uploads", {
        files: metadata,
        groupImages: group,
        uploadKey: batch.current.key,
        ...(courseId ? { courseId } : {}),
        ...(params.get("requestId")
          ? { requestId: params.get("requestId") }
          : {}),
      });
      const remaining = [...files];
      let completed = 0;
      for (const resource of result.items) {
        for (const asset of resource.assets || []) {
          const index = remaining.findIndex(
            (f) => f.name === asset.fileName && f.size === asset.fileSize,
          );
          if (index < 0)
            throw new Error("文件对应关系异常，请在我的上传中检查草稿。");
          const file = remaining.splice(index, 1)[0];
          setProgress(`正在上传 ${++completed}/${files.length}：${file.name}`);
          const response = await fetch(
            `/api/uploads/${resource.id}/assets/${asset.id}`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/octet-stream" },
              body: file,
            },
          );
          if (!response.ok)
            throw new Error(
              (await response.json()).error || "上传失败，草稿已保留",
            );
        }
        if (
          useAi &&
          status.data?.configured &&
          (status.data.cloudProcessing || status.data.lightArrange)
        ) {
          setProgress("已上传，正在提交智能整理…");
          await mutate(`/uploads/${resource.id}/arrange`, {});
        }
      }
      batch.current = null;
      setFiles([]);
      setPage(1);
      setDone(`已上传 ${result.items.length} 份资料。请逐份核对信息后发布。`);
      refresh();
      if (result.items.length === 1)
        router.push(`/uploads/${result.items[0].id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setProgress("");
      refresh();
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="SHARE SOMETHING USEFUL"
        title="把好资料，留给需要的同学。"
        description="批量上传文档，或把一组实验图片整理成一份资料。"
      />
      <div className="upload-layout">
        <section className="panel">
          <label
            className={`upload-drop ${busy ? "disabled" : ""}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy) addFiles(e.dataTransfer.files);
            }}
          >
            <Upload size={30} />
            <strong>选择文件，或拖到这里</strong>
            <span>PDF、EPUB、DOCX、TXT、PPTX、XLSX、MP3、JPG、PNG、WebP</span>
            <small>文档/音频最多 200MiB，TXT 10MiB，图片每张 20MiB</small>
            <input
              type="file"
              multiple
              accept=".pdf,.epub,.docx,.txt,.pptx,.xlsx,.mp3,.jpg,.jpeg,.png,.webp"
              aria-label="选择上传文件"
              disabled={busy}
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          {files.length > 0 && (
            <div className="upload-files">
              {files.map((f, i) => (
                <div key={`${f.name}-${i}`}>
                  <FileText size={17} />
                  <span>
                    {f.name}
                    <small>{sizeText(f.size)}</small>
                  </span>
                  <button
                    className="icon-button"
                    aria-label={`上移 ${f.name}`}
                    disabled={busy || i === 0}
                    onClick={() => reorder(i, -1)}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`下移 ${f.name}`}
                    disabled={busy || i === files.length - 1}
                    onClick={() => reorder(i, 1)}
                  >
                    <ChevronDown size={16} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`移除 ${f.name}`}
                    disabled={busy}
                    onClick={() =>
                      setFiles((old) => old.filter((_, j) => j !== i))
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={group}
              disabled={busy}
              onChange={(e) => setGroup(e.target.checked)}
            />
            把图片合成一份多图资料
          </label>
          <Field label="关联科目（选填）">
            <div className="inline-select-action">
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                disabled={busy}
              >
                <option value="">整理时再选择</option>
                {(courses.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parent ? `${c.parent.name} / ${c.name}` : c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button secondary small"
                disabled={busy}
                onClick={() => setCourseModal(true)}
              >
                <Plus size={14} />
                新建科目
              </button>
            </div>
          </Field>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={
                useAi &&
                !!status.data?.configured &&
                !!(status.data.cloudProcessing || status.data.lightArrange)
              }
              disabled={
                busy ||
                !status.data?.configured ||
                !(status.data.cloudProcessing || status.data.lightArrange)
              }
              onChange={(e) => setUseAi(e.target.checked)}
            />
            使用智能整理，建议标题、科目和上架区域
          </label>
          <p className="muted">
            {!(status.data?.cloudProcessing || status.data?.lightArrange)
              ? "本地维护模式：请由本地 agent 整理并导入正文；这里可核对和发布资料。"
              : status.data?.configured
                ? status.data.cloudProcessing
                  ? "启用后将向 DeepSeek 发送资料摘录或图片分析副本，发布前由你确认。"
                  : "启用后将提取轻量纯文本摘要发送给 DeepSeek 自动建议分类与标签，发布前由你确认。"
                : "智能整理暂未启用。你可以上传后手动整理并发布。"}
          </p>
          <ErrorBox message={error} />
          {busy && (
            <p className="upload-progress" role="status">
              {progress}
            </p>
          )}
          {done && (
            <p className="success" role="status">
              {done}
            </p>
          )}
          <button
            className="button"
            disabled={busy || !files.length}
            onClick={() => upload()}
          >
            <Upload size={16} />
            {busy ? "正在处理…" : "上传并整理"}
          </button>
        </section>
        <aside className="side-card">
          <ImagePlus size={25} />
          <h3>让下一位同学少找一会儿</h3>
          <p>一份有清楚标题和适用范围的资料，会更容易被同学找到。</p>
          <p>
            上传前可以调整图片顺序。文件先保存为私人草稿，确认后才会出现在书架。
          </p>
          <button
            type="button"
            className="text-button"
            onClick={() => setCourseModal(true)}
          >
            还没有对应科目？立即快捷新建
          </button>
        </aside>
      </div>
      {courseModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="快捷新建科目"
        >
          <form className="panel course-quick-modal" onSubmit={createQuickCourse}>
            <div className="section-title">
              <h2>快捷新建科目</h2>
              <button
                type="button"
                className="text-button"
                onClick={() => setCourseModal(false)}
              >
                取消
              </button>
            </div>
            <p className="muted">
              创建后会自动为你选中，不会清空当前待上传文件队列。
            </p>
            <Field label="科目名称">
              <input
                required
                minLength={2}
                maxLength={120}
                value={newCourseName}
                onChange={(e) => setNewCourseName(e.target.value)}
                placeholder="例如：概率论与数理统计 / 大学物理 B"
              />
            </Field>
            <div className="form-columns">
              <Field label="所属学科大类">
                <select
                  value={newCourseParentId}
                  required
                  onChange={(e) => setNewCourseParentId(e.target.value)}
                >
                  <option value="" disabled>
                    请选择所属学科大类
                  </option>
                  {(courses.data?.items ?? [])
                    .filter((c) => !c.parentId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="学科图标">
                <select
                  value={newCourseIconKey}
                  onChange={(e) => setNewCourseIconKey(e.target.value)}
                >
                  {courseIconOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="科目简介（选填）">
              <input
                maxLength={400}
                value={newCourseDesc}
                onChange={(e) => setNewCourseDesc(e.target.value)}
                placeholder="可写学院、教学大纲要点或适用年级"
              />
            </Field>
            <ErrorBox message={courseModalErr} />
            <div className="form-footer">
              <button
                type="button"
                className="button secondary"
                onClick={() => setCourseModal(false)}
              >
                关闭
              </button>
              <button
                type="submit"
                className="button"
                disabled={courseCreating || !newCourseName.trim()}
              >
                {courseCreating ? "正在创建…" : "创建并选中"}
              </button>
            </div>
          </form>
        </div>
      )}
      <section>
        <div className="section-title">
          <h2>我的上传</h2>
          <span className="muted">草稿仅你和管理员可见</span>
        </div>
        <ErrorBox message={mine.error} />
        {mine.loading && !mine.data ? (
          <Loading />
        ) : mine.data?.items.length ? (
          <div className="my-uploads">
            {mine.data.items.map((r) => (
              <Link href={`/uploads/${r.id}`} key={r.id}>
                <FileText size={22} />
                <span>
                  <strong>{r.title}</strong>
                  <small>
                    {r.format.toUpperCase()} · {r.assets?.length || 1} 个文件
                  </small>
                </span>
                <span className="badge">
                  {r.status === "PUBLISHED"
                    ? "已发布"
                    : r.status === "HIDDEN"
                      ? "已下架"
                      : jobLabels[r.job?.status || ""] || "待确认草稿"}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="你的第一份分享，从这里开始" />
        )}
        {mine.data && (mine.data.total > mine.data.pageSize || page > 1) && (
          <nav className="reader-pagination" aria-label="我的上传分页">
            <button
              className="button secondary small"
              disabled={mine.loading || page <= 1}
              onClick={() => setPage(page - 1)}
            >
              上一页
            </button>
            <span>
              第 {page} /{" "}
              {Math.max(1, Math.ceil(mine.data.total / mine.data.pageSize))} 页
              · 共 {mine.data.total} 份资料
            </span>
            <button
              className="button secondary small"
              disabled={
                mine.loading || page * mine.data.pageSize >= mine.data.total
              }
              onClick={() => setPage(page + 1)}
            >
              下一页
            </button>
          </nav>
        )}
      </section>
    </>
  );
}

type DraftFields = {
  title: string;
  kind: string;
  author: string;
  description: string;
  source: string;
  tags: string;
  courseId: string;
  materialType: string;
  term: string;
  teacher: string;
  examYear: string;
  examType: string;
  answerStatus: string;
  scope: string;
  usageAdvice: string;
  visibility: ScopedVisibility;
  audienceIds: string[];
};
function fields(r: Resource): DraftFields {
  return {
    title: r.title,
    kind: r.kind,
    author: r.author || "",
    description: r.description || "",
    source: r.source || "",
    tags: r.tags.join(", "),
    courseId: r.courseId || "",
    materialType: r.materialType || "OTHER",
    term: r.term || "",
    teacher: r.teacher || "",
    examYear: r.examYear ? String(r.examYear) : "",
    examType: r.examType || "",
    answerStatus: r.answerStatus || "UNKNOWN",
    scope: r.scope || "",
    usageAdvice: r.usageAdvice || "",
    visibility: r.visibility ?? "MEMBERS",
    audienceIds: r.audienceIds ?? [],
  };
}
export function UploadDetail({ id }: { id: string }) {
  const draft = useApi<Resource>(`/uploads/${id}`),
    courses = useApi<{ items: Course[] }>("/courses?limit=50"),
    ai = useApi<{
      configured: boolean;
      cloudProcessing: boolean;
      lightArrange?: boolean;
    }>("/ai/status"),
    [value, setValue] = useState<DraftFields | null>(null),
    [order, setOrder] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [preview, setPreview] = useState(false),
    [newCourse, setNewCourse] = useState("");
  const r = draft.data;
  useEffect(() => {
    if (r && !value) {
      setValue(fields(r));
      setOrder(
        (r.assets || []).sort((a, b) => a.order - b.order).map((a) => a.id),
      );
    }
  }, [r, value]);
  useEffect(() => {
    if (
      !["PENDING", "QUEUED", "PROCESSING", "RUNNING"].includes(
        r?.job?.status || "",
      )
    )
      return;
    const timer = setInterval(() => draft.reload(), 2000);
    return () => clearInterval(timer);
  }, [r?.job?.status, draft.reload]);
  function update(key: keyof DraftFields, v: string) {
    setValue((old) => (old ? { ...old, [key]: v } : old));
  }
  async function resumeAsset(
    assetId: string,
    expectedSize: number,
    file?: File,
  ) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (file.size !== expectedSize)
        throw new Error("请选择此前上传的同一个原文件，文件大小不匹配。");
      const response = await fetch(`/api/uploads/${id}/assets/${assetId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
      });
      if (!response.ok)
        throw new Error((await response.json()).error || "补传失败，请重试。");
      await draft.reload();
      setSuccess("文件补传完成，请核对资料后发布。");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(publish: boolean) {
    if (!value) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const data = {
        ...value,
        tags: value.tags
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        courseId: value.courseId || null,
        examYear: value.examYear ? Number(value.examYear) : null,
        assetOrder: order,
      };
      await mutate(`/uploads/${id}`, data, "PATCH");
      if (publish) await mutate(`/uploads/${id}/publish`, {});
      setSuccess(publish ? "资料已发布，同学们现在可以查看。" : "草稿已保存");
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function applySuggestion() {
    const s = r?.suggestion;
    if (!s || !value) return;
    const next = { ...value };
    for (const key of Object.keys(next) as (keyof DraftFields)[]) {
      if (key === "visibility" || key === "audienceIds") continue;
      const v = s[key];
      if (v !== undefined && v !== null)
        next[key] =
          key === "tags" && Array.isArray(v) ? v.join(", ") : String(v);
    }
    setValue(next);
    if (s.suggestedCourseName) setNewCourse(String(s.suggestedCourseName));
    setSuccess("已填入建议，请核对适用信息。");
  }
  if (draft.loading && !r) return <Loading />;
  if (!r || !value) return <ErrorBox message={draft.error} />;
  const editable = r.status === "DRAFT",
    assets = order
      .map((key) => r.assets?.find((a) => a.id === key))
      .filter((a) => !!a),
    pending = ["PENDING", "QUEUED", "PROCESSING", "RUNNING"].includes(
      r.job?.status || "",
    );
  return (
    <>
      <Link href="/uploads" className="back-link">
        我的上传 / 核对与发布
      </Link>
      <PageTitle
        title={
          editable
            ? "核对一下，再分享给同学。"
            : r.status === "PUBLISHED"
              ? "这份资料，已经上架。"
              : "这份资料已由管理员下架。"
        }
        description="适用信息不确定时可以留空，准确比填满更有帮助。"
        action={
          r.status === "PUBLISHED" ? (
            <Link href={`/resources/${id}`} className="button">
              查看已发布资料
            </Link>
          ) : undefined
        }
      />
      <ErrorBox message={draft.error || error} />
      {success && (
        <p className="success" role="status">
          {success}
        </p>
      )}
      <div className="draft-layout">
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            const submitter = (e.nativeEvent as SubmitEvent)
              .submitter as HTMLButtonElement;
            void save(submitter?.value === "publish");
          }}
        >
          <fieldset disabled={!editable || busy}>
            <div className="form-columns">
              <Field label="上架区域">
                <select
                  value={value.kind}
                  onChange={(e) => update("kind", e.target.value)}
                >
                  {Object.entries(kinds).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="资料类型">
                <select
                  value={value.materialType}
                  onChange={(e) => update("materialType", e.target.value)}
                >
                  {Object.entries(materialTypes).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="资料标题">
              <input
                required
                maxLength={200}
                value={value.title}
                onChange={(e) => update("title", e.target.value)}
              />
            </Field>
            <div className="form-columns">
              <Field label="所属科目">
                <select
                  value={value.courseId}
                  required={value.kind === "COURSE"}
                  onChange={(e) => update("courseId", e.target.value)}
                >
                  <option value="">未关联科目</option>
                  {courses.data?.items.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="作者（选填）">
                <input
                  maxLength={120}
                  value={value.author}
                  onChange={(e) => update("author", e.target.value)}
                />
              </Field>
            </div>
            <Field label="资料介绍">
              <textarea
                rows={3}
                maxLength={5000}
                value={value.description}
                onChange={(e) => update("description", e.target.value)}
              />
            </Field>
            <div className="form-columns">
              <Field label="适用学期">
                <input
                  value={value.term}
                  onChange={(e) => update("term", e.target.value)}
                  maxLength={80}
                  placeholder="例如：2026 秋"
                />
              </Field>
              <Field label="授课教师">
                <input
                  value={value.teacher}
                  onChange={(e) => update("teacher", e.target.value)}
                  maxLength={80}
                />
              </Field>
              <Field label="考试年份">
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  value={value.examYear}
                  onChange={(e) => update("examYear", e.target.value)}
                />
              </Field>
              <Field label="考试类型">
                <input
                  value={value.examType}
                  onChange={(e) => update("examType", e.target.value)}
                  maxLength={80}
                  placeholder="期中、期末、模拟练习…"
                />
              </Field>
            </div>
            <Field label="答案情况">
              <select
                value={value.answerStatus}
                onChange={(e) => update("answerStatus", e.target.value)}
              >
                {Object.entries(answerLabels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="适用范围">
              <input
                value={value.scope}
                onChange={(e) => update("scope", e.target.value)}
                maxLength={1000}
                placeholder="覆盖哪些章节？不确定时留空。"
              />
            </Field>
            <Field label="使用建议">
              <textarea
                rows={2}
                value={value.usageAdvice}
                onChange={(e) => update("usageAdvice", e.target.value)}
                maxLength={2000}
              />
            </Field>
            <Field label="来源说明">
              <input
                value={value.source}
                onChange={(e) => update("source", e.target.value)}
                maxLength={500}
                placeholder="同学整理、回忆版、作者或来源网址…"
              />
            </Field>
            <Field label="标签（逗号分隔）">
              <input
                value={value.tags}
                onChange={(e) => update("tags", e.target.value)}
                maxLength={500}
              />
            </Field>
            <VisibilityPicker
              visibility={value.visibility}
              audienceIds={value.audienceIds}
              onChange={(next) =>
                setValue((old) =>
                  old
                    ? {
                        ...old,
                        visibility: next.visibility,
                        audienceIds: next.audienceIds,
                      }
                    : old,
                )
              }
            />
            <div className="form-footer">
              <button className="button secondary" name="action" value="save">
                保存草稿
              </button>
              <button className="button" name="action" value="publish">
                <Check size={16} />
                确认发布
              </button>
            </div>
          </fieldset>
        </form>
        <aside>
          <section className="side-card ai-suggestions">
            <Sparkles size={23} />
            <h2>智能整理建议</h2>
            <p className="muted">
              {pending
                ? "正在整理，完成后会显示建议。"
                : r.job?.status === "FAILED"
                  ? "整理未完成。你仍然可以手动填写。"
                  : r.suggestion
                    ? "建议已生成，请核对后使用。"
                    : "为这份资料建议标题、科目和适用信息。"}
            </p>
            {r.job?.error && <ErrorBox message={r.job.error} />}
            <button
              className="button secondary full"
              disabled={
                !editable ||
                busy ||
                pending ||
                !ai.data?.configured ||
                !(ai.data.cloudProcessing || ai.data.lightArrange)
              }
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await mutate(
                    `/uploads/${id}/arrange${r.job?.status === "FAILED" ? "?retry=1" : ""}`,
                    {},
                  );
                  refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {pending ? "整理中…" : "智能整理"}
            </button>
            {!(ai.data?.cloudProcessing || ai.data?.lightArrange) && (
              <p className="muted">
                云端整理已关闭，请使用本地 agent 整理后导入。已有建议仍可参考。
              </p>
            )}
            {(ai.data?.cloudProcessing || ai.data?.lightArrange) &&
              !ai.data.configured && (
                <p className="muted">智能整理暂未启用，可先手动发布。</p>
              )}
            {r.suggestion && (
              <>
                <SamplingDisclosure suggestion={r.suggestion} />
                <dl>
                  {Object.entries(r.suggestion)
                    .filter(([k]) =>
                      [
                        "kind",
                        "title",
                        "description",
                        "courseId",
                        "materialType",
                        "term",
                        "teacher",
                        "answerStatus",
                        "scope",
                        "usageAdvice",
                        "evidence",
                        "suggestedCourseName",
                      ].includes(k),
                    )
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>
                          {
                            (
                              {
                                kind: "上架区域",
                                title: "建议标题",
                                description: "简介",
                                courseId: "科目",
                                materialType: "资料类型",
                                term: "学期",
                                teacher: "教师",
                                answerStatus: "答案情况",
                                scope: "适用范围",
                                usageAdvice: "使用建议",
                                evidence: "判断依据",
                                suggestedCourseName: "建议新科目",
                              } as Record<string, string>
                            )[k]
                          }
                        </dt>
                        <dd>
                          {k === "kind"
                            ? kinds[String(v)] || String(v)
                            : k === "materialType"
                              ? materialTypes[String(v)] || String(v)
                              : k === "answerStatus"
                                ? answerLabels[String(v)] || String(v)
                                : Array.isArray(v)
                                  ? v.join("；")
                                  : String(v ?? "未注明")}
                        </dd>
                      </div>
                    ))}
                </dl>
                <button
                  className="button full"
                  disabled={!editable}
                  onClick={applySuggestion}
                >
                  填入建议，我来核对
                </button>
              </>
            )}
            {newCourse && editable && (
              <div className="suggested-course">
                <Field label="建议新科目名称">
                  <input
                    value={newCourse}
                    onChange={(e) => setNewCourse(e.target.value)}
                    maxLength={160}
                  />
                </Field>
                <button
                  className="button secondary small"
                  disabled={busy}
                  onClick={async () => {
                    try {
                      const c = await mutate<Course>("/courses", {
                        name: newCourse,
                      });
                      update("courseId", c.id);
                      refresh();
                      setNewCourse("");
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  创建并关联
                </button>
              </div>
            )}
          </section>
          <section className="side-card">
            <h2>文件与顺序</h2>
            <div className="draft-assets">
              {assets.map((a, i) => (
                <div key={a.id}>
                  {["jpg", "png", "webp"].includes(a.format) &&
                  a.complete !== false ? (
                    <img
                      src={`/api/assets/${a.id}`}
                      alt={`第 ${i + 1} 张缩略图`}
                      loading="lazy"
                    />
                  ) : (
                    <FileText size={25} />
                  )}
                  <span>
                    {i + 1}. {a.fileName}
                    <small>
                      {sizeText(a.fileSize)}
                      {a.complete === false ? " · 上传未完成" : ""}
                    </small>
                    {editable && a.complete === false && (
                      <label className="resume-upload">
                        选择原文件补传
                        <input
                          type="file"
                          aria-label={`补传 ${a.fileName}`}
                          disabled={busy}
                          onChange={(e) => {
                            void resumeAsset(
                              a.id,
                              a.fileSize,
                              e.currentTarget.files?.[0],
                            );
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                    )}
                  </span>
                  {editable && (
                    <>
                      <button
                        className="icon-button"
                        type="button"
                        disabled={i === 0}
                        aria-label={`上移第 ${i + 1} 个附件`}
                        onClick={() =>
                          setOrder((old) => {
                            const list = [...old];
                            [list[i], list[i - 1]] = [list[i - 1], list[i]];
                            return list;
                          })
                        }
                      >
                        <ChevronUp size={15} />
                      </button>
                      <button
                        className="icon-button"
                        type="button"
                        disabled={i === assets.length - 1}
                        aria-label={`下移第 ${i + 1} 个附件`}
                        onClick={() =>
                          setOrder((old) => {
                            const list = [...old];
                            [list[i], list[i + 1]] = [list[i + 1], list[i]];
                            return list;
                          })
                        }
                      >
                        <ChevronDown size={15} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            {r.format === "docx" && (
              <button
                className="text-button"
                onClick={() => setPreview(!preview)}
              >
                {preview ? "收起预览" : "预览 DOCX"}
              </button>
            )}
            {assets[0] && (
              <a
                className="text-button"
                href={`/api/assets/${assets[0].id}?download=1`}
              >
                <Download size={13} />
                下载原文件
              </a>
            )}
            {editable && (
              <button
                className="text-button danger"
                disabled={busy}
                onClick={async () => {
                  try {
                    await mutate(`/uploads/${id}`, undefined, "DELETE");
                    location.assign("/uploads");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <Trash2 size={13} />
                删除草稿
              </button>
            )}
          </section>
        </aside>
      </div>
      {preview && r.format === "docx" && (
        <DOCXReader
          resource={r}
          initial={null}
          onProgress={ignorePreviewProgress}
          font={18}
        />
      )}
    </>
  );
}

function SamplingDisclosure({
  suggestion,
}: {
  suggestion: Record<string, unknown>;
}) {
  const image =
    suggestion.imageAnalysis && typeof suggestion.imageAnalysis === "object"
      ? (suggestion.imageAnalysis as Record<string, unknown>)
      : null;
  const pdf =
    suggestion.pdfSampling && typeof suggestion.pdfSampling === "object"
      ? (suggestion.pdfSampling as Record<string, unknown>)
      : null;
  return (
    <div className="sampling-disclosure">
      {image && Number(image.total) > 0 && (
        <p>
          图片分析：已查看 {Number(image.sampled) || 0} / {Number(image.total)}{" "}
          张{typeof image.scope === "string" ? `；${image.scope}` : "。"}
          请核对未采样的图片。
        </p>
      )}
      {pdf && (
        <p>
          扫描 PDF：已分析 {Number(pdf.sampled) || 0} / {Number(pdf.total) || 0}{" "}
          页{typeof pdf.scope === "string" ? `；${pdf.scope}` : "。"}
        </p>
      )}
      {suggestion.extractionTruncated === true && (
        <p>
          文本仅提取了部分内容。未注明的信息请自行核实，不能把未识别到答案当作“无答案”。
        </p>
      )}
    </div>
  );
}
