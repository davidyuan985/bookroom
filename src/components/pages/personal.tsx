"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  BookOpen,
  CalendarDays,
  Check,
  LockKeyhole,
  Bookmark,
  Shield,
  Leaf,
} from "lucide-react";
import { useApi, mutate, refresh } from "@/lib/api";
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
                <CheckinRow key={c.id} item={c} compact />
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
}: {
  item: CheckIn;
  compact?: boolean;
}) {
  return (
    <article className={`checkin-row ${compact ? "compact" : ""}`}>
      <div className="inline-meta">
        {compact ? (
          <>
            <Avatar name={c.user.nickname} small />
            <strong>{c.user.nickname}</strong>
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
    </article>
  );
}

export function ProfilePage({ user }: { user: User }) {
  const [editing, setEditing] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const topics = useApi<{ items: Topic[] }>("/topics");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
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
  return (
    <>
      <PageTitle
        eyebrow="YOUR CORNER OF THE ROOM"
        title="我的一角。"
        description="把读过的、想过的、坚持过的，慢慢积攒起来。"
      />
      <section className="profile-panel panel">
        <Avatar name={user.nickname} />
        <div>
          <h2>{user.nickname}</h2>
          <p className="muted">
            @{user.username}
            {user.major ? ` · ${user.major}` : ""}
            {user.year ? ` · ${user.year}` : ""}
          </p>
          <p>{user.bio || "还没有写下个人简介。"}</p>
        </div>
        <button
          className="button secondary"
          onClick={() => setEditing(!editing)}
        >
          {editing ? "取消编辑" : "编辑资料"}
        </button>
      </section>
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
            <Field label="专业（可选）">
              <input
                name="major"
                defaultValue={user.major || ""}
                maxLength={80}
              />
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
