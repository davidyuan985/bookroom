"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  BookOpen,
  CalendarDays,
  Check,
  LockKeyhole,
  LogOut,
  Bookmark,
  Shield,
  Leaf,
  Users,
  HeartHandshake,
  ImagePlus,
  X,
} from "lucide-react";
import { clearApiCache, useApi, mutate, refresh } from "@/lib/api";
import { CAU_MAJORS } from "@/lib/cau-catalog";
import {
  User,
  CheckIn,
  Topic,
  checkTypes,
  today,
  dateText,
} from "@/lib/models";
import {
  PageTitle,
  SectionTitle,
  Avatar,
  TopicRow,
  ErrorBox,
  Empty,
  Field,
  Loading,
} from "../ui";

export function CheckinsPage({ user }: { user: User }) {
  const mine = useApi<{ items: CheckIn[] }>("/checkins?mine=1"),
    others = useApi<{ items: CheckIn[] }>("/checkins"),
    [content, setContent] = useState(""),
    [type, setType] = useState("READING"),
    [visibility, setVisibility] = useState("MEMBERS"),
    [minutes, setMinutes] = useState(""),
    [images, setImages] = useState<{ key: string; url: string }[]>([]),
    [uploadingImg, setUploadingImg] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false);
  const date = today(),
    existing = mine.data?.items.find((c) => c.date === date);
  useEffect(() => {
    if (existing) {
      setContent(existing.content);
      setType(existing.type);
      setVisibility(existing.visibility);
      setMinutes(existing.minutes?.toString() || "");
      setImages(
        (existing.imageKeys ?? []).map((key, idx) => ({
          key,
          url: `/api/checkins/${existing.id}/image/${idx}`,
        })),
      );
    }
  }, [existing?.id]); // Initialize only when today's record arrives.
  const days = new Date(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)),
      0,
    ).getDate(),
    offset = (new Date(`${date.slice(0, 7)}-01T00:00:00Z`).getUTCDay() + 6) % 7,
    dates = new Set(mine.data?.items.map((c) => c.date) || []),
    monthCount = [...dates].filter((d) =>
      d.startsWith(date.slice(0, 7)),
    ).length;
  async function handlePickImages(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const slots = Math.max(0, 3 - images.length);
    if (!slots) {
      setError("最多可附带 3 张图片");
      return;
    }
    setUploadingImg(true);
    setError("");
    try {
      const uploaded: { key: string; url: string }[] = [];
      for (const file of files.slice(0, slots)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/checkins/image", {
          method: "POST",
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "图片上传失败");
        uploaded.push({
          key: data.key,
          url: URL.createObjectURL(file),
        });
      }
      setImages((prev) => [...prev, ...uploaded].slice(0, 3));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingImg(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await mutate("/checkins", {
        content,
        type,
        visibility,
        ...(minutes ? { minutes: Number(minutes) } : {}),
        imageKeys: images.map((img) => img.key),
      });
      setSuccess("今日记录已保存");
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="A LITTLE PROGRESS, EVERY DAY"
        title="今天，也向前走了一点。"
        description="不必和别人比较。记下自己的节奏，就已经很好。"
      />
      <div className="checkins-layout">
        <div>
          <form className="panel" onSubmit={submit}>
            <div className="section-title">
              <h2>{existing ? "补充今天的记录" : "给今天留一笔"}</h2>
              <span className="badge">{dateText(date)}</span>
            </div>
            <div className="form-columns">
              <Field label="记录类型">
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  {Object.entries(checkTypes).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="投入时间（分钟，可选）">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  placeholder="比如 30"
                />
              </Field>
            </div>
            <Field label="今天的记录">
              <textarea
                required
                maxLength={3000}
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="读了哪一章？解决了什么问题？有什么想留给明天的自己？"
              />
            </Field>
            <Field label={`附图分享（可选，最多 3 张，当前 ${images.length}/3）`}>
              <div className="checkin-images-picker">
                {images.map((img, idx) => (
                  <div key={img.key} className="checkin-image-thumb">
                    <img src={img.url} alt={`打卡附图 ${idx + 1}`} />
                    <button
                      type="button"
                      className="checkin-image-remove"
                      aria-label="移除图片"
                      onClick={() =>
                        setImages((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                {images.length < 3 && (
                  <label className="checkin-image-add">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={uploadingImg || busy}
                      onChange={handlePickImages}
                    />
                    <ImagePlus size={18} />
                    <span>{uploadingImg ? "上传中…" : "添加图片"}</span>
                  </label>
                )}
              </div>
            </Field>
            <div className="form-columns">
              <Field label="可见范围">
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                >
                  <option value="MEMBERS">书房成员可见</option>
                  <option value="PRIVATE">仅自己可见</option>
                </select>
              </Field>
              <div className="checkin-submit">
                <button className="button" disabled={busy}>
                  <Check size={16} />
                  {busy ? "保存中…" : "保存今日记录"}
                </button>
              </div>
            </div>
            <ErrorBox message={error} />
            {success && (
              <p className="success" role="status">
                {success}
              </p>
            )}
          </form>
          <section className="checkin-history">
            <SectionTitle title="我的足迹" />
            <ErrorBox message={mine.error} />
            {mine.loading ? (
              <Loading />
            ) : mine.data?.items.length ? (
              mine.data.items
                .slice(0, 14)
                .map((c) => <CheckinRow key={c.id} item={c} />)
            ) : (
              <Empty title="从今天开始，慢慢积累" />
            )}
          </section>
        </div>
        <aside>
          <section className="side-card calendar-card">
            <div className="section-title">
              <h2>{Number(date.slice(5, 7))} 月的足迹</h2>
              <CalendarDays size={18} />
            </div>
            <div className="calendar-grid">
              {["一", "二", "三", "四", "五", "六", "日"].map((d) => (
                <span className="weekday" key={d}>
                  {d}
                </span>
              ))}
              {Array.from({ length: offset }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const d = `${date.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`;
                return (
                  <span
                    key={d}
                    className={`${dates.has(d) ? "recorded" : ""} ${d === date ? "today" : ""}`}
                    title={dates.has(d) ? `${d} 已记录` : d}
                  >
                    {i + 1}
                  </span>
                );
              })}
            </div>
            <p>
              <strong>{monthCount}</strong> 天，在这个月留下了收获。
            </p>
            <p className="muted">所有日期均按北京时间记录。</p>
          </section>
          <section className="side-card">
            <SectionTitle title="同行的同学" />
            <ErrorBox message={others.error} />
            {others.data?.items
              .filter(
                (c) => c.user.id !== user.id && c.visibility === "MEMBERS",
              )
              .slice(0, 5)
              .map((c) => (
                <CheckinRow key={c.id} item={c} compact canCheer />
              ))}
            {!others.data?.items.some((c) => c.user.id !== user.id) && (
              <p className="muted">同学的公开记录，会出现在这里。</p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
function CheckinRow({
  item: c,
  compact = false,
  canCheer = false,
}: {
  item: CheckIn;
  compact?: boolean;
  canCheer?: boolean;
}) {
  const [cheered, setCheered] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState("");
  return (
    <article className={`checkin-row ${compact ? "compact" : ""}`}>
      <div className="inline-meta">
        {compact ? (
          <>
            <Link href={`/users/${c.user.id}`} className="checkin-user-link">
              <Avatar name={c.user.nickname} small />
              <strong>{c.user.nickname}</strong>
            </Link>
            {canCheer && (
              <button
                type="button"
                className="cheer-inline-btn"
                onClick={async () => {
                  try {
                    const res = await mutate<{ alreadySent?: boolean }>(
                      `/users/${c.user.id}/encourage`,
                      {},
                    );
                    setCheered(res.alreadySent ? "已加油" : "已加油 ✨");
                  } catch {
                    // ignore
                  }
                }}
              >
                <HeartHandshake size={12} />
                {cheered || "加油"}
              </button>
            )}
          </>
        ) : (
          <>
            <span className="badge">{checkTypes[c.type]}</span>
            <strong>{dateText(c.date)}</strong>
          </>
        )}
        <span>{c.minutes ? `${c.minutes} 分钟` : ""}</span>
        {c.visibility === "PRIVATE" && (
          <span className="private-label">
            <LockKeyhole size={12} />
            仅自己
          </span>
        )}
      </div>
      <p>{c.content}</p>
      {Boolean(c.imageKeys?.length) && (
        <div className={`checkin-images-grid ${compact ? "compact" : ""}`}>
          {c.imageKeys!.map((k, idx) => {
            const url = `/api/checkins/${c.id}/image/${idx}`;
            return (
              <button
                key={k}
                type="button"
                className="checkin-image-item"
                onClick={() => setLightboxUrl(url)}
              >
                <img src={url} alt={`打卡附图 ${idx + 1}`} loading="lazy" />
              </button>
            );
          })}
        </div>
      )}
      {lightboxUrl && (
        <div
          className="checkin-lightbox"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl("")}
        >
          <img src={lightboxUrl} alt="打卡附图大图预览" />
        </div>
      )}
    </article>
  );
}

export function ProfilePage({ user }: { user: User }) {
  const [editing, setEditing] = useState(false),
    [changingPassword, setChangingPassword] = useState(false),
    [error, setError] = useState(""),
    [passwordError, setPasswordError] = useState(""),
    [passwordSuccess, setPasswordSuccess] = useState(""),
    [avatarBusy, setAvatarBusy] = useState(false),
    [avatarError, setAvatarError] = useState(""),
    [busy, setBusy] = useState(false),
    [passwordBusy, setPasswordBusy] = useState(false),
    [majorChoice, setMajorChoice] = useState<string>(() =>
      !user.major
        ? ""
        : CAU_MAJORS.some((m) => m.major === user.major)
          ? user.major
          : "__CUSTOM__",
    ),
    [customMajor, setCustomMajor] = useState<string>(() =>
      user.major && !CAU_MAJORS.some((m) => m.major === user.major)
        ? user.major
        : "",
    ),
    avatarInputRef = useRef<HTMLInputElement>(null);
  const topics = useApi<{ items: Topic[] }>("/topics");
  const notesApi = useApi<{
    items: {
      id: string;
      courseId: string;
      courseName: string;
      title: string;
      kind: string;
      content: string;
      createdAt: string;
    }[];
  }>("/notebook/notes");
  const aiQuota = useApi<{ used: number; limit: number; remaining: number }>(
    "/me/ai-quota",
  );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await mutate(
        "/me",
        Object.fromEntries(new FormData(e.currentTarget)),
        "PATCH",
      );
      setEditing(false);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function savePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");
    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    const currentPassword = String(formData.get("currentPassword") || "");
    const newPassword = String(formData.get("newPassword") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");
    if (newPassword !== confirmPassword) {
      setPasswordError("两次输入的新密码不一致");
      return;
    }
    setPasswordBusy(true);
    try {
      await mutate("/me/password", { currentPassword, newPassword });
      formEl.reset();
      setPasswordSuccess("密码已更新，其他设备登录已失效");
    } catch (e) {
      setPasswordError((e as Error).message);
    } finally {
      setPasswordBusy(false);
    }
  }
  async function uploadAvatarFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarBusy(true);
    setAvatarError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/me/avatar", {
        method: "POST",
        body: form,
        cache: "no-store",
      });
      if (!response.ok) {
        const data = await response
          .json()
          .catch(() => ({ error: `上传失败 (${response.status})` }));
        throw new Error(data.error || "头像上传失败");
      }
      refresh();
    } catch (e) {
      setAvatarError((e as Error).message);
    } finally {
      setAvatarBusy(false);
    }
  }
  async function resetAvatar() {
    setAvatarBusy(true);
    setAvatarError("");
    try {
      await mutate("/me/avatar", undefined, "DELETE");
      refresh();
    } catch (e) {
      setAvatarError((e as Error).message);
    } finally {
      setAvatarBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="YOUR CORNER OF THE ROOM"
        title="我的一角。"
        description="把读过的、想过的、坚持过的，慢慢积攒起来。"
      />
      <section className="profile-panel panel">
        <Avatar
          name={user.nickname}
          userId={user.id}
          avatarUpdatedAt={user.avatarUpdatedAt}
        />
        <div>
          <h2>{user.nickname}</h2>
          <p className="muted">
            @{user.username}
            {user.major ? ` · ${user.major}` : ""}
            {user.year ? ` · ${user.year}` : ""}
          </p>
          <p>{user.bio || "还没有写下个人简介。"}</p>
          {aiQuota.data && (
            <p className="muted">
              今日 AI 伴读余量：
              <strong>
                {aiQuota.data.remaining}/{aiQuota.data.limit}
              </strong>{" "}
              次
            </p>
          )}
          <div className="avatar-actions">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={uploadAvatarFile}
            />
            <button
              type="button"
              className="button secondary small-button"
              disabled={avatarBusy}
              onClick={() => avatarInputRef.current?.click()}
            >
              {avatarBusy ? "上传中…" : "更换头像"}
            </button>
            {user.avatarUpdatedAt && (
              <button
                type="button"
                className="button secondary small-button"
                disabled={avatarBusy}
                onClick={resetAvatar}
              >
                恢复默认
              </button>
            )}
          </div>
          <ErrorBox message={avatarError} />
        </div>
        <div className="profile-actions">
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setEditing(!editing);
              setChangingPassword(false);
            }}
          >
            {editing ? "取消编辑" : "编辑资料"}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setChangingPassword(!changingPassword);
              setEditing(false);
              setPasswordError("");
              setPasswordSuccess("");
            }}
          >
            {changingPassword ? "取消改密" : "修改密码"}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={async () => {
              try {
                await mutate("/auth/logout");
                clearApiCache();
                refresh();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <LogOut size={15} />
            退出登录
          </button>
        </div>
      </section>
      {changingPassword && (
        <form className="panel profile-form" onSubmit={savePassword}>
          <div className="form-columns">
            <Field label="当前密码">
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                required
                maxLength={128}
              />
            </Field>
            <Field label="新密码（至少 10 位）">
              <input
                type="password"
                name="newPassword"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
              />
            </Field>
          </div>
          <Field label="确认新密码">
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              required
              minLength={10}
              maxLength={128}
            />
          </Field>
          <ErrorBox message={passwordError} />
          {passwordSuccess && (
            <p className="success-note" role="status">
              <Check size={15} /> {passwordSuccess}
            </p>
          )}
          <button className="button" disabled={passwordBusy}>
            {passwordBusy ? "保存中…" : "更新密码"}
          </button>
        </form>
      )}
      {editing && (
        <form className="panel profile-form" onSubmit={save}>
          <div className="form-columns">
            <Field label="昵称">
              <input
                name="nickname"
                defaultValue={user.nickname}
                required
                maxLength={30}
              />
            </Field>
            <Field label="专业（可选，填选后自动推荐本专业课程与资料）">
              <input
                type="hidden"
                name="major"
                value={
                  majorChoice === "__CUSTOM__"
                    ? customMajor.trim()
                    : majorChoice
                }
              />
              <select
                aria-label="选择专业"
                value={majorChoice}
                onChange={(e) => {
                  const val = e.target.value;
                  setMajorChoice(val);
                }}
              >
                <option value="">暂不设置</option>
                {CAU_MAJORS.map((m) => (
                  <option key={m.major} value={m.major}>
                    {m.college} · {m.major}
                  </option>
                ))}
                <option value="__CUSTOM__">自定义专业…</option>
              </select>
              {majorChoice === "__CUSTOM__" && (
                <input
                  style={{ marginTop: 8 }}
                  aria-label="自定义专业名称"
                  placeholder="输入你的专业名称，如：农业工程 / 生物育种科学"
                  value={customMajor}
                  onChange={(e) => setCustomMajor(e.target.value)}
                  maxLength={80}
                />
              )}
            </Field>
          </div>
          <Field label="年级（可选）">
            <input name="year" defaultValue={user.year || ""} maxLength={40} />
          </Field>
          <Field label="个人简介">
            <textarea
              name="bio"
              rows={3}
              defaultValue={user.bio || ""}
              maxLength={500}
            />
          </Field>
          <ErrorBox message={error} />
          <button className="button" disabled={busy}>
            保存资料
          </button>
        </form>
      )}
      <div className="profile-shortcuts">
        <Link href="/library?bookmarked=1">
          <Bookmark size={23} />
          <strong>我的收藏</strong>
          <span>值得再读一次的内容</span>
        </Link>
        <Link href="/checkins">
          <Leaf size={23} />
          <strong>成长记录</strong>
          <span>看看自己的每一步</span>
        </Link>
        <Link href="/users">
          <Users size={23} />
          <strong>同学与轨迹</strong>
          <span>查看他人打卡并加油</span>
        </Link>
        <Link href="/courses">
          <BookOpen size={23} />
          <strong>关注课程</strong>
          <span>找到一起学习的同学</span>
        </Link>
        {user.role === "ADMIN" && (
          <Link href="/admin">
            <Shield size={23} />
            <strong>管理书房</strong>
            <span>维护内容与社区</span>
          </Link>
        )}
      </div>
      <section>
        <SectionTitle
          title="我的 Notebook 课程笔记"
          href="/notebook"
          link="前往伴读"
        />
        {notesApi.data?.items.length ? (
          <div className="notebook-notes-list">
            {notesApi.data.items.slice(0, 10).map((n) => (
              <article key={n.id} className="notebook-saved-note panel">
                <div className="notebook-saved-note-head">
                  <div>
                    <span className="badge">{n.courseName}</span>
                    <strong>{n.title}</strong>
                  </div>
                  <div className="row-actions" style={{ gap: 8 }}>
                    <Link
                      href={`/notebook?courseId=${n.courseId}`}
                      className="text-button"
                    >
                      去伴读
                    </Link>
                    <button
                      type="button"
                      className="text-button danger-text"
                      onClick={async () => {
                        await mutate(`/notebook/notes/${n.id}`, undefined, "DELETE");
                        refresh();
                      }}
                    >
                      删除
                    </button>
                  </div>
                </div>
                <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>
                  {n.content.slice(0, 140)}
                  {n.content.length > 140 ? "…" : ""}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <Empty title="在 Notebook 伴读中保存的框架、小测与错题会显示在这里" />
        )}
      </section>
      <section>
        <SectionTitle title="我发起的交流" href="/publish" link="新话题" />
        <ErrorBox message={topics.error} />
        <div className="topic-list">
          {topics.data?.items.some((t) => t.author.id === user.id) ? (
            topics.data.items
              .filter((t) => t.author.id === user.id)
              .map((t) => <TopicRow key={t.id} topic={t} />)
          ) : (
            <Empty title="从一个想法开始分享" />
          )}
        </div>
      </section>
    </>
  );
}
