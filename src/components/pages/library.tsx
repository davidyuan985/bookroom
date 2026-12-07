"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BookOpen,
  Check,
  Plus,
  Quote as QuoteIcon,
  Sparkles,
  Users,
  MessageCircle,
  ArrowUpRight,
  Clock,
  HeartHandshake,
} from "lucide-react";
import { useApi, mutate, refresh } from "@/lib/api";
import {
  User,
  UserDirectoryItem,
  Resource,
  Course,
  Topic,
  Quote,
  CheckIn,
  RecentReadingItem,
  kinds,
  dateText,
  materialTypes,
  answerLabels,
  courseIconOptions,
  checkTypes,
} from "@/lib/models";
import { CourseIcon } from "../file-badge";
import { BatchDownloadBar, useBatchSelection } from "../batch-bar";
import {
  PageTitle,
  SectionTitle,
  ResourceCard,
  TopicRow,
  ErrorBox,
  Empty,
  Loading,
  Avatar,
  SearchBox,
  Field,
} from "../ui";

type FortuneItem = { title: string; detail: string };
type DailyFortune = {
  date: string;
  level: string;
  tone: "good" | "neutral" | "warn";
  summary: string;
  good: FortuneItem[];
  bad: FortuneItem[];
  streak: number;
  totalDays: number;
};
type QuoteTodayResponse = {
  checkedIn: boolean;
  streak: number;
  totalDays: number;
  fortune: DailyFortune | null;
  quote: Quote | null;
};
type ViewSize = "mini" | "compact" | "normal" | "large";

function useViewSize() {
  const [viewSize, setViewSize] = useState<ViewSize>("normal");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("bookroom-view-size");
      if (
        saved === "mini" ||
        saved === "compact" ||
        saved === "normal" ||
        saved === "large"
      ) {
        setViewSize(saved);
      }
    } catch {
      // ignore
    }
  }, []);
  function updateViewSize(next: ViewSize) {
    setViewSize(next);
    try {
      localStorage.setItem("bookroom-view-size", next);
    } catch {
      // ignore
    }
  }
  return [viewSize, updateViewSize] as const;
}

function ViewSizeSwitch({
  value,
  onChange,
}: {
  value: ViewSize;
  onChange: (next: ViewSize) => void;
}) {
  return (
    <div className="view-size-switch" role="group" aria-label="视图大小">
      {(
        [
          ["mini", "极简"],
          ["compact", "紧凑"],
          ["normal", "标准"],
          ["large", "宽大"],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={value === key ? "selected" : ""}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function getHomeTimeGreeting(hour: number) {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h < 5) {
    return {
      greeting: "夜深了",
      description: "半夜万籁俱寂，专注之余记得早点休息，别熬太晚。",
    };
  }
  if (h < 8) {
    return {
      greeting: "清早好",
      description: "晨光微亮，开启今天第一段清醒而专注的阅读吧。",
    };
  }
  if (h < 11) {
    return {
      greeting: "上午好",
      description: "精力充沛的上午，适合攻克核心章节与重点习题。",
    };
  }
  if (h < 14) {
    return {
      greeting: "中午好",
      description: "午间小憩片刻，顺便翻翻轻量笔记或梳理上午所学。",
    };
  }
  if (h < 18) {
    return {
      greeting: "下午好",
      description: "午后时光正好，读一点，想一点，也和同学分享一点。",
    };
  }
  if (h < 22) {
    return {
      greeting: "晚上好",
      description: "夜晚安静下来了，适合复盘当天所学、整理课程笔记。",
    };
  }
  return {
    greeting: "夜深了",
    description: "已近半夜，合上书页前别忘了把今天的心得保存下来。",
  };
}

export function Dashboard({ user }: { user: User }) {
  const [following, setFollowing] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState("");
  const [courseBusyId, setCourseBusyId] = useState("");
  const [cheerBusyId, setCheerBusyId] = useState("");
  const [cheered, setCheered] = useState<Record<string, string>>({});
  const [viewSize, setViewSize] = useViewSize();
  const resources = useApi<{ items: Resource[] }>(
      `/resources?kind=COURSE&limit=6${following ? "&following=1" : ""}`,
    ),
    recommended = useApi<{ items: Resource[] }>("/resources/recommended?limit=6"),
    recentReading = useApi<{ items: RecentReadingItem[] }>("/me/recent-reading"),
    topics = useApi<{ items: Topic[] }>("/topics?limit=3"),
    quote = useApi<QuoteTodayResponse>("/quotes/today"),
    courses = useApi<{ items: Course[] }>("/courses?limit=50"),
    checkins = useApi<{ items: CheckIn[] }>("/checkins?limit=6"),
    directory = useApi<{ items: UserDirectoryItem[] }>("/users/directory"),
    stats = useApi<{
      members: number;
      resources: number;
      topics: number;
      todayCheckIns: number;
    }>("/stats");
  const books = useApi<{ items: Resource[] }>(
    "/resources?kind=LITERATURE&limit=3",
  );
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  const { greeting, description: greetingDescription } =
    getHomeTimeGreeting(hour);
  const q = quote.data?.quote;
  const fortune = quote.data?.fortune;
  const checkedIn = Boolean(quote.data?.checkedIn);
  async function handleCheckIn() {
    if (signing) return;
    setSigning(true);
    setSignError("");
    try {
      await mutate("/quotes/checkin", {});
      refresh();
    } catch (e) {
      setSignError((e as Error).message);
    } finally {
      setSigning(false);
    }
  }
  async function handleCheer(targetId: string) {
    if (cheerBusyId || targetId === user.id) return;
    setCheerBusyId(targetId);
    try {
      const res = await mutate<{ ok: boolean; alreadySent?: boolean }>(
        `/users/${targetId}/encourage`,
        {},
      );
      setCheered((prev) => ({
        ...prev,
        [targetId]: res.alreadySent ? "已加油" : "已加油 ✨",
      }));
    } catch {
      // ignore transient error in mini card
    } finally {
      setCheerBusyId("");
    }
  }
  const peerMembers = (directory.data?.items ?? [])
    .filter((m) => m.id !== user.id)
    .sort(
      (a, b) =>
        Number(Boolean(b.todayCheckIn)) - Number(Boolean(a.todayCheckIn)) ||
        (b.publicCheckInCount ?? 0) - (a.publicCheckInCount ?? 0),
    )
    .slice(0, 4);
  return (
    <>
      <PageTitle
        eyebrow="TODAY IN OUR READING ROOM"
        title={`${greeting}，${user.nickname}。`}
        description={greetingDescription}
      />
      <div className="dashboard-columns">
        <div className="dashboard-primary">
          <section className="quote-panel fortune-panel">
            <div className="quote-label">
              <span>每日签到 · 书房运势</span>
              <span>
                {checkedIn && fortune
                  ? `连续签到 ${fortune.streak} 天 · 累计 ${fortune.totalDays} 天`
                  : quote.data
                    ? `已连续 ${quote.data.streak} 天 · 累计 ${quote.data.totalDays} 天`
                    : "给每一个来到这里的人"}
              </span>
            </div>
            {!checkedIn ? (
              <div className="fortune-locked">
                <p className="fortune-prompt">
                  今天尚未签到，点击抽取今日运势、校园宜忌与你的专属赠语。
                </p>
                <button
                  type="button"
                  className="button"
                  disabled={signing}
                  onClick={handleCheckIn}
                >
                  <Sparkles size={16} />
                  {signing ? "正在抽签…" : "今日签到"}
                </button>
              </div>
            ) : (
              <>
                {fortune && (
                  <div className="fortune-body">
                    <div className="fortune-head">
                      <span className={`fortune-badge ${fortune.tone}`}>
                        § {fortune.level} §
                      </span>
                      <span className="fortune-summary">{fortune.summary}</span>
                    </div>
                    <div className="fortune-grid">
                      <div className="fortune-col">
                        {fortune.good.map((item) => (
                          <div key={item.title} className="fortune-item good">
                            <span className="fortune-tag">宜</span>
                            <div>
                              <strong>{item.title}</strong>
                              <small>{item.detail}</small>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="fortune-col">
                        {fortune.bad.map((item) => (
                          <div key={item.title} className="fortune-item bad">
                            <span className="fortune-tag">忌</span>
                            <div>
                              <strong>{item.title}</strong>
                              <small>{item.detail}</small>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                <div className="quote-reveal">
                  <div className="quote-opened">
                    <QuoteIcon
                      className="quote-symbol"
                      size={36}
                      strokeWidth={1}
                    />
                    <blockquote>
                      {q?.text || "把今天学到的，留给明天的自己。"}
                    </blockquote>
                    <p>
                      {q
                        ? `— ${q.author}${q.source ? ` · ${q.source}` : ""}`
                        : "从一页书、一个问题开始。"}
                    </p>
                  </div>
                </div>
              </>
            )}
            <ErrorBox message={signError || quote.error} />
            <div className="quote-decoration" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          </section>
          {Boolean(recentReading.data?.items.length) && (
            <section className="recent-reading-strip" aria-label="继续上次阅读">
              <div className="section-title">
                <h2>
                  继续上次阅读
                  <span className="tiny-label">RESUME READING</span>
                </h2>
                <Link href="/me">阅读记录</Link>
              </div>
              <div className="recent-reading-cards">
                {recentReading.data!.items.map((item) => (
                  <Link
                    key={item.resource.id}
                    href={`/resources/${item.resource.id}/read`}
                    className="recent-reading-card"
                  >
                    <div className="recent-reading-top">
                      <Clock size={14} />
                      <span>{item.resource.course?.name || kinds[item.resource.kind]}</span>
                      <strong>{Math.round(item.percentage)}%</strong>
                    </div>
                    <h3>{item.resource.title}</h3>
                    <div className="recent-progress-track">
                      <span style={{ width: `${Math.min(100, Math.max(4, item.percentage))}%` }} />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
          <section>
            <div className="section-title">
              <h2>
                课程资料，有了新分享
                <span className="tiny-label">RECENTLY SHARED</span>
              </h2>
              <div className="section-title-right">
                <ViewSizeSwitch value={viewSize} onChange={setViewSize} />
                <Link href="/library">浏览书架</Link>
              </div>
            </div>
            <div className="tabs compact">
              <button
                className={!following ? "selected" : ""}
                onClick={() => setFollowing(false)}
              >
                全社区
              </button>
              <button
                className={following ? "selected" : ""}
                onClick={() => setFollowing(true)}
              >
                我关注的课程
              </button>
            </div>
            <ErrorBox message={resources.error} />
            {resources.loading && !resources.data ? (
              <Loading />
            ) : resources.data?.items.length ? (
              <div className={`resource-grid dashboard-books view-${viewSize}`}>
                {resources.data.items.slice(0, 6).map((r) => (
                  <ResourceCard key={r.id} resource={r} />
                ))}
              </div>
            ) : (
              <Empty
                title={
                  following
                    ? "关注课程，找到一起学习的同学"
                    : "书架正在等待第一份分享"
                }
              >
                {following ? (
                  <Link href="/courses">看看有哪些课程</Link>
                ) : (
                  "管理员可以通过 agent 导入资料和书籍。"
                )}
              </Empty>
            )}
          </section>
          {Boolean(recommended.data?.items.length) && (
            <section>
              <div className="section-title">
                <h2>
                  为你推荐
                  <span className="tiny-label">FOR YOU</span>
                </h2>
                <Link href="/materials">更多推荐</Link>
              </div>
              <div className={`resource-grid dashboard-books view-${viewSize}`}>
                {recommended.data!.items.slice(0, 6).map((r) => (
                  <ResourceCard key={r.id} resource={r} />
                ))}
              </div>
            </section>
          )}
          {peerMembers.length > 0 && (
            <section className="dashboard-members-strip">
              <SectionTitle
                title="同学轨迹 · 打卡与互动"
                href="/users"
                link="全部同学"
              />
              <div className="members-grid compact">
                {peerMembers.map((m) => (
                  <article key={m.id} className="member-card compact">
                    <Link href={`/users/${m.id}`} className="member-card-head">
                      <Avatar
                        name={m.nickname}
                        userId={m.id}
                        avatarUpdatedAt={m.avatarUpdatedAt}
                        small
                      />
                      <div className="member-card-meta">
                        <div className="member-name-row">
                          <strong>{m.nickname}</strong>
                          {m.todayCheckIn && (
                            <span className="badge member-today-badge">
                              <Check size={10} /> 今日已打卡
                            </span>
                          )}
                        </div>
                        <small className="muted">
                          公开打卡 {m.publicCheckInCount ?? 0} 次
                          {m.major ? ` · ${m.major}` : ""}
                        </small>
                      </div>
                    </Link>
                    <p className="member-bio-muted">
                      {m.todayCheckIn
                        ? `[${checkTypes[m.todayCheckIn.type] || "学习"}] ${m.todayCheckIn.content}`
                        : m.bio || "点击查看 Ta 的全部打卡日历与分享足迹"}
                    </p>
                    <div className="member-card-actions">
                      <Link
                        href={`/users/${m.id}`}
                        className="button secondary small"
                      >
                        看轨迹
                      </Link>
                      <button
                        type="button"
                        className="button secondary small cheer-btn"
                        disabled={cheerBusyId === m.id}
                        onClick={() => void handleCheer(m.id)}
                      >
                        <HeartHandshake size={13} />
                        {cheered[m.id] || "加油"}
                      </button>
                      <Link
                        href={`/publish?mention=${encodeURIComponent(m.username)}`}
                        className="button secondary small"
                      >
                        @Ta
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
          <section>
            <SectionTitle title="同学们正在聊" href="/topics" />
            <ErrorBox message={topics.error} />
            <div className="topic-list">
              {topics.data?.items.length ? (
                topics.data.items
                  .slice(0, 3)
                  .map((t) => <TopicRow key={t.id} topic={t} />)
              ) : (
                <Empty title="一个好问题，就是交流的开始">
                  <Link href="/publish">发起第一个话题</Link>
                </Empty>
              )}
            </div>
          </section>
          {[{ title: "书籍与文章", href: "/books", list: books }].map((s) => (
            <section key={s.href}>
              <SectionTitle title={s.title} href={s.href} />
              <ErrorBox message={s.list.error} />
              {s.list.data?.items.length ? (
                <div className={`resource-grid dashboard-books view-${viewSize}`}>
                  {s.list.data.items.map((r) => (
                    <ResourceCard key={r.id} resource={r} />
                  ))}
                </div>
              ) : (
                <p className="muted">这里正在等待新的分享。</p>
              )}
            </section>
          ))}
        </div>
        <aside className="dashboard-aside">
          <section className="side-card community-card">
            <div className="side-title">
              <Users size={17} />
              <h2>在同一间书房</h2>
            </div>
            <p>专业不同，好奇心相同。</p>
            <ErrorBox message={stats.error} />
            <div className="community-stats">
              <div>
                <strong>{stats.data?.members ?? "—"}</strong>
                <span>位同学</span>
              </div>
              <div>
                <strong>{stats.data?.resources ?? "—"}</strong>
                <span>份分享</span>
              </div>
            </div>
            <div className="community-card-actions">
              <Link href="/users" className="button secondary full">
                <Users size={16} />
                浏览同学与轨迹
              </Link>
              <Link href="/publish" className="button secondary full">
                <Plus size={16} />
                带来一个新话题
              </Link>
            </div>
          </section>
          <section className="side-card">
            <SectionTitle title="我的课程清单" href="/courses" link="全部" />
            <ErrorBox message={courses.error} />
            {courses.data?.items.length ? (
              <>
                <div className="course-group-label">我关注的课程</div>
                {courses.data.items.some((c) => c.followed) ? (
                  <div className="course-shortcuts">
                    {courses.data.items
                      .filter((c) => c.followed)
                      .slice(0, 6)
                      .map((c) => (
                        <Link key={c.id} href={`/courses/${c.id}`}>
                          <span className="course-symbol">
                            <CourseIcon iconKey={c.iconKey} size={16} />
                          </span>
                          <span>
                            {c.name}
                            <small>{c.resourceCount} 份资料</small>
                          </span>
                          <ArrowUpRight size={14} />
                        </Link>
                      ))}
                  </div>
                ) : (
                  <p className="muted course-empty-hint">
                    尚未关注课程，可从下方一键加入关注。
                  </p>
                )}
                <div className="course-group-label unfollowed">未关注的课程</div>
                <div className="course-shortcuts">
                  {courses.data.items
                    .filter((c) => !c.followed && !c.parentId)
                    .slice(0, 5)
                    .map((c) => (
                      <div key={c.id} className="course-shortcut-row">
                        <Link href={`/courses/${c.id}`}>
                          <span className="course-symbol">
                            <CourseIcon iconKey={c.iconKey} size={16} />
                          </span>
                          <span>
                            {c.name}
                            <small>{c.resourceCount} 份资料</small>
                          </span>
                        </Link>
                        <button
                          type="button"
                          className="button secondary small"
                          disabled={courseBusyId === c.id}
                          onClick={async () => {
                            setCourseBusyId(c.id);
                            try {
                              await mutate(`/courses/${c.id}/follow`);
                              refresh();
                            } finally {
                              setCourseBusyId("");
                            }
                          }}
                        >
                          <Plus size={13} />
                          关注
                        </button>
                      </div>
                    ))}
                </div>
              </>
            ) : (
              <Link className="text-button" href="/courses">
                创建我们共同的科目
              </Link>
            )}
          </section>
          <section className="side-card">
            <SectionTitle title="今天的小小进步" href="/users" link="轨迹" />
            <div className="checkin-mini">
              {checkins.data?.items.length ? (
                checkins.data.items.slice(0, 5).map((c) => (
                  <div key={c.id} className="checkin-mini-item">
                    <Link
                      href={`/users/${c.user.id}`}
                      className="checkin-mini-link"
                    >
                      <Avatar name={c.user.nickname} small />
                    </Link>
                    <div className="checkin-mini-body">
                      <div className="checkin-mini-head">
                        <Link href={`/users/${c.user.id}`}>
                          <strong>{c.user.nickname}</strong>
                        </Link>
                        <span>{dateText(c.date)}</span>
                        {c.user.id !== user.id && (
                          <button
                            type="button"
                            className="cheer-inline-btn"
                            disabled={cheerBusyId === c.user.id}
                            onClick={() => void handleCheer(c.user.id)}
                          >
                            <HeartHandshake size={12} />
                            {cheered[c.user.id] || "加油"}
                          </button>
                        )}
                      </div>
                      <Link href={`/users/${c.user.id}`}>
                        <span className="checkin-mini-content">{c.content}</span>
                      </Link>
                    </div>
                  </div>
                ))
              ) : (
                <p className="muted">今天的第一份记录，也许来自你。</p>
              )}
            </div>
            <ErrorBox message={checkins.error} />
          </section>
          <p className="aside-footnote">
            分享让知识流动，
            <br />
            回应让彼此靠近。
          </p>
        </aside>
      </div>
    </>
  );
}

export function LibraryPage({ shelf }: { shelf?: string }) {
  const params = useSearchParams();
  const [viewSize, setViewSize] = useViewSize();
  const [q, setQ] = useState(params.get("q") || ""),
    [kind, setKind] = useState(shelf || ""),
    [courseId, setCourseId] = useState(params.get("courseId") || ""),
    [bookmarked, setBookmarked] = useState(params.get("bookmarked") === "1"),
    [materialType, setMaterialType] = useState(
      params.get("materialType") || "",
    ),
    [term, setTerm] = useState(""),
    [teacher, setTeacher] = useState(""),
    [year, setYear] = useState(""),
    [answers, setAnswers] = useState(""),
    [page, setPage] = useState(1);
  useEffect(() => {
    const paramQ = params.get("q");
    if (paramQ !== null) setQ(paramQ);
  }, [params]);
  const courses = useApi<{ items: Course[] }>("/courses?limit=50");
  const query = new URLSearchParams({ page: String(page), pageSize: "24" });
  for (const [k, v] of Object.entries({
    q,
    kind: shelf || kind,
    courseId,
    materialType,
    term,
    teacher,
    examYear: year,
    answerStatus: answers,
    bookmarked: bookmarked ? "1" : "",
  }))
    if (v) query.set(k, v);
  const resources = useApi<{
    items: Resource[];
    total?: number;
    page?: number;
    pageSize?: number;
  }>(`/resources?${query}`);
  const batch = useBatchSelection(resources.data?.items ?? []);
  const allCourses = courses.data?.items ?? [];
  const parentCourses = allCourses.filter((c) => !c.parentId);
  const childrenByParent = new Map<string, Course[]>();
  for (const c of allCourses) {
    if (c.parentId) {
      const list = childrenByParent.get(c.parentId) ?? [];
      list.push(c);
      childrenByParent.set(c.parentId, list);
    }
  }
  function change(set: (s: string) => void, value: string) {
    set(value);
    setPage(1);
  }
  const titles: Record<string, string> = {
    COURSE: "找到这门课，复习就有了起点。",
    LITERATURE: "读一本书，遇见新的世界。",
    GENERAL: "把有用的方法，分享给同学。",
  };
  return (
    <>
      <PageTitle
        eyebrow="THE SHARED SHELF"
        title={titles[shelf || ""] || "总有一份内容，值得打开。"}
        description={
          shelf === "COURSE"
            ? "按科目、学期和资料类型，找到适合这次复习的内容。"
            : shelf === "LITERATURE"
              ? "书籍与文章，在这里慢慢阅读、认真交流。"
              : "每一份分享，都可以让学习轻松一点。"
        }
        action={
          <Link href="/uploads" className="button">
            <Plus size={16} />
            分享资料
          </Link>
        }
      />
      <div className="shelf-links">
        <Link
          className={shelf === "COURSE" ? "selected" : ""}
          href="/materials"
        >
          课程资料
        </Link>
        <Link
          className={shelf === "LITERATURE" ? "selected" : ""}
          href="/books"
        >
          书籍与文章
        </Link>
        <Link href="/courses">科目与复习</Link>
      </div>
      <div className="library-tools">
        <SearchBox
          value={q}
          onChange={(v) => change(setQ, v)}
          placeholder="搜索标题、文件名、课程简称或标签"
        />
        {shelf !== "LITERATURE" && (
          <select
            aria-label="按课程筛选"
            value={courseId}
            onChange={(e) => change(setCourseId, e.target.value)}
          >
            <option value="">全部课程</option>
            {parentCourses.flatMap((c) => [
              <option key={c.id} value={c.id}>
                {c.name}
              </option>,
              ...(childrenByParent.get(c.id) ?? []).map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {"　↳ " + sub.name}
                </option>
              )),
            ])}
          </select>
        )}
        <button
          className={`button ${bookmarked ? "" : "secondary"}`}
          onClick={() => {
            setBookmarked(!bookmarked);
            setPage(1);
          }}
        >
          {bookmarked && <Check size={15} />}我的收藏
        </button>
      </div>
      {(shelf === "COURSE" || kind === "COURSE") && (
        <div className="exam-filters">
          <select
            aria-label="资料类型"
            value={materialType}
            onChange={(e) => change(setMaterialType, e.target.value)}
          >
            <option value="">全部类型</option>
            {Object.entries(materialTypes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            aria-label="适用学期"
            placeholder="适用学期"
            value={term}
            onChange={(e) => change(setTerm, e.target.value)}
          />
          <input
            aria-label="授课教师"
            placeholder="授课教师"
            value={teacher}
            onChange={(e) => change(setTeacher, e.target.value)}
          />
          <input
            aria-label="考试年份"
            type="number"
            min={1900}
            max={2100}
            placeholder="考试年份"
            value={year}
            onChange={(e) => change(setYear, e.target.value)}
          />
          <select
            aria-label="答案情况"
            value={answers}
            onChange={(e) => change(setAnswers, e.target.value)}
          >
            <option value="">全部答案情况</option>
            {Object.entries(answerLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      )}
      {!shelf && (
        <div className="tabs">
          <button
            className={!kind ? "selected" : ""}
            onClick={() => change(setKind, "")}
          >
            全部内容
          </button>
          {Object.entries(kinds).map(([k, v]) => (
            <button
              key={k}
              className={kind === k ? "selected" : ""}
              onClick={() => change(setKind, k)}
            >
              {v}
            </button>
          ))}
        </div>
      )}
      <ErrorBox message={resources.error || courses.error} />
      {resources.loading && !resources.data ? (
        <Loading />
      ) : resources.data?.items.length ? (
        <>
          <div className="library-result-head">
            <p className="result-count">
              找到 {resources.data.total ?? resources.data.items.length} 份内容 ·
              按最新分享排序
            </p>
            <div className="library-result-controls">
              <ViewSizeSwitch value={viewSize} onChange={setViewSize} />
              <BatchDownloadBar
                items={resources.data.items}
                selectMode={batch.selectMode}
                selectedIds={batch.selectedIds}
                onToggleMode={batch.toggleMode}
                onSelectPage={batch.selectPage}
                onClear={batch.clearSelection}
              />
            </div>
          </div>
          <div className={`resource-grid library-grid view-${viewSize}`}>
            {resources.data.items.map((r) => (
              <ResourceCard
                key={r.id}
                resource={r}
                selectable={batch.selectMode}
                selected={batch.selectedIds.includes(r.id)}
                onToggle={() => batch.toggleItem(r.id)}
              />
            ))}
          </div>
          {(resources.data.total || 0) > 24 && (
            <div className="reader-pagination">
              <button
                className="button secondary small"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                上一页
              </button>
              <span>
                第 {page} / {Math.ceil(resources.data.total! / 24)} 页
              </span>
              <button
                className="button secondary small"
                disabled={page * 24 >= (resources.data.total || 0)}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      ) : (
        <Empty title={q ? "还没找到这份内容" : "这一格书架，暂时还空着"}>
          <Link
            href={`/publish?category=MATERIAL_REQUEST${courseId ? "&courseId=" + courseId : ""}`}
          >
            找不到想要的？向同学求资料
          </Link>
        </Empty>
      )}
    </>
  );
}

export function CoursesPage() {
  const router = useRouter();
  const [viewSize, setViewSize] = useViewSize();
  const [creating, setCreating] = useState(false),
    [page, setPage] = useState(1),
    [submitting, setSubmitting] = useState(false);
  const courses = useApi<{
      items: Course[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/courses?all=1`),
    recommendedCourses = useApi<{
      major: string | null;
      college: string | null;
      items: (Course & { recommendReason?: string })[];
    }>("/courses/recommended?limit=12"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(""),
    [recOffset, setRecOffset] = useState(0);
  const recItems = recommendedCourses.data?.items ?? [];
  const safeRecOffset = recOffset >= recItems.length ? 0 : recOffset;
  const visibleRecs = recItems.slice(safeRecOffset, safeRecOffset + 3);
  const allItems = courses.data?.items ?? [];
  const itemById = new Map(allItems.map((item) => [item.id, item]));
  const followedCourses = allItems.filter((c) => c.followed && Boolean(c.parentId));
  const categoryCourses = allItems.filter((c) => !c.parentId);

  async function toggleFollow(courseId: string) {
    setBusy(courseId);
    setError("");
    try {
      await mutate(`/courses/${courseId}/follow`);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  function renderCourseCard(c: Course) {
    const isSubcourse = Boolean(c.parentId);
    return (
      <section className="course-card" key={c.id}>
        <div className="course-card-head">
          <span className="course-icon-badge">
            <CourseIcon iconKey={c.iconKey} size={24} strokeWidth={1.6} />
          </span>
          <span className="badge">
            {c.parent
              ? `${c.parent.name} · 分科`
              : c.children?.length
                ? `学科大类 · ${c.children.length} 个科目`
                : "学科大类 · 暂无科目"}
          </span>
        </div>
        <h2>{c.name}</h2>
        <p>{c.description || "一起整理资料，也一起解决问题。"}</p>
        {c.children && c.children.length > 0 && (
          <div className="subcourse-chips" aria-label="下属分科">
            {c.children.map((sub) => {
              const fullSub = itemById.get(sub.id);
              const subFollowed = Boolean(fullSub?.followed);
              return (
                <div
                  key={sub.id}
                  className={`subcourse-chip-wrap ${subFollowed ? "followed" : ""}`}
                >
                  <Link href={`/courses/${sub.id}`} className="subcourse-chip">
                    <CourseIcon iconKey={sub.iconKey} size={13} />
                    <span>{sub.name}</span>
                    <small>{sub.resourceCount}</small>
                  </Link>
                  <button
                    type="button"
                    className={`subcourse-follow-btn ${subFollowed ? "active" : ""}`}
                    disabled={busy === sub.id}
                    aria-label={subFollowed ? `取消关注 ${sub.name}` : `关注 ${sub.name}`}
                    onClick={() => toggleFollow(sub.id)}
                  >
                    {subFollowed ? "已关注" : "+关注"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <span className="muted">{c.resourceCount} 份资料</span>
        <div className="course-actions">
          <Link className="button secondary" href={`/courses/${c.id}`}>
            {isSubcourse ? "查看资料" : "浏览大类"}
          </Link>
          {isSubcourse && (
            <button
              className={`button ${c.followed ? "secondary" : ""}`}
              disabled={busy === c.id}
              onClick={() => toggleFollow(c.id)}
            >
              {c.followed ? "已关注" : "关注科目"}
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <>
      <PageTitle
        eyebrow="LEARN TOGETHER"
        title="在共同的课程里相遇。"
        description="不分专业。关注正在学习的课程，也可以旁听感兴趣的知识。"
        action={
          <div className="page-title-actions">
            <ViewSizeSwitch value={viewSize} onChange={setViewSize} />
            <button className="button" onClick={() => setCreating(!creating)}>
              <Plus size={17} />
              {creating ? "收起表单" : "创建科目"}
            </button>
          </div>
        }
      />
      <ErrorBox message={courses.error || error} />
      {creating && (
        <form
          className="panel compact-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            setSubmitting(true);
            setError("");
            try {
              const created = await mutate<Course>("/courses", {
                name: data.get("name"),
                description: data.get("description"),
                iconKey: data.get("iconKey") || "book",
                parentId: data.get("parentId") || null,
              });
              setCreating(false);
              refresh();
              router.push(`/courses/${created.id}`);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setSubmitting(false);
            }
          }}
        >
          <Field label="科目名称">
            <input
              name="name"
              required
              maxLength={160}
              placeholder="例如：线性代数"
            />
          </Field>
          <Field label="所属学科大类">
            <select name="parentId" required defaultValue="">
              <option value="" disabled>
                请选择所属学科大类
              </option>
              {categoryCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="学科图标">
            <select name="iconKey" defaultValue="book">
              {courseIconOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="课程简介（选填）">
            <textarea
              name="description"
              maxLength={2000}
              rows={3}
              placeholder="这门课程学什么，适合哪些同学？"
            />
          </Field>
          <p className="muted">
            创建后所有书房成员都能看到，你会自动关注这门课程。
          </p>
          <button className="button" disabled={submitting}>
            {submitting ? "正在创建…" : "确认创建"}
          </button>
        </form>
      )}
      {courses.loading ? (
        <Loading />
      ) : allItems.length ? (
        <div className="courses-sections">
          <section>
            <div className="section-title">
              <h2>
                已关注科目
                <span className="tiny-label">FOLLOWED · {followedCourses.length}</span>
              </h2>
            </div>
            {followedCourses.length ? (
              <div className={`course-grid view-${viewSize}`}>
                {followedCourses.map(renderCourseCard)}
              </div>
            ) : (
              <div className="courses-empty-followed">
                <p>还没有关注的科目呢，在下方学科大类里点击具体小类旁的「+关注」即可加入。</p>
              </div>
            )}
          </section>

          {Boolean(visibleRecs.length) && (
            <section>
              <div className="section-title">
                <h2>
                  {recommendedCourses.data?.major
                    ? `为你推荐 · ${recommendedCourses.data.major}`
                    : "为你推荐"}
                  <span className="tiny-label">
                    RECOMMENDED · {visibleRecs.length}/{recItems.length}
                  </span>
                </h2>
                {recItems.length > 3 && (
                  <button
                    type="button"
                    className="button secondary small"
                    onClick={() =>
                      setRecOffset(
                        safeRecOffset + 3 >= recItems.length
                          ? 0
                          : safeRecOffset + 3,
                      )
                    }
                  >
                    换一批
                  </button>
                )}
              </div>
              <div className={`course-grid view-${viewSize}`}>
                {visibleRecs.map((c) => (
                  <section className="course-card" key={`rec-${c.id}`}>
                    <div className="course-card-head">
                      <span className="course-icon-badge">
                        <CourseIcon iconKey={c.iconKey} size={24} strokeWidth={1.6} />
                      </span>
                      <span className="badge">
                        {c.recommendReason || `${c.parent?.name ?? ""} · 推荐`}
                      </span>
                    </div>
                    <h2>{c.name}</h2>
                    <p>{c.description || "一起整理资料，也一起解决问题。"}</p>
                    <span className="muted">{c.resourceCount} 份资料</span>
                    <div className="course-actions">
                      <Link className="button secondary" href={`/courses/${c.id}`}>
                        查看资料
                      </Link>
                      <button
                        className="button"
                        disabled={busy === c.id}
                        onClick={() => toggleFollow(c.id)}
                      >
                        关注科目
                      </button>
                    </div>
                  </section>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="section-title">
              <h2>
                学科大类与全部科目
                <span className="tiny-label">
                  CATEGORIES · {categoryCourses.length}
                </span>
              </h2>
            </div>
            {categoryCourses.length ? (
              <div className={`course-grid view-${viewSize}`}>
                {categoryCourses.map(renderCourseCard)}
              </div>
            ) : (
              <p className="muted">暂无学科大类，可点击右上角「创建科目」添加。</p>
            )}
          </section>
        </div>
      ) : (
        <Empty title="共同的课程，正在整理中" />
      )}
      {courses.data &&
        (courses.data.total > courses.data.pageSize || page > 1) && (
          <nav className="reader-pagination" aria-label="科目目录分页">
            <button
              className="button secondary small"
              disabled={courses.loading || page <= 1}
              onClick={() => setPage(page - 1)}
            >
              上一页
            </button>
            <span>
              第 {page} /{" "}
              {Math.max(
                1,
                Math.ceil(courses.data.total / courses.data.pageSize),
              )}{" "}
              页 · 共 {courses.data.total} 门科目
            </span>
            <button
              className="button secondary small"
              disabled={
                courses.loading ||
                page * courses.data.pageSize >= courses.data.total
              }
              onClick={() => setPage(page + 1)}
            >
              下一页
            </button>
          </nav>
        )}
    </>
  );
}
