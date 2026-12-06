"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  BookOpen,
  Download,
  Bookmark,
  MessageCircle,
  Check,
  Flag,
  CornerDownRight,
  Trash2,
  Sparkles,
  Lock,
} from "lucide-react";
import { useApi, mutate, refresh } from "@/lib/api";
import {
  User,
  Resource,
  Topic,
  Comment,
  Course,
  ScopedVisibility,
  kinds,
  categories,
  dateText,
  sizeText,
  materialTypes,
  answerLabels,
  visibilityLabels,
} from "@/lib/models";
import {
  PageTitle,
  ResourceCard,
  TopicRow,
  Avatar,
  BookCover,
  ErrorBox,
  Empty,
  Field,
  Loading,
  SearchBox,
} from "../ui";
import { FileTypeBadge } from "../file-badge";
import { VisibilityPicker } from "../visibility-picker";

export function ReportButton({ type, id }: { type: string; id: string }) {
  const [reasonCategory, setReasonCategory] = useState("OTHER");
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(""),
    [result, setResult] = useState(""),
    [error, setError] = useState("");
  return (
    <div className="report-control">
      <button className="text-button muted" onClick={() => setOpen(!open)}>
        <Flag size={13} />
        反馈问题
      </button>
      {open && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await mutate("/reports", {
                targetType: type,
                targetId: id,
                reason,
                category: reasonCategory,
              });
              setResult("已提交给管理员");
              setOpen(false);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <Field label="问题类型">
            <select
              value={reasonCategory}
              onChange={(e) => setReasonCategory(e.target.value)}
            >
              <option value="BAD_FILE">文件打不开</option>
              <option value="WRONG_COURSE">科目归属不符</option>
              <option value="OUTDATED">资料可能过时</option>
              <option value="ANSWER_ERROR">答案可能有误</option>
              <option value="OTHER">其他</option>
            </select>
          </Field>
          <Field label="问题说明">
            <input
              required
              minLength={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="请说明内容或访问上的问题"
            />
          </Field>
          <button className="button small">提交反馈</button>
          <ErrorBox message={error} />
        </form>
      )}
      {result && <small role="status">{result}</small>}
    </div>
  );
}

export function ResourcePage({ id, user }: { id: string; user: User }) {
  const router = useRouter();
  const resource = useApi<Resource>(`/resources/${id}`),
    [error, setError] = useState(""),
    [scopeSaved, setScopeSaved] = useState(""),
    [busy, setBusy] = useState(false),
    [editScope, setEditScope] = useState(false),
    [visState, setVisState] = useState<{
      visibility: ScopedVisibility;
      audienceIds: string[];
    }>({ visibility: "MEMBERS", audienceIds: [] });
  if (resource.loading && !resource.data) return <Loading />;
  if (!resource.data)
    return <ErrorBox message={resource.error || "这份内容暂时无法访问"} />;
  const r = resource.data,
    readable = ["pdf", "epub", "txt", "docx", "jpg", "png", "webp"].includes(
      r.format,
    );
  const canManage = user.id === r.uploadedBy.id || user.role === "ADMIN";
  return (
    <>
      <Link className="back-link" href="/library">
        书架 / {kinds[r.kind]}
      </Link>
      <section className="resource-detail">
        <BookCover resource={r} large />
        <div className="resource-detail-body">
          <div className="resource-detail-badges">
            <span className="badge">{r.course?.name || kinds[r.kind]}</span>
            {r.visibility && r.visibility !== "MEMBERS" && (
              <span className="badge">
                <Lock size={12} /> {visibilityLabels[r.visibility]}
              </span>
            )}
          </div>
          <h1>{r.title}</h1>
          <p className="detail-author">{r.author || "作者未注明"}</p>
          <p className="detail-description">
            {r.description || "这份内容暂时没有介绍，打开文件看看吧。"}
          </p>
          <div className="tag-list">
            {r.tags.map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </div>
          <div className="detail-meta">
            <span className="resource-meta-format">
              <FileTypeBadge format={r.format} />
              <span>{sizeText(r.fileSize)}</span>
            </span>
            <span>
              {r.uploadedBy.nickname} 分享于 {dateText(r.createdAt)}
            </span>
          </div>
          {r.kind === "COURSE" && (
            <div className="resource-applicability">
              <span>{materialTypes[r.materialType || "OTHER"]}</span>
              {r.term && <span>{r.term}</span>}
              {r.teacher && <span>{r.teacher}</span>}
              {r.examYear && <span>{r.examYear} 年</span>}
              {r.examType && <span>{r.examType}</span>}
              <span>{answerLabels[r.answerStatus || "UNKNOWN"]}</span>
            </div>
          )}
          {r.scope && (
            <p className="detail-description">适用范围：{r.scope}</p>
          )}
          {r.usageAdvice && (
            <p className="detail-description">使用建议：{r.usageAdvice}</p>
          )}
          {r.source && <p className="source-note">来源：{r.source}</p>}
          <div className="detail-actions">
            {readable && (
              <Link href={`/resources/${r.id}/read`} className="button">
                <BookOpen size={17} />
                开始阅读
              </Link>
            )}
            <Link
              href={`/notebook?${new URLSearchParams({
                ...(r.courseId ? { courseId: r.courseId } : {}),
                resourceId: r.id,
              }).toString()}`}
              className="button secondary"
            >
              <Sparkles size={16} />
              在 Notebook 中伴读
            </Link>
            <a
              className="button secondary"
              href={`/api/files/${id}?download=1`}
            >
              <Download size={16} />
              下载文件
            </a>
            {(r.assets?.length || 0) > 1 && (
              <a
                className="button secondary"
                href={`/api/resources/${id}/download`}
              >
                下载整组
              </a>
            )}
            <button
              disabled={busy}
              className="button secondary"
              onClick={async () => {
                setBusy(true);
                try {
                  await mutate(`/resources/${id}/bookmark`);
                  refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Bookmark
                size={16}
                fill={r.bookmarked ? "currentColor" : "none"}
              />
              {r.bookmarked ? "已收藏" : "收藏"}
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  className="button secondary small"
                  onClick={() => {
                    if (!editScope) {
                      setVisState({
                        visibility: r.visibility ?? "MEMBERS",
                        audienceIds: r.audienceIds ?? [],
                      });
                    }
                    setEditScope(!editScope);
                  }}
                >
                  <Lock size={14} />
                  {editScope ? "收起权限设置" : "可见权限"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="button secondary small danger-button"
                  onClick={async () => {
                    if (!window.confirm("确定要删除这份已发布资料吗？删除后原文件也会从服务器清理，无法恢复。"))
                      return;
                    setBusy(true);
                    setError("");
                    try {
                      await mutate(`/resources/${id}`, undefined, "DELETE");
                      refresh();
                      router.push("/materials");
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Trash2 size={14} />
                  删除资料
                </button>
              </>
            )}
          </div>
          {editScope && canManage && (
            <div className="panel scope-editor">
              <VisibilityPicker
                visibility={visState.visibility}
                audienceIds={visState.audienceIds}
                onChange={setVisState}
              />
              <button
                type="button"
                className="button small"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await mutate(`/resources/${id}`, visState, "PATCH");
                    setEditScope(false);
                    refresh();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                保存可见范围
              </button>
            </div>
          )}
          <ErrorBox message={error} />
          <ReportButton type="RESOURCE" id={id} />
        </div>
      </section>
      <Comments targetType="RESOURCE" targetId={id} user={user} />
    </>
  );
}

export function TopicsPage() {
  const [q, setQ] = useState(""),
    [category, setCategory] = useState("");
  const topics = useApi<{ items: Topic[] }>(
    `/topics?q=${encodeURIComponent(q)}`,
  );
  const items = topics.data?.items.filter(
    (t) => !category || t.category === category,
  );
  return (
    <>
      <PageTitle
        eyebrow="CONVERSATIONS BETWEEN CLASSMATES"
        title="好想法，值得一起聊。"
        description="一个没有想明白的问题，一段读书感受，都可以从这里开始。"
        action={
          <Link className="button" href="/publish">
            <MessageCircle size={17} />
            发起话题
          </Link>
        }
      />
      <SearchBox value={q} onChange={setQ} placeholder="搜索感兴趣的话题" />
      <div className="tabs">
        <button
          className={!category ? "selected" : ""}
          onClick={() => setCategory("")}
        >
          全部话题
        </button>
        {Object.entries(categories).map(([k, v]) => (
          <button
            className={category === k ? "selected" : ""}
            onClick={() => setCategory(k)}
            key={k}
          >
            {v}
          </button>
        ))}
      </div>
      <ErrorBox message={topics.error} />
      {topics.loading && !topics.data ? (
        <Loading />
      ) : (
        <div className="topic-list">
          {items?.length ? (
            items.map((t) => <TopicRow key={t.id} topic={t} />)
          ) : (
            <Empty title="留一个问题，等一个回应">
              <Link href="/publish">发起话题</Link>
            </Empty>
          )}
        </div>
      )}
    </>
  );
}

export function TopicPage({ id, user }: { id: string; user: User }) {
  const router = useRouter();
  const topic = useApi<Topic>(`/topics/${id}`),
    [error, setError] = useState(""),
    [scopeSaved, setScopeSaved] = useState(""),
    [busy, setBusy] = useState(false),
    [editScope, setEditScope] = useState(false),
    [visState, setVisState] = useState<{
      visibility: ScopedVisibility;
      audienceIds: string[];
    }>({ visibility: "MEMBERS", audienceIds: [] });
  if (topic.loading && !topic.data) return <Loading />;
  if (!topic.data) return <ErrorBox message={topic.error} />;
  const t = topic.data;
  const canManage = Boolean(
    t.isMine || t.author.id === user.id || user.role === "ADMIN",
  );
  return (
    <>
      <Link href="/topics" className="back-link">
        交流广场 / {categories[t.category]}
      </Link>
      <article className="topic-detail">
        <div className="tag-list">
          <span>{t.course?.name || categories[t.category]}</span>
          {t.resolved && <span className="resolved">已解决</span>}
          {t.anonymous && <span>匿名发布</span>}
          {(canManage || (t.visibility && t.visibility !== "MEMBERS")) && (
            <span>
              <Lock size={12} />{" "}
              {visibilityLabels[t.visibility || "MEMBERS"]}
            </span>
          )}
        </div>
        <h1>{t.title}</h1>
        <div className="author-line">
          <Avatar name={t.anonymous ? "匿" : t.author.nickname} />
          <span>
            <strong>{t.anonymous ? "匿名同学" : t.author.nickname}</strong>
            <small>
              {t.anonymous ? "已隐藏作者身份" : `@${t.author.username}`} ·{" "}
              {dateText(t.createdAt)}
            </small>
          </span>
        </div>
        <div className="prose-text">{t.content}</div>
        <div className="topic-detail-actions">
          {(t.category === "QUESTION" || t.category === "MATERIAL_REQUEST") &&
            canManage && (
              <button
                className="button secondary small"
                onClick={async () => {
                  try {
                    await mutate(
                      `/topics/${id}`,
                      { resolved: !t.resolved },
                      "PATCH",
                    );
                    refresh();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <Check size={15} />
                {t.resolved ? "重新开放问题" : "标记已解决"}
              </button>
            )}
          <ReportButton type="TOPIC" id={id} />
          {t.category === "MATERIAL_REQUEST" && !t.resolved && (
            <Link
              className="button secondary small"
              href={`/uploads?requestId=${id}${t.courseId ? "&courseId=" + t.courseId : ""}`}
            >
              去上传回应
            </Link>
          )}
          {canManage && (
            <>
              <button
                type="button"
                disabled={busy}
                className="button secondary small"
                onClick={() => {
                  if (!editScope) {
                    setVisState({
                      visibility: t.visibility ?? "MEMBERS",
                      audienceIds: t.audienceIds ?? [],
                    });
                    setScopeSaved("");
                  }
                  setEditScope(!editScope);
                }}
              >
                <Lock size={14} />
                {editScope ? "收起可见范围" : "调整可见范围"}
              </button>
              <button
                type="button"
                disabled={busy}
                className="button secondary small danger-button"
                onClick={async () => {
                  if (!window.confirm("确定要删除这个话题吗？删除后将无法继续查看。"))
                    return;
                  setBusy(true);
                  setError("");
                  try {
                    await mutate(`/topics/${id}`, undefined, "DELETE");
                    refresh();
                    router.push("/topics");
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Trash2 size={14} />
                删除话题
              </button>
            </>
          )}
        </div>
        {editScope && canManage && (
          <div className="panel scope-editor">
            <VisibilityPicker
              visibility={visState.visibility}
              audienceIds={visState.audienceIds}
              onChange={setVisState}
            />
            <button
              type="button"
              className="button small"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                setScopeSaved("");
                try {
                  await mutate(`/topics/${id}`, visState, "PATCH");
                  setEditScope(false);
                  setScopeSaved(`已更新为「${visibilityLabels[visState.visibility]}」`);
                  refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              保存可见范围
            </button>
          </div>
        )}
        {scopeSaved && (
          <p className="success" role="status">
            {scopeSaved}
          </p>
        )}
        <ErrorBox message={error} />
      </article>
      <Comments targetType="TOPIC" targetId={id} user={user} />
    </>
  );
}

export function PublishPage() {
  const params = useSearchParams(),
    mention = params.get("mention") || "",
    [selectedCourse, setSelectedCourse] = useState(
      params.get("courseId") || "",
    ),
    [category, setCategory] = useState(params.get("category") || "QUESTION"),
    [visState, setVisState] = useState<{
      visibility: ScopedVisibility;
      audienceIds: string[];
    }>({ visibility: "MEMBERS", audienceIds: [] });
  const router = useRouter(),
    courses = useApi<{ items: Course[] }>("/courses?limit=50"),
    [anonymous, setAnonymous] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      const result = await mutate<Topic>("/topics", {
        title: f.get("title"),
        content: f.get("content"),
        category: f.get("category"),
        visibility: visState.visibility,
        audienceIds: visState.audienceIds,
        anonymous,
        ...(f.get("courseId") ? { courseId: f.get("courseId") } : {}),
        ...(category === "MATERIAL_REQUEST"
          ? { requestedType: f.get("requestedType"), term: f.get("term") }
          : {}),
      });
      refresh();
      router.push(`/topics/${result.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="A NEW CONVERSATION"
        title="带来一点你的想法。"
        description="清楚的问题和真诚的表达，都是一份很好的分享。"
      />
      <div className="editor-layout">
        <form className="panel editor-form" onSubmit={submit}>
          <Field label="话题标题">
            <input
              name="title"
              required
              minLength={3}
              maxLength={160}
              placeholder="给这次交流起个清楚的标题"
              defaultValue={params.get("title") || ""}
            />
          </Field>
          <div className="form-columns">
            <Field label="话题类型">
              <select
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {Object.entries(categories).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="关联课程">
              <select
                name="courseId"
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
                required={category === "MATERIAL_REQUEST"}
              >
                <option value="">面向全社区</option>
                {courses.data?.items.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {category === "MATERIAL_REQUEST" && (
            <div className="form-columns">
              <Field label="想找什么类型">
                <select name="requestedType">
                  {Object.entries(materialTypes).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="适用学期">
                <input name="term" maxLength={80} placeholder="例如：2026 秋" />
              </Field>
            </div>
          )}
          <Field label="想和大家聊什么">
            <textarea
              name="content"
              required
              minLength={3}
              maxLength={20000}
              rows={10}
              defaultValue={mention ? `@${mention} ` : ""}
              placeholder="可以补充背景、你的思考，以及最希望大家回应的问题。"
            />
          </Field>
          <VisibilityPicker
            visibility={visState.visibility}
            audienceIds={visState.audienceIds}
            onChange={setVisState}
          />
          <label className="anonymous-toggle">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
            />
            <span>匿名发布（隐藏我的昵称与个人主页，仍可由本人编辑或删除）</span>
          </label>
          <ErrorBox message={error} />
          <div className="form-footer">
            <span>{visibilityLabels[visState.visibility]}。</span>
            <button className="button" disabled={busy}>
              {busy ? "正在发布…" : "发布话题"}
            </button>
          </div>
        </form>
        <aside className="side-card writing-note">
          <BookOpen size={26} strokeWidth={1.2} />
          <h3>让交流从这里开始</h3>
          <p>描述具体一点，会更容易得到有帮助的回应。</p>
          <p>
            讨论作品时，可以注明书名和章节。涉及关键情节，也别忘了提醒同学。
          </p>
          <Link className="text-button" href="/checkins">
            只想记下今天的进步？去打卡
          </Link>
        </aside>
      </div>
    </>
  );
}

function Comments({
  targetType,
  targetId,
  user,
}: {
  targetType: string;
  targetId: string;
  user: User;
}) {
  const [attached, setAttached] = useState(""),
    [resourceQuery, setResourceQuery] = useState(""),
    [showAttach, setShowAttach] = useState(false);
  const candidates = useApi<{ items: Resource[] }>(
    showAttach
      ? `/resources?q=${encodeURIComponent(resourceQuery)}&limit=20`
      : null,
  );
  const [offset, setOffset] = useState(0),
    [anchor, setAnchor] = useState("");
  const comments = useApi<{
      items: Comment[];
      total: number;
      offset: number;
      nextOffset: number | null;
      prevOffset: number | null;
    }>(
      `/comments?targetType=${targetType}&targetId=${targetId}&offset=${offset}${anchor ? `&anchor=${encodeURIComponent(anchor)}` : ""}`,
    ),
    [content, setContent] = useState(""),
    [anonymous, setAnonymous] = useState(false),
    [reply, setReply] = useState<{ id: string; name: string } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const readHash = () => {
      const match = /^#comment-([a-f0-9-]{36})$/i.exec(window.location.hash);
      if (match) setAnchor(match[1]);
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);
  useEffect(() => {
    if (comments.data && anchor)
      requestAnimationFrame(() =>
        document
          .getElementById(`comment-${anchor.toLowerCase()}`)
          ?.scrollIntoView({ block: "center" }),
      );
  }, [comments.data, anchor]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await mutate<Comment>("/comments", {
        targetType,
        targetId,
        content,
        anonymous,
        ...(reply ? { parentId: reply.id } : {}),
        ...(attached ? { attachedResourceId: attached } : {}),
      });
      setContent("");
      setAnonymous(false);
      setAttached("");
      setShowAttach(false);
      setReply(null);
      setAnchor(result.id);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function commentItem(c: Comment, root: string) {
    const canDelete = Boolean(
      c.isMine || c.author.id === user.id || user.role === "ADMIN",
    );
    return (
      <div className="comment" id={`comment-${c.id}`} key={c.id}>
        <Avatar name={c.anonymous ? "匿" : c.author.nickname} small />
        <div className="comment-body">
          <div className="inline-meta">
            <strong>{c.anonymous ? "匿名同学" : c.author.nickname}</strong>
            <span>
              {c.anonymous ? "匿名回应" : `@${c.author.username}`}
            </span>
            <span>{dateText(c.createdAt)}</span>
          </div>
          <p className={c.deleted ? "muted" : ""}>
            {c.deleted ? "这条回应已删除。" : c.content}
          </p>
          {!c.deleted && c.attachedResource && (
            <Link
              className="attached-resource"
              href={`/resources/${c.attachedResource.id}`}
            >
              <BookOpen size={15} />
              {c.attachedResource.title}
            </Link>
          )}
          {!c.deleted && (
            <div className="comment-actions">
              <button
                className="text-button"
                onClick={() => {
                  setReply({ id: c.id, name: c.author.nickname });
                  document.getElementById("comment-input")?.focus();
                }}
              >
                <CornerDownRight size={13} />
                回复
              </button>
              {canDelete && (
                <button
                  className="text-button muted"
                  onClick={async () => {
                    try {
                      await mutate(`/comments/${c.id}`, undefined, "DELETE");
                      refresh();
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  <Trash2 size={12} />
                  删除
                </button>
              )}
              <ReportButton type="COMMENT" id={c.id} />
            </div>
          )}
          {c.replies?.length > 0 && (
            <div className="comment-replies">
              {c.replies.map((r) => commentItem(r, root))}
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <section className="comments-section">
      <div className="section-title">
        <h2>
          一起聊聊{" "}
          <span className="count-label">{comments.data?.total || 0}</span>
        </h2>
        <span className="muted">认真倾听，也自由表达</span>
      </div>
      <ErrorBox message={comments.error || error} />
      {comments.loading && !comments.data ? (
        <Loading />
      ) : comments.data?.items.length ? (
        <div className="comments-list">
          {comments.data.items.map((c) => commentItem(c, c.id))}
        </div>
      ) : (
        <p className="muted comments-empty">
          还没有回应。你的想法，可能会带来新的角度。
        </p>
      )}
      {comments.data &&
        (comments.data.prevOffset !== null ||
          comments.data.nextOffset !== null) && (
          <div className="reader-pagination">
            <button
              className="button secondary small"
              disabled={comments.data.prevOffset === null}
              onClick={() => {
                setAnchor("");
                setOffset(comments.data!.prevOffset!);
              }}
            >
              较早回应
            </button>
            <span>共 {comments.data.total} 条回应</span>
            <button
              className="button secondary small"
              disabled={comments.data.nextOffset === null}
              onClick={() => {
                setAnchor("");
                setOffset(comments.data!.nextOffset!);
              }}
            >
              较新回应
            </button>
          </div>
        )}
      <form className="comment-form" onSubmit={submit}>
        {reply && (
          <div className="reply-indicator">
            正在回复 {reply.name}
            <button
              type="button"
              className="text-button"
              onClick={() => setReply(null)}
            >
              取消
            </button>
          </div>
        )}
        <Field label="写下你的回应">
          <textarea
            id="comment-input"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
            minLength={1}
            maxLength={5000}
            rows={3}
            placeholder="分享你的理解，也可以用 @用户名 提及同学。"
          />
        </Field>
        <button
          className="text-button"
          type="button"
          onClick={() => setShowAttach(!showAttach)}
        >
          关联一份站内资料
        </button>
        {showAttach && (
          <div className="comment-attach">
            <Field label="搜索要关联的资料">
              <input
                value={resourceQuery}
                onChange={(e) => setResourceQuery(e.target.value)}
                placeholder="标题、科目或关键词"
              />
            </Field>
            <Field label="选择关联资料">
              <select
                value={attached}
                onChange={(e) => setAttached(e.target.value)}
              >
                <option value="">不关联</option>
                {candidates.data?.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </Field>
            <ErrorBox message={candidates.error} />
          </div>
        )}
        <div className="form-footer">
          <label className="anonymous-toggle">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
            />
            <span>匿名回复</span>
          </label>
          <button className="button" disabled={busy}>
            {busy ? "发送中…" : "发送回应"}
          </button>
        </div>
      </form>
    </section>
  );
}
