"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  Shield,
  Copy,
  KeyRound,
  Plus,
  EyeOff,
  Eye,
  Check,
  Database,
} from "lucide-react";
import { useApi, mutate, refresh } from "@/lib/api";
import {
  User,
  Resource,
  Quote,
  Course,
  today,
  sizeText,
  dateText,
  kinds,
} from "@/lib/models";
import { PageTitle, Field, ErrorBox, Loading, Empty } from "./ui";
type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  pages: number;
};
type Overview = {
  counts: { users: number; resources: number; unresolvedReports: number };
  storage: { usedBytes: number; quotaBytes: number; freeBytes: number };
};
type TabData = {
  tab: string;
  pagination: Pagination;
  invitesPagination?: Pagination;
  ai?: {
    configured: boolean;
    cloudProcessing: boolean;
    model: string;
    route?: {
      mode: "PROXY_FIRST" | "DIRECT_API";
      proxyConfigured: boolean;
      proxyModel: string | null;
      cooldownRemainingSec: number;
    };
    usage: {
      questions: number;
      arrangements: number;
      uploads: number;
      inputTokens: number;
      outputTokens: number;
    };
    queue: { pending: number; running: number; failed: number };
    jobs: {
      id: string;
      resourceId: string;
      title: string;
      status: string;
      error: string | null;
      attempts: number;
      updatedAt: string;
      retryAllowed: boolean;
    }[];
  };
  users: User[];
  resources: Resource[];
  invites: { id: string; uses: number; maxUses: number; expiresAt: string }[];
  tokens: { id: string; label: string; createdAt: string; revoked: boolean }[];
  quotes: Quote[];
  courses: Course[];
  reports: {
    id: string;
    reason: string;
    targetType: string;
    targetId: string;
    href: string | null;
    resolved: boolean;
    createdAt: string;
  }[];
};

export function AdminPage({ user }: { user: User }) {
  const [tab, setTab] = useState("resources"),
    [page, setPage] = useState(1),
    [invitesPage, setInvitesPage] = useState(1),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [secret, setSecret] = useState<{ label: string; value: string } | null>(
      null,
    ),
    [editing, setEditing] = useState<Resource | null>(null);
  const overview = useApi<Overview>("/admin/overview");
  const listing = useApi<
    Pick<TabData, "tab" | "pagination"> &
      Partial<Omit<TabData, "tab" | "pagination">>
  >(
    `/admin/list?tab=${tab}&page=${page}&limit=20${tab === "members" ? `&invitesPage=${invitesPage}` : ""}`,
  );
  async function run<T>(
    path: string,
    body?: unknown,
    method = "POST",
  ): Promise<T | undefined> {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const r = await mutate<T>(path, body, method);
      setSuccess("已保存");
      refresh();
      return r;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const summary = overview.data;
  const data =
    listing.data?.tab === tab &&
    listing.data.pagination.page === page &&
    (tab !== "members" || listing.data.invitesPagination?.page === invitesPage)
      ? {
          users: [],
          resources: [],
          invites: [],
          tokens: [],
          quotes: [],
          courses: [],
          reports: [],
          ...listing.data,
        }
      : null;
  function formValues(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    return Object.fromEntries(new FormData(e.currentTarget));
  }
  return (
    <>
      <PageTitle
        eyebrow="TAKE CARE OF OUR ROOM"
        title="一起照看这间书房。"
        description="整理内容、邀请同学，让这里始终值得回来。"
        action={
          <span className="badge">
            <Shield size={14} />
            管理员
          </span>
        }
      />
      {summary && (
        <div className="admin-summary">
          <div>
            <span>书房成员</span>
            <strong>{summary.counts.users}</strong>
          </div>
          <div>
            <span>内容记录</span>
            <strong>{summary.counts.resources}</strong>
          </div>
          <div>
            <span>附件容量</span>
            <strong>
              {sizeText(summary.storage.usedBytes)}
              <small> / {sizeText(summary.storage.quotaBytes)}</small>
            </strong>
          </div>
          <div>
            <span>磁盘可用</span>
            <strong>{sizeText(summary.storage.freeBytes)}</strong>
          </div>
        </div>
      )}
      <div className="tabs">
        {[
          ["resources", "内容管理"],
          ["members", "成员邀请"],
          ["imports", "Agent 导入"],
          ["ai", "智能功能"],
          ["courses", "共同课程"],
          ["quotes", "每日赠语"],
          ["reports", "反馈处理"],
        ].map(([k, v]) => (
          <button
            key={k}
            className={tab === k ? "selected" : ""}
            onClick={() => {
              setTab(k);
              setPage(1);
              setInvitesPage(1);
              setEditing(null);
              setSecret(null);
              setSuccess("");
              setError("");
            }}
          >
            {v}
            {k === "reports" && !!summary?.counts.unresolvedReports && (
              <span className="nav-dot" />
            )}
          </button>
        ))}
      </div>
      <ErrorBox message={listing.error || overview.error || error} />
      {success && (
        <p className="success" role="status">
          {success}
        </p>
      )}
      {listing.loading && !data ? (
        <Loading />
      ) : (
        data && (
          <>
            {tab === "resources" && (
              <>
                <div className="info-note">
                  <Database size={17} />
                  <p>
                    查看同学上传和工具导入的内容，可以修改介绍、整理标签，以及发布或下架内容。
                  </p>
                </div>
                {editing && (
                  <form
                    className="panel"
                    onSubmit={async (e) => {
                      const f = formValues(e);
                      const r = await run(
                        `/admin/resources/${editing.id}`,
                        {
                          ...f,
                          tags: String(f.tags)
                            .split(/[,，]/)
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                        "PATCH",
                      );
                      if (r) setEditing(null);
                    }}
                  >
                    <h2>编辑内容信息</h2>
                    <Field label="标题">
                      <input
                        name="title"
                        defaultValue={editing.title}
                        required
                        maxLength={200}
                      />
                    </Field>
                    <Field label="作者">
                      <input
                        name="author"
                        defaultValue={editing.author || ""}
                        maxLength={120}
                      />
                    </Field>
                    <Field label="介绍">
                      <textarea
                        name="description"
                        defaultValue={editing.description}
                        rows={4}
                        maxLength={5000}
                      />
                    </Field>
                    <Field label="来源">
                      <input
                        name="source"
                        defaultValue={editing.source || ""}
                        maxLength={500}
                      />
                    </Field>
                    <Field label="标签（用逗号分隔）">
                      <input
                        name="tags"
                        defaultValue={editing.tags.join(", ")}
                        maxLength={500}
                      />
                    </Field>
                    <div className="detail-actions">
                      <button className="button" disabled={busy}>
                        保存信息
                      </button>
                      <button
                        className="button secondary"
                        type="button"
                        onClick={() => setEditing(null)}
                      >
                        取消
                      </button>
                    </div>
                  </form>
                )}
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>内容</th>
                        <th>分类 / 格式</th>
                        <th>状态</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.resources.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <strong>{r.title}</strong>
                            <small>{r.author || "作者未注明"}</small>
                          </td>
                          <td>
                            {kinds[r.kind]}
                            <small>
                              {r.format.toUpperCase()} · {sizeText(r.fileSize)}
                            </small>
                          </td>
                          <td>
                            <span
                              className={`badge ${r.status === "PUBLISHED" ? "resolved" : ""}`}
                            >
                              {{
                                PUBLISHED: "已发布",
                                DRAFT: "草稿",
                                HIDDEN: "已下架",
                              }[r.status] || r.status}
                            </span>
                          </td>
                          <td>
                            <div className="table-actions">
                              <button
                                className="text-button"
                                onClick={() => setEditing(r)}
                              >
                                编辑
                              </button>
                              <button
                                className="text-button"
                                disabled={busy}
                                onClick={() =>
                                  run(
                                    `/admin/resources/${r.id}`,
                                    {
                                      status:
                                        r.status === "PUBLISHED"
                                          ? "HIDDEN"
                                          : "PUBLISHED",
                                    },
                                    "PATCH",
                                  )
                                }
                              >
                                {r.status === "PUBLISHED" ? (
                                  <>
                                    <EyeOff size={13} />
                                    下架
                                  </>
                                ) : (
                                  <>
                                    <Eye size={13} />
                                    发布
                                  </>
                                )}
                              </button>
                              {r.status === "PUBLISHED" && (
                                <Link href={`/resources/${r.id}`}>查看</Link>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!data.resources.length && <Empty title="还没有导入内容" />}
                </div>
              </>
            )}
            {tab === "members" && (
              <>
                <form
                  className="panel compact-form"
                  onSubmit={async (e) => {
                    const f = formValues(e);
                    const r = await run<{ code: string }>("/admin/invites", {
                      maxUses: Number(f.maxUses),
                      expiresInDays: Number(f.expiresInDays),
                    });
                    if (r)
                      setSecret({
                        label: "邀请码（请复制后交给同学）",
                        value: r.code,
                      });
                  }}
                >
                  <h2>邀请新同学</h2>
                  <div className="form-columns">
                    <Field label="可使用次数">
                      <input
                        type="number"
                        name="maxUses"
                        min={1}
                        max={100}
                        defaultValue={5}
                        required
                      />
                    </Field>
                    <Field label="有效天数">
                      <input
                        type="number"
                        name="expiresInDays"
                        min={1}
                        max={90}
                        defaultValue={7}
                        required
                      />
                    </Field>
                  </div>
                  <button className="button" disabled={busy}>
                    <Plus size={16} />
                    生成邀请码
                  </button>
                </form>
                <Secret secret={secret} />
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>成员</th>
                        <th>专业</th>
                        <th>身份</th>
                        <th>状态</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.users.map((u) => (
                        <tr key={u.id}>
                          <td>
                            <strong>{u.nickname}</strong>
                            <small>@{u.username}</small>
                          </td>
                          <td>{u.major || "未填写"}</td>
                          <td>{u.role === "ADMIN" ? "管理员" : "成员"}</td>
                          <td>
                            <button
                              disabled={busy || u.id === user.id}
                              className="text-button"
                              onClick={() =>
                                run(
                                  `/admin/users/${u.id}`,
                                  { disabled: !u.disabled },
                                  "PATCH",
                                )
                              }
                            >
                              {u.disabled ? "恢复账号" : "停用账号"}
                            </button>
                            {u.id === user.id && <small>当前账号</small>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <AdminPagination
                  label="成员"
                  pagination={data.pagination}
                  loading={listing.loading}
                  onPage={setPage}
                />
                <h3>邀请码使用情况</h3>
                <div className="simple-list">
                  {data.invites.map((i) => (
                    <div key={i.id}>
                      <span>
                        已使用 {i.uses} / {i.maxUses} 次
                      </span>
                      <span>到期：{dateText(i.expiresAt)}</span>
                    </div>
                  ))}
                </div>
                {data.invitesPagination && (
                  <AdminPagination
                    label="邀请码"
                    pagination={data.invitesPagination}
                    loading={listing.loading}
                    onPage={setInvitesPage}
                  />
                )}
              </>
            )}
            {tab === "ai" && data.ai && (
              <section className="panel">
                <h2>智能功能与今日用量</h2>
                {!data.ai.cloudProcessing && (
                  <p className="info-note">
                    本地维护模式：云端只使用预提取正文问答，不运行整理和图片识别。新增资料请通过本地导入工具维护。
                  </p>
                )}
                <p>
                  {data.ai.configured
                    ? `已接入 ${data.ai.model}`
                    : "尚未配置 API Key，仍可手动整理资料。"}
                </p>
                <p className="muted">
                  每日额度按北京时间刷新。Key 仅在服务器的 .env 中配置。
                </p>
                {data.ai.route && (
                  <div
                    className="panel"
                    style={{ margin: "14px 0", padding: "14px 16px" }}
                  >
                    <h3 style={{ marginBottom: 6 }}>AI 路由与本机反代开关</h3>
                    <p className="muted" style={{ marginBottom: 10 }}>
                      {data.ai.route.proxyConfigured
                        ? `已配置本机反代通道（${data.ai.route.proxyModel}）；优先模式下若 3.5 秒内未响应会自动退回官方 API（并冷却 60 秒）。`
                        : "服务器暂未配置 PROXY_AI_BASE_URL，当前仅走官方 API。"}
                      {data.ai.route.cooldownRemainingSec > 0 &&
                        `（反代当前处于退避冷却中：剩余 ${data.ai.route.cooldownRemainingSec} 秒）`}
                    </p>
                    <div className="row-actions" style={{ gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        disabled={busy}
                        className={
                          data.ai.route.mode === "PROXY_FIRST"
                            ? "button small"
                            : "button secondary small"
                        }
                        onClick={() =>
                          run(
                            "/admin/ai-route",
                            { mode: "PROXY_FIRST" },
                            "PUT",
                          )
                        }
                      >
                        优先走本机反代（不通自动退回 API）
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className={
                          data.ai.route.mode === "DIRECT_API"
                            ? "button small"
                            : "button secondary small"
                        }
                        onClick={() =>
                          run(
                            "/admin/ai-route",
                            { mode: "DIRECT_API" },
                            "PUT",
                          )
                        }
                      >
                        直接走官方 API（电脑关机时零等待）
                      </button>
                    </div>
                  </div>
                )}
                <div className="admin-summary">
                  <div>
                    <span>今日提问</span>
                    <strong>
                      {data.ai.usage.questions}
                      <small> / 200</small>
                    </strong>
                  </div>
                  <div>
                    <span>今日整理</span>
                    <strong>
                      {data.ai.usage.arrangements}
                      <small> / 100</small>
                    </strong>
                  </div>
                  <div>
                    <span>今日上传资料</span>
                    <strong>{data.ai.usage.uploads}</strong>
                  </div>
                  <div>
                    <span>记录的输入 / 输出 tokens</span>
                    <strong>
                      {data.ai.usage.inputTokens} / {data.ai.usage.outputTokens}
                    </strong>
                  </div>
                </div>
                <p>
                  等待整理 {data.ai.queue.pending} · 正在整理{" "}
                  {data.ai.queue.running} · 失败任务 {data.ai.queue.failed}
                </p>
                <button
                  className="button secondary small"
                  disabled={listing.loading}
                  onClick={() => listing.reload()}
                >
                  刷新状态
                </button>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>资料</th>
                        <th>整理状态</th>
                        <th>更新时间</th>
                        <th>处理</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.ai.jobs.map((job) => (
                        <tr key={job.id}>
                          <td>
                            <Link href={`/uploads/${job.resourceId}`}>
                              {job.title}
                            </Link>
                          </td>
                          <td>
                            {{
                              PENDING: "等待中",
                              RUNNING: "整理中",
                              DONE: "已完成",
                              FAILED: "失败",
                            }[job.status] || job.status}
                            <small>{job.error}</small>
                          </td>
                          <td>{dateText(job.updatedAt)}</td>
                          <td>
                            {job.retryAllowed && (
                              <button
                                className="text-button"
                                disabled={
                                  busy ||
                                  !data.ai?.configured ||
                                  !data.ai.cloudProcessing
                                }
                                onClick={() =>
                                  run(
                                    `/uploads/${job.resourceId}/arrange?retry=1`,
                                    {},
                                  )
                                }
                              >
                                重试整理
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!data.ai.jobs.length && <Empty title="还没有整理任务" />}
              </section>
            )}
            {tab === "imports" && (
              <>
                <div className="info-note">
                  <KeyRound size={19} />
                  <p>
                    给外部 agent 一个仅用于导入的令牌。令牌只显示一次；请保存在
                    agent 运行环境中，避免粘贴到公开对话或代码仓库。
                  </p>
                </div>
                <form
                  className="panel compact-form"
                  onSubmit={async (e) => {
                    const f = formValues(e);
                    const r = await run<{ token: string }>("/admin/tokens", {
                      label: f.label,
                    });
                    if (r)
                      setSecret({
                        label: "导入令牌（仅显示一次）",
                        value: r.token,
                      });
                  }}
                >
                  <Field label="令牌名称">
                    <input
                      name="label"
                      required
                      maxLength={80}
                      placeholder="例如：本地 Codex"
                    />
                  </Field>
                  <button className="button" disabled={busy}>
                    创建导入令牌
                  </button>
                </form>
                <Secret secret={secret} />
                <div className="code-panel">
                  <p>
                    在 agent 所在电脑设置 BOOKROOM_IMPORT_TOKEN 和
                    IMPORT_BASE_URL，然后运行：
                  </p>
                  <pre>
                    pnpm content:import --manifest ./manifest.json --dry-run
                    {`\n`}pnpm content:import --manifest ./manifest.json --apply
                    --publish
                  </pre>
                  <p>先检查，再导入。已发布任务重复执行不会重复发布。</p>
                </div>
                <div className="simple-list">
                  {data.tokens.map((t) => (
                    <div key={t.id}>
                      <span>
                        <strong>{t.label}</strong>
                        <small>{dateText(t.createdAt)}</small>
                      </span>
                      {t.revoked ? (
                        <span className="muted">已撤销</span>
                      ) : (
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() =>
                            run(`/admin/tokens/${t.id}`, undefined, "DELETE")
                          }
                        >
                          撤销令牌
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
            {tab === "courses" && (
              <>
                <form
                  className="panel compact-form"
                  onSubmit={async (e) => {
                    const f = formValues(e);
                    await run("/admin/courses", f);
                  }}
                >
                  <h2>添加共同课程</h2>
                  <Field label="课程名称">
                    <input
                      name="name"
                      required
                      maxLength={80}
                      placeholder="例如：高等数学"
                    />
                  </Field>
                  <Field
                    label="课程标识"
                    hint="使用小写英文字母、数字和短横线，供导入清单关联课程。"
                  >
                    <input
                      name="slug"
                      required
                      pattern="[a-z0-9-]+"
                      maxLength={80}
                      placeholder="advanced-mathematics"
                    />
                  </Field>
                  <Field label="课程介绍">
                    <textarea name="description" maxLength={1000} rows={3} />
                  </Field>
                  <button className="button" disabled={busy}>
                    添加课程
                  </button>
                </form>
                <div className="simple-list">
                  {data.courses.map((c) => (
                    <div key={c.id}>
                      <span>
                        <strong>{c.name}</strong>
                        <small>{c.slug}</small>
                      </span>
                      <Link href={`/library?courseId=${c.id}`}>
                        {c.resourceCount} 份资料
                      </Link>
                    </div>
                  ))}
                </div>
              </>
            )}
            {tab === "quotes" && (
              <>
                <form
                  className="panel compact-form"
                  onSubmit={async (e) => {
                    const f = formValues(e);
                    await run("/admin/quotes", f);
                  }}
                >
                  <h2>安排一句赠语</h2>
                  <Field label="赠语文字">
                    <textarea name="text" required maxLength={1000} rows={3} />
                  </Field>
                  <div className="form-columns">
                    <Field label="作者">
                      <input name="author" required maxLength={120} />
                    </Field>
                    <Field label="展示日期（北京时间）">
                      <input
                        type="date"
                        name="date"
                        required
                        defaultValue={today()}
                      />
                    </Field>
                  </div>
                  <Field label="出处（可选）">
                    <input name="source" maxLength={300} />
                  </Field>
                  <p className="muted">同一日期再次保存，将替换当天安排。</p>
                  <button className="button" disabled={busy}>
                    保存排期
                  </button>
                </form>
                <div className="simple-list quote-list">
                  {data.quotes.map((q) => (
                    <div key={q.id}>
                      <span>
                        <strong>{q.date}</strong>
                        <p>{q.text}</p>
                        <small>
                          {q.author}
                          {q.source ? ` · ${q.source}` : ""}
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
            {tab === "reports" && (
              <div className="report-list">
                {data.reports.length ? (
                  data.reports.map((r) => (
                    <section className="panel" key={r.id}>
                      <div className="inline-meta">
                        <span className="badge">
                          {r.resolved ? "已处理" : "待处理"}
                        </span>
                        <span>{r.targetType}</span>
                        <span>{dateText(r.createdAt)}</span>
                      </div>
                      <p>{r.reason}</p>
                      <div className="detail-actions">
                        {r.targetType !== "COMMENT" && (
                          <Link
                            className="button secondary small"
                            href={`/${r.targetType === "RESOURCE" ? "resources" : "topics"}/${r.targetId}`}
                          >
                            查看内容
                          </Link>
                        )}
                        {!r.resolved && (
                          <>
                            <button
                              disabled={busy}
                              className="button secondary small"
                              onClick={() => {
                                if (r.targetType === "RESOURCE")
                                  run(
                                    `/admin/resources/${r.targetId}`,
                                    { status: "HIDDEN" },
                                    "PATCH",
                                  );
                                else if (r.targetType === "TOPIC")
                                  run(
                                    `/admin/topics/${r.targetId}`,
                                    { hidden: true },
                                    "PATCH",
                                  );
                                else
                                  run(
                                    `/comments/${r.targetId}`,
                                    undefined,
                                    "DELETE",
                                  );
                              }}
                            >
                              隐藏相关内容
                            </button>
                            <button
                              disabled={busy}
                              className="button small"
                              onClick={() =>
                                run(
                                  `/admin/reports/${r.id}`,
                                  { resolved: true },
                                  "PATCH",
                                )
                              }
                            >
                              <Check size={14} />
                              标记已处理
                            </button>
                          </>
                        )}
                      </div>
                    </section>
                  ))
                ) : (
                  <Empty title="暂时没有需要处理的反馈" />
                )}
              </div>
            )}
            {tab !== "members" && (
              <AdminPagination
                pagination={data.pagination}
                loading={listing.loading}
                onPage={(next) => {
                  setEditing(null);
                  setPage(next);
                }}
              />
            )}
          </>
        )
      )}
    </>
  );
}
function AdminPagination({
  pagination,
  loading,
  onPage,
  label = "记录",
}: {
  pagination: Pagination;
  loading: boolean;
  onPage: (page: number) => void;
  label?: string;
}) {
  return (
    <nav className="detail-actions" aria-label={`${label}分页`}>
      <button
        className="button secondary small"
        disabled={loading || pagination.page <= 1}
        onClick={() => onPage(pagination.page - 1)}
      >
        上一页
      </button>
      <span className="muted">
        {label} · 第 {pagination.page} / {pagination.pages} 页 · 共{" "}
        {pagination.total} 条
      </span>
      <button
        className="button secondary small"
        disabled={loading || pagination.page >= pagination.pages}
        onClick={() => onPage(pagination.page + 1)}
      >
        下一页
      </button>
    </nav>
  );
}
function Secret({
  secret,
}: {
  secret: { label: string; value: string } | null;
}) {
  const [copied, setCopied] = useState(false);
  if (!secret) return null;
  return (
    <div className="secret-panel">
      <strong>{secret.label}</strong>
      <code>{secret.value}</code>
      <button
        className="button secondary small"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(secret.value);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        <Copy size={13} />
        {copied ? "已复制" : "复制"}
      </button>
    </div>
  );
}
