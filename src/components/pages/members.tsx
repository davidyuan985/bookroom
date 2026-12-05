"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Flame,
  HeartHandshake,
  MessageCircle,
  Sparkles,
  Users,
} from "lucide-react";
import { mutate, useApi } from "@/lib/api";
import {
  checkTypes,
  dateText,
  type MemberTrajectory,
  today,
  type User,
  type UserDirectoryItem,
} from "@/lib/models";
import { CourseIcon } from "../file-badge";
import {
  Avatar,
  Empty,
  ErrorBox,
  Loading,
  PageTitle,
  ResourceCard,
  SearchBox,
  SectionTitle,
  TopicRow,
} from "../ui";

export function MembersPage({ user }: { user: User }) {
  const [q, setQ] = useState("");
  const [cheered, setCheered] = useState<Record<string, string>>({});
  const [cheerErr, setCheerErr] = useState("");
  const [busyId, setBusyId] = useState("");

  const directory = useApi<{ items: UserDirectoryItem[] }>(
    `/users/directory?q=${encodeURIComponent(q.trim())}`,
  );

  async function sendCheer(targetId: string) {
    if (busyId || targetId === user.id) return;
    setBusyId(targetId);
    setCheerErr("");
    try {
      const res = await mutate<{ ok: boolean; alreadySent?: boolean }>(
        `/users/${targetId}/encourage`,
        {},
      );
      setCheered((prev) => ({
        ...prev,
        [targetId]: res.alreadySent ? "刚刚已加油" : "已送出加油 ✨",
      }));
    } catch (e) {
      setCheerErr((e as Error).message);
    } finally {
      setBusyId("");
    }
  }

  return (
    <>
      <PageTitle
        eyebrow="CLASSMATES & TRAJECTORIES"
        title="书房同学与学习轨迹"
        description="看看大家的今日打卡与学习足迹，给同路人点个加油，或直接 @Ta 交流讨论。"
        action={
          <Link href="/checkins" className="button">
            <CalendarDays size={16} />
            记录我的今天
          </Link>
        }
      />

      <SearchBox
        value={q}
        onChange={setQ}
        placeholder="搜索同学昵称、账号或专业…"
      />

      <ErrorBox message={directory.error || cheerErr} />

      {directory.loading && !directory.data ? (
        <Loading />
      ) : directory.data?.items.length ? (
        <div className="members-grid">
          {directory.data.items.map((m) => {
            const isMe = m.id === user.id;
            return (
              <article key={m.id} className="member-card">
                <Link href={`/users/${m.id}`} className="member-card-head">
                  <Avatar
                    name={m.nickname}
                    userId={m.id}
                    avatarUpdatedAt={m.avatarUpdatedAt}
                  />
                  <div className="member-card-meta">
                    <div className="member-name-row">
                      <strong>{m.nickname}</strong>
                      {isMe && <span className="badge">我</span>}
                      {m.todayCheckIn && (
                        <span className="badge member-today-badge">
                          <Check size={11} /> 今日已打卡
                        </span>
                      )}
                    </div>
                    <small className="muted">
                      @{m.username}
                      {m.major ? ` · ${m.major}` : ""}
                      {m.year ? ` · ${m.year}` : ""}
                    </small>
                  </div>
                </Link>

                {m.todayCheckIn ? (
                  <div className="member-today-snippet">
                    <span className="badge">
                      {checkTypes[m.todayCheckIn.type] || "学习"}
                    </span>
                    <p>{m.todayCheckIn.content}</p>
                  </div>
                ) : (
                  <p className="member-bio-muted muted">
                    {m.bio || "今天还没有公开打卡记录。"}
                  </p>
                )}

                <div className="member-card-stats muted">
                  <span>公开打卡 {m.publicCheckInCount ?? 0} 次</span>
                  <span>关注课程 {m.followedCount ?? 0} 门</span>
                </div>

                <div className="member-card-actions">
                  <Link
                    href={`/users/${m.id}`}
                    className="button secondary small"
                  >
                    查看轨迹
                    <ArrowUpRight size={14} />
                  </Link>
                  {!isMe && (
                    <>
                      <button
                        type="button"
                        className="button secondary small cheer-btn"
                        disabled={busyId === m.id}
                        onClick={() => void sendCheer(m.id)}
                      >
                        <HeartHandshake size={14} />
                        {cheered[m.id] || "加油"}
                      </button>
                      <Link
                        href={`/publish?mention=${encodeURIComponent(m.username)}`}
                        className="button secondary small"
                      >
                        <MessageCircle size={14} />
                        @Ta
                      </Link>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty title="没有找到符合条件的同学" />
      )}
    </>
  );
}

export function MemberDetailPage({ id, user }: { id: string; user: User }) {
  const dataApi = useApi<MemberTrajectory>(`/users/${id}`);
  const [cheerMsg, setCheerMsg] = useState("");
  const [cheerStatus, setCheerStatus] = useState("");
  const [cheerError, setCheerError] = useState("");
  const [busy, setBusy] = useState(false);

  if (dataApi.loading && !dataApi.data) return <Loading />;
  if (!dataApi.data) {
    return <ErrorBox message={dataApi.error || "该成员信息不可见或不存在"} />;
  }

  const {
    member,
    stats,
    followedCourses,
    recentCheckIns,
    recentResources,
    recentTopics,
  } = dataApi.data;
  const isMe = member.id === user.id;

  const date = today();
  const days = new Date(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)),
    0,
  ).getDate();
  const offset =
    (new Date(`${date.slice(0, 7)}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const dates = new Set(recentCheckIns.map((c) => c.date));
  const monthCount = [...dates].filter((d) =>
    d.startsWith(date.slice(0, 7)),
  ).length;

  async function handleCheer() {
    if (busy || isMe) return;
    setBusy(true);
    setCheerError("");
    setCheerStatus("");
    try {
      const res = await mutate<{ ok: boolean; alreadySent?: boolean }>(
        `/users/${member.id}/encourage`,
        cheerMsg.trim() ? { message: cheerMsg.trim() } : {},
      );
      setCheerMsg("");
      setCheerStatus(
        res.alreadySent
          ? "10 分钟内已经给 Ta 加过油啦，过会儿再来～"
          : `已向 ${member.nickname} 发送加油鼓励 ✨`,
      );
    } catch (e) {
      setCheerError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link href="/users" className="back-link">
        <Users size={14} /> 同学与轨迹 / {member.nickname}
      </Link>

      <section className="panel member-hero">
        <div className="member-hero-top">
          <Avatar
            name={member.nickname}
            userId={member.id}
            avatarUpdatedAt={member.avatarUpdatedAt}
          />
          <div className="member-hero-info">
            <div className="member-name-row">
              <h1>{member.nickname}</h1>
              {member.role === "ADMIN" && <span className="badge">管理员</span>}
              {stats.checkedIn && (
                <span className="badge member-today-badge">
                  <Check size={12} /> 今日已打卡
                </span>
              )}
            </div>
            <p className="muted">
              @{member.username}
              {member.major ? ` · ${member.major}` : ""}
              {member.year ? ` · ${member.year}` : ""}
            </p>
            <p className="member-bio-text">
              {member.bio || "这位同学还没有写个人简介，先看看 Ta 的学习轨迹吧。"}
            </p>
          </div>
          {!isMe ? (
            <div className="member-hero-actions">
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => void handleCheer()}
              >
                <HeartHandshake size={16} />
                {busy ? "发送中…" : "给 Ta 加油"}
              </button>
              <Link
                href={`/publish?mention=${encodeURIComponent(member.username)}`}
                className="button secondary"
              >
                <MessageCircle size={16} />
                @Ta 发起话题
              </Link>
            </div>
          ) : (
            <Link href="/checkins" className="button secondary">
              <CalendarDays size={16} />
              去记录今天
            </Link>
          )}
        </div>

        {!isMe && (
          <form
            className="member-cheer-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleCheer();
            }}
          >
            <input
              maxLength={120}
              value={cheerMsg}
              onChange={(e) => setCheerMsg(e.target.value)}
              placeholder={`顺便给 ${member.nickname} 留一句鼓励的话（选填）…`}
            />
            <button type="submit" className="button secondary small" disabled={busy}>
              <Sparkles size={14} />
              附言发送
            </button>
          </form>
        )}

        {cheerStatus && (
          <p className="success" role="status">
            {cheerStatus}
          </p>
        )}
        <ErrorBox message={cheerError} />

        <div className="member-stats-bar">
          <div>
            <strong>
              <Flame size={16} /> {stats.streak} 天
            </strong>
            <span>当前连续打卡</span>
          </div>
          <div>
            <strong>{stats.totalDays} 天</strong>
            <span>累计打卡天数</span>
          </div>
          <div>
            <strong>{stats.totalMinutes} 分钟</strong>
            <span>近期公开学习时长</span>
          </div>
          <div>
            <strong>{stats.followedCoursesCount} 门</strong>
            <span>关注课程</span>
          </div>
          <div>
            <strong>{stats.publishedResourcesCount} 份</strong>
            <span>公开分享资料</span>
          </div>
        </div>
      </section>

      <div className="checkins-layout">
        <div>
          <section className="checkin-history">
            <SectionTitle title={`${member.nickname} 的打卡足迹`} />
            {recentCheckIns.length ? (
              recentCheckIns.map((c) => (
                <article key={c.id} className="checkin-row">
                  <div className="inline-meta">
                    <span className="badge">{checkTypes[c.type] || "学习"}</span>
                    <strong>{dateText(c.date)}</strong>
                    <span>{c.minutes ? `${c.minutes} 分钟` : ""}</span>
                  </div>
                  <p>{c.content}</p>
                </article>
              ))
            ) : (
              <Empty title="暂无公开打卡记录">
                Ta 还没有公开的每日打卡记录，可以在右侧关注或 @Ta 交流。
              </Empty>
            )}
          </section>
        </div>

        <aside>
          <section className="side-card calendar-card">
            <div className="section-title">
              <h2>{Number(date.slice(5, 7))} 月打卡日历</h2>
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
                    title={dates.has(d) ? `${d} 已打卡` : d}
                  >
                    {i + 1}
                  </span>
                );
              })}
            </div>
            <p>
              <strong>{monthCount}</strong> 天，本月公开打卡足迹。
            </p>
          </section>

          <section className="side-card">
            <SectionTitle title="关注的课程" />
            {followedCourses.length ? (
              <div className="subcourse-chips">
                {followedCourses.map((c) => (
                  <Link
                    key={c.id}
                    href={`/courses/${c.id}`}
                    className="subcourse-chip"
                  >
                    <CourseIcon iconKey={c.iconKey} size={13} />
                    <span>{c.name}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">暂未关注课程。</p>
            )}
          </section>
        </aside>
      </div>

      {recentResources.length > 0 && (
        <section>
          <SectionTitle title="Ta 分享的资料" href="/library" link="全部书架" />
          <div className="resource-grid dashboard-books">
            {recentResources.map((r) => (
              <ResourceCard key={r.id} resource={r} />
            ))}
          </div>
        </section>
      )}

      {recentTopics.length > 0 && (
        <section>
          <SectionTitle title="Ta 发起的话题" href="/topics" link="交流广场" />
          <div className="topic-list">
            {recentTopics.map((t) => (
              <TopicRow key={t.id} topic={t} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
