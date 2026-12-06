"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BookOpen,
  Plus,
  MessageCircle,
  ChevronUp,
  ChevronDown,
  Trash2,
  Bookmark,
  Check,
  Download,
} from "lucide-react";
import { mutate, refresh, useApi } from "@/lib/api";
import {
  Course,
  Pack,
  Resource,
  Topic,
  User,
  materialTypes,
  dateText,
} from "@/lib/models";
import {
  PageTitle,
  Field,
  SectionTitle,
  ResourceCard,
  TopicRow,
  Loading,
  Empty,
  ErrorBox,
} from "./ui";
import { CourseIcon } from "./file-badge";
import { BatchDownloadBar, useBatchSelection } from "./batch-bar";
export function CourseHubPage({ id, user }: { id: string; user: User }) {
  const [packPagination, setPackPagination] = useState({
    courseId: id,
    page: 1,
  });
  const packPage = packPagination.courseId === id ? packPagination.page : 1;
  useEffect(() => {
    setPackPagination((current) =>
      current.courseId === id ? current : { courseId: id, page: 1 },
    );
  }, [id]);
  const course = useApi<Course>(`/courses/${id}`),
    resources = useApi<{ items: Resource[]; total: number }>(
      `/resources?courseId=${id}&pageSize=100`,
    ),
    packs = useApi<{
      items: Pack[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/courses/${id}/packs?page=${packPage}&limit=20`),
    topics = useApi<{ items: Topic[] }>(`/topics?courseId=${id}`);
  const [openPack, setOpenPack] = useState(false),
    [editing, setEditing] = useState<Pack | null>(null),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [term, setTerm] = useState(""),
    [items, setItems] = useState<{ resourceId: string; note: string }[]>([]),
    [missing, setMissing] = useState(""),
    [selection, setSelection] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [aliases, setAliases] = useState("");
  const batch = useBatchSelection(resources.data?.items ?? []);
  function edit(pack: Pack | null) {
    setEditing(pack);
    setTitle(pack?.title || "");
    setDescription(pack?.description || "");
    setTerm(pack?.term || "");
    setItems(
      pack?.items.map((i) => ({ resourceId: i.resourceId, note: i.note })) ||
        [],
    );
    setMissing(pack?.missing.join("\n") || "");
    setOpenPack(true);
  }
  if (course.loading && !course.data) return <Loading />;
  if (!course.data) return <ErrorBox message={course.error} />;
  const c = course.data;
  return (
    <>
      <Link className="back-link" href={c.parent ? `/courses/${c.parent.id}` : "/courses"}>
        {c.parent ? `科目与复习 / ${c.parent.name} / ${c.name}` : `科目与复习 / ${c.name}`}
      </Link>
      <PageTitle
        eyebrow="YOUR COURSE, YOUR STUDY MAP"
        title={c.name}
        description={
          c.description || "课件、总结、历年题和同学的复习路线，都在这里。"
        }
        action={
          user.role === "ADMIN" ? (
            <Link className="button" href={`/uploads?courseId=${id}`}>
              <Plus size={16} />
              维护本科资料
            </Link>
          ) : undefined
        }
      />
      {c.children && c.children.length > 0 && (
        <div className="subcourse-chips hub" aria-label="下属二级分科">
          {c.children.map((sub) => (
            <Link key={sub.id} href={`/courses/${sub.id}`} className="subcourse-chip">
              <CourseIcon iconKey={sub.iconKey} size={14} />
              <span>{sub.name}</span>
              <small>{sub.resourceCount} 份</small>
            </Link>
          ))}
        </div>
      )}
      <div className="course-hub-actions">
        <Link className="button secondary" href={`/materials?courseId=${id}`}>
          全部资料（{resources.data?.total ?? c.resourceCount}）
        </Link>
        <Link
          className="button secondary"
          href={`/notebook?courseId=${id}`}
        >
          Notebook 伴读
        </Link>
        <button
          type="button"
          className="button secondary"
          onClick={() => (openPack ? setOpenPack(false) : edit(null))}
        >
          <Plus size={16} />
          整理复习资料包（Pack）
        </button>
        <Link
          className="button secondary"
          href={`/publish?category=MATERIAL_REQUEST&courseId=${id}`}
        >
          <MessageCircle size={16} />
          求一份资料
        </Link>
        {user.role === "ADMIN" && (
          <a className="button secondary" href="#course-admin-settings">
            科目设置与别名
          </a>
        )}
        {Boolean(c.parentId) && (
          <button
            className="button secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await mutate(`/courses/${id}/follow`);
                refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {c.followed ? (
              <>
                <Check size={16} />
                已关注
              </>
            ) : (
              <>
                <Bookmark size={16} />
                关注课程
              </>
            )}
          </button>
        )}
      </div>
      {!!c.aliases?.length && (
        <p className="muted">也可以搜索：{c.aliases.join("、")}</p>
      )}
      <ErrorBox
        message={error || resources.error || packs.error || topics.error}
      />
      <div className="course-material-types">
        {Object.entries(materialTypes).map(([key, label]) => (
          <Link
            key={key}
            href={`/materials?courseId=${id}&materialType=${key}`}
          >
            <BookOpen size={16} />
            {label}
          </Link>
        ))}
      </div>
      <section>
        <div className="section-title">
          <h2>同学整理的复习资料包</h2>
          <button
            className="text-button"
            onClick={() => (openPack ? setOpenPack(false) : edit(null))}
          >
            {openPack ? "收起编辑" : "整理一份资料包"}
          </button>
        </div>
        {openPack && (
          <form
            className="panel pack-editor"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await mutate(
                  editing ? `/packs/${editing.id}` : `/courses/${id}/packs`,
                  {
                    title,
                    description,
                    term,
                    items,
                    missing: missing
                      .split("\n")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                  editing ? "PATCH" : "POST",
                );
                setOpenPack(false);
                setPackPagination({ courseId: id, page: 1 });
                refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="复习资料包名称">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={160}
                placeholder="例如：期末一周复习路线"
              />
            </Field>
            <div className="form-columns">
              <Field label="适用学期">
                <input
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  maxLength={80}
                />
              </Field>
              <Field label="资料包说明">
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={2000}
                />
              </Field>
            </div>
            <div className="pack-add">
              <select
                aria-label="选择资料包内容"
                value={selection}
                onChange={(e) => setSelection(e.target.value)}
              >
                <option value="">选择一份本科资料</option>
                {resources.data?.items
                  .filter((r) => !items.some((i) => i.resourceId === r.id))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="button secondary"
                disabled={!selection}
                onClick={() => {
                  setItems([...items, { resourceId: selection, note: "" }]);
                  setSelection("");
                }}
              >
                添加
              </button>
            </div>
            <ol className="pack-edit-items">
              {items.map((item, i) => (
                <li key={item.resourceId}>
                  <strong>
                    {resources.data?.items.find((r) => r.id === item.resourceId)
                      ?.title ||
                      editing?.items.find(
                        (r) => r.resourceId === item.resourceId,
                      )?.resource.title ||
                      item.resourceId}
                  </strong>
                  <input
                    aria-label={`第 ${i + 1} 份资料使用建议`}
                    placeholder="建议先看哪部分？"
                    value={item.note}
                    onChange={(e) =>
                      setItems(
                        items.map((a, j) =>
                          j === i ? { ...a, note: e.target.value } : a,
                        ),
                      )
                    }
                    maxLength={1000}
                  />
                  <div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`上移第 ${i + 1} 份资料`}
                      disabled={!i}
                      onClick={() =>
                        setItems((old) => {
                          const next = [...old];
                          [next[i - 1], next[i]] = [next[i], next[i - 1]];
                          return next;
                        })
                      }
                    >
                      <ChevronUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`下移第 ${i + 1} 份资料`}
                      disabled={i === items.length - 1}
                      onClick={() =>
                        setItems((old) => {
                          const next = [...old];
                          [next[i + 1], next[i]] = [next[i], next[i + 1]];
                          return next;
                        })
                      }
                    >
                      <ChevronDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`移除第 ${i + 1} 份资料`}
                      onClick={() => setItems(items.filter((_, j) => j !== i))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <Field label="还缺什么（每行一项）">
              <textarea
                rows={3}
                value={missing}
                onChange={(e) => setMissing(e.target.value)}
                maxLength={4000}
                placeholder="第二章练习的参考答案"
              />
            </Field>
            <button className="button" disabled={busy}>
              保存资料包
            </button>
          </form>
        )}
        <div className="pack-grid">
          {packs.data?.items.map((pack) => (
            <article key={pack.id} className="panel pack-card">
              <span className="badge">{pack.term || "适用学期未注明"}</span>
              <h3>{pack.title}</h3>
              <p>{pack.description}</p>
              <small>
                {pack.author.nickname} 整理 · {dateText(pack.updatedAt)} 更新
              </small>
              <ol>
                {pack.items.map((item) => (
                  <li key={item.resourceId}>
                    {item.resource.status === "PUBLISHED" ? (
                      <Link href={`/resources/${item.resourceId}`}>
                        {item.resource.title}
                      </Link>
                    ) : (
                      <span className="muted">
                        {item.resource.title}（暂不可访问）
                      </span>
                    )}
                    {item.note && <p>{item.note}</p>}
                  </li>
                ))}
              </ol>
              {!!pack.missing.length && (
                <div className="pack-missing">
                  <strong>还缺这些</strong>
                  {pack.missing.map((m, i) => (
                    <Link
                      key={i}
                      href={`/publish?category=MATERIAL_REQUEST&courseId=${id}&title=${encodeURIComponent(m)}`}
                    >
                      {m}
                    </Link>
                  ))}
                </div>
              )}
              <div className="detail-actions">
                {pack.items.length > 0 && (
                  <a
                    className="button secondary small"
                    href={`/api/packs/${pack.id}/download`}
                  >
                    <Download size={14} />
                    一键打包下载
                  </a>
                )}
                <Link
                  className="text-button"
                  href={`/publish?category=READING&courseId=${id}&title=${encodeURIComponent("关于复习资料包：" + pack.title)}`}
                >
                  交流与补充
                </Link>
                {(pack.author.id === user.id || user.role === "ADMIN") && (
                  <button className="text-button" onClick={() => edit(pack)}>
                    编辑资料包
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
        {!packs.loading && !packs.data?.items.length && !openPack && (
          <Empty title="把散落的资料，整理成一条复习路线">
            选择现有资料、补充使用顺序，让下一位同学更容易开始。
          </Empty>
        )}
        {packs.loading && !packs.data && <Loading />}
        {packs.data &&
          (packs.data.total > packs.data.pageSize || packPage > 1) && (
            <nav className="reader-pagination" aria-label="课程资料包分页">
              <button
                className="button secondary small"
                disabled={packs.loading || packPage <= 1}
                onClick={() =>
                  setPackPagination({ courseId: id, page: packPage - 1 })
                }
              >
                上一页
              </button>
              <span>
                第 {packPage} /{" "}
                {Math.max(1, Math.ceil(packs.data.total / packs.data.pageSize))}{" "}
                页 · 共 {packs.data.total} 份资料包
              </span>
              <button
                className="button secondary small"
                disabled={
                  packs.loading ||
                  packPage * packs.data.pageSize >= packs.data.total
                }
                onClick={() =>
                  setPackPagination({ courseId: id, page: packPage + 1 })
                }
              >
                下一页
              </button>
            </nav>
          )}
      </section>
      <section>
        <SectionTitle
          title="还在寻找的资料"
          href={`/publish?category=MATERIAL_REQUEST&courseId=${id}`}
          link="发出求助"
        />
        <div className="topic-list">
          {topics.data?.items
            .filter((t) => t.category === "MATERIAL_REQUEST" && !t.resolved)
            .map((t) => (
              <TopicRow key={t.id} topic={t} />
            ))}
        </div>
        {!topics.loading &&
          !topics.data?.items.some(
            (t) => t.category === "MATERIAL_REQUEST" && !t.resolved,
          ) && <p className="muted">暂时没有未解决的求资料请求。</p>}
      </section>
      <section>
        <SectionTitle
          title="最近分享的课程资料"
          href={`/materials?courseId=${id}`}
        />
        {Boolean(resources.data?.items.length) && (
          <BatchDownloadBar
            items={resources.data?.items ?? []}
            selectMode={batch.selectMode}
            selectedIds={batch.selectedIds}
            onToggleMode={batch.toggleMode}
            onSelectPage={batch.selectPage}
            onClear={batch.clearSelection}
          />
        )}
        <div className="resource-grid library-grid">
          {resources.data?.items.map((r) => (
            <ResourceCard
              key={r.id}
              resource={r}
              selectable={batch.selectMode}
              selected={batch.selectedIds.includes(r.id)}
              onToggle={() => batch.toggleItem(r.id)}
            />
          ))}
        </div>
      </section>
      {user.role === "ADMIN" && (
        <details id="course-admin-settings" className="panel alias-editor">
          <summary>维护科目简称和别名</summary>
          <p className="muted">
            当前别名：{c.aliases?.join("、") || "无"}。填写新列表将替换原列表。
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await mutate(
                  `/courses/${id}`,
                  {
                    aliases: aliases
                      .split(/[,，]/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                  "PATCH",
                );
                refresh();
                setAliases("");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <Field label="课程别名（逗号分隔）">
              <input
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                placeholder="例如：农概，农业概论"
                maxLength={400}
              />
            </Field>
            <button className="button secondary small">保存别名</button>
          </form>
        </details>
      )}
    </>
  );
}
