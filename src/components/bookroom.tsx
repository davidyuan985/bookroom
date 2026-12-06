"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  BookOpen,
  LayoutGrid,
  Library,
  MessagesSquare,
  CalendarDays,
  Plus,
  Bell,
  LogOut,
  UserRound,
  Shield,
  Leaf,
  Search,
  Compass,
  Sparkles,
  HelpCircle,
  Moon,
  Sun,
  Users,
  ChevronDown,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";
import { clearApiCache, mutate, refresh, useApi } from "@/lib/api";
import { User, Notice } from "@/lib/models";
import { Avatar, ErrorBox, Field, Loading, Empty } from "./ui";
import {
  Dashboard,
  LibraryPage,
  CoursesPage,
  ResourcePage,
  TopicsPage,
  TopicPage,
  PublishPage,
  CheckinsPage,
  ProfilePage,
  GuidePage,
  NotebookPage,
  QAPage,
  MembersPage,
  MemberDetailPage,
} from "./pages";
import { AdminPage } from "./admin";
import { ReaderPage } from "./reader";
import { UploadPage, UploadDetail } from "./uploads";
import { CourseHubPage } from "./course-hub";

const navigation = [
  { href: "/", label: "今日书房", icon: LayoutGrid },
  { href: "/materials", label: "课程资料", icon: Library },
  { href: "/books", label: "书籍与文章", icon: BookOpen },
  { href: "/general", label: "通用资源", icon: Library },
  { href: "/courses", label: "科目与复习", icon: BookOpen },
  { href: "/notebook", label: "Notebook 伴读", icon: Sparkles },
  { href: "/topics", label: "交流广场", icon: MessagesSquare },
  { href: "/users", label: "同学与轨迹", icon: Users },
  { href: "/checkins", label: "成长记录", icon: CalendarDays },
  { href: "/guide", label: "发布与指南", icon: Compass },
  { href: "/qa", label: "常见问题 Q&A", icon: HelpCircle },
];

const navGroups = [
  {
    id: "study",
    label: "资料与学习",
    icon: Library,
    items: [
      { href: "/materials", label: "课程资料", icon: Library },
      { href: "/books", label: "书籍与文章", icon: BookOpen },
      { href: "/general", label: "通用资源", icon: Library },
      { href: "/courses", label: "科目与复习", icon: BookOpen },
      { href: "/notebook", label: "Notebook 伴读", icon: Sparkles },
    ],
  },
  {
    id: "community",
    label: "同学与互动",
    icon: Users,
    items: [
      { href: "/topics", label: "交流广场", icon: MessagesSquare },
      { href: "/users", label: "同学与轨迹", icon: Users },
      { href: "/checkins", label: "成长记录", icon: CalendarDays },
    ],
  },
  {
    id: "help",
    label: "发布与帮助",
    icon: Compass,
    items: [
      { href: "/guide", label: "发布与指南", icon: Compass },
      { href: "/qa", label: "常见问题 Q&A", icon: HelpCircle },
    ],
  },
] as const;

export function Bookroom() {
  const me = useApi<{ user: User }>("/me"),
    path = usePathname(),
    router = useRouter();
  const [noticeOpen, setNoticeOpen] = useState(false),
    [guideOpen, setGuideOpen] = useState(false),
    [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
      study: true,
      community: true,
      help: false,
    }),
    [logoutError, setLogoutError] = useState(""),
    [quickQuery, setQuickQuery] = useState(""),
    [theme, setTheme] = useState<"light" | "dark">("light");
  const popoversRef = useRef<HTMLDivElement>(null);
  const user = me.data?.user;

  useEffect(() => {
    if (!noticeOpen && !guideOpen) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setNoticeOpen(false);
        setGuideOpen(false);
      }
    }
    function handlePointer(e: PointerEvent) {
      if (
        popoversRef.current &&
        !popoversRef.current.contains(e.target as Node)
      ) {
        setNoticeOpen(false);
        setGuideOpen(false);
      }
    }
    window.addEventListener("keydown", handleKey);
    document.addEventListener("pointerdown", handlePointer);
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.removeEventListener("pointerdown", handlePointer);
    };
  }, [noticeOpen, guideOpen]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("bookroom-theme");
      const preferred =
        saved === "dark" || saved === "light"
          ? saved
          : window.matchMedia?.("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
      setTheme(preferred);
      document.documentElement.dataset.theme = preferred;
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("bookroom-theme", next);
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    if (user && !user.guideSeenAt && path !== "/guide" && path !== "/qa") {
      router.replace("/guide");
    }
  }, [user, path, router]);
  const notices = useApi<{ items: Notice[] }>(user ? "/notifications" : null);
  const aiStatus = useApi<{ memberUploads?: boolean }>(
    user ? "/ai/status" : null,
  );
  const canUpload = Boolean(
    user && (user.role === "ADMIN" || aiStatus.data?.memberUploads),
  );
  if (me.loading && !me.data)
    return (
      <div className="full-loading">
        <BookOpen size={34} />
        <Loading />
      </div>
    );
  if (!user)
    return (
      <Login
        onDone={() => {
          refresh();
          if (path === "/login") router.push("/");
        }}
      />
    );
  const resourceMatch = path.match(/^\/resources\/([^/]+)(\/read)?$/),
    topicMatch = path.match(/^\/topics\/([^/]+)$/);
  const uploadMatch = path.match(/^\/uploads\/([^/]+)$/),
    courseMatch = path.match(/^\/courses\/([^/]+)$/),
    userMatch = path.match(/^\/users\/([^/]+)$/);
  let content;
  if (resourceMatch)
    content = resourceMatch[2] ? (
      <ReaderPage id={resourceMatch[1]} />
    ) : (
      <ResourcePage id={resourceMatch[1]} user={user} />
    );
  else if (topicMatch) content = <TopicPage id={topicMatch[1]} user={user} />;
  else if ((uploadMatch || path === "/uploads") && !canUpload)
    content = (
      <Empty title="资料由管理员统一维护">
        <p>可以在交流广场发起求资料话题，或在现有资料下补充讨论。</p>
        <Link href="/publish?category=MATERIAL_REQUEST">发起求资料</Link>
      </Empty>
    );
  else if (uploadMatch)
    content = <UploadDetail key={uploadMatch[1]} id={uploadMatch[1]} />;
  else if (path === "/uploads") content = <UploadPage />;
  else if (courseMatch)
    content = <CourseHubPage id={courseMatch[1]} user={user} />;
  else if (path === "/library") content = <LibraryPage />;
  else if (path === "/materials") content = <LibraryPage shelf="COURSE" />;
  else if (path === "/books") content = <LibraryPage shelf="LITERATURE" />;
  else if (path === "/general") content = <LibraryPage shelf="GENERAL" />;
  else if (path === "/courses") content = <CoursesPage />;
  else if (path === "/topics") content = <TopicsPage />;
  else if (path === "/publish") content = <PublishPage />;
  else if (path === "/checkins") content = <CheckinsPage user={user} />;
  else if (path === "/me") content = <ProfilePage user={user} />;
  else if (userMatch) content = <MemberDetailPage id={userMatch[1]} user={user} />;
  else if (path === "/users") content = <MembersPage user={user} />;
  else if (path === "/guide")
    content = <GuidePage user={user} onSeen={() => me.reload()} />;
  else if (path === "/notebook") content = <NotebookPage />;
  else if (path === "/qa") content = <QAPage />;
  else if (path === "/admin")
    content =
      user.role === "ADMIN" ? (
        <AdminPage user={user} />
      ) : (
        <Empty title="这个位置仅向管理员开放" />
      );
  else if (path === "/" || path === "/login")
    content = <Dashboard user={user} />;
  else
    content = (
      <Empty title="这一页还没有内容">
        <Link href="/">回到今日书房</Link>
      </Empty>
    );
  const active =
    navigation.find((n) =>
      n.href === "/" ? path === "/" : path.startsWith(n.href),
    )?.label || "我的书房";
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-symbol">
            <BookOpen size={23} strokeWidth={1.5} />
          </span>
          <span>
            {process.env.NEXT_PUBLIC_APP_NAME || "书房"}
            <small>同学之间，分享所知</small>
          </span>
        </Link>
        <p className="nav-label">我们的空间</p>
        <nav aria-label="主要导航">
          <Link
            href="/"
            className={path === "/" ? "nav-item active" : "nav-item"}
          >
            <LayoutGrid size={19} strokeWidth={1.6} />
            今日书房
            <span className="nav-dot" />
          </Link>
          {navGroups.map((group) => {
            const GroupIcon = group.icon;
            const hasActiveChild = group.items.some((item) =>
              path.startsWith(item.href),
            );
            const isOpen = openGroups[group.id] || hasActiveChild;
            return (
              <div key={group.id} className="nav-group">
                <button
                  type="button"
                  className={
                    hasActiveChild
                      ? "nav-group-toggle active"
                      : "nav-group-toggle"
                  }
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenGroups((prev) => ({
                      ...prev,
                      [group.id]: !isOpen,
                    }))
                  }
                >
                  <GroupIcon size={17} strokeWidth={1.6} />
                  <span>{group.label}</span>
                  {isOpen ? (
                    <ChevronDown size={14} className="nav-group-chevron" />
                  ) : (
                    <ChevronRight size={14} className="nav-group-chevron" />
                  )}
                </button>
                {isOpen && (
                  <div className="nav-sublist">
                    {group.items.map(({ href, label, icon: Icon }) => (
                      <Link
                        key={href}
                        href={href}
                        className={
                          path.startsWith(href)
                            ? "nav-item sub active"
                            : "nav-item sub"
                        }
                      >
                        <Icon size={16} strokeWidth={1.6} />
                        {label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        {canUpload && (
          <Link href="/uploads" className="button compose">
            <Plus size={17} />
            {user.role === "ADMIN" ? "维护资料" : "上传资料"}
          </Link>
        )}
        <Link href="/publish" className="button compose">
          <Plus size={17} />
          写点什么
        </Link>
        <div className="sidebar-note">
          <Leaf size={22} strokeWidth={1.1} />
          <p>
            一个人可以走得很快，
            <br />
            一起学习，可以走得更远。
          </p>
          <Link href="/courses">看看共同的课程</Link>
        </div>
        <div className="sidebar-bottom">
          {user.role === "ADMIN" && (
            <Link href="/admin" className="nav-item">
              <Shield size={17} />
              管理书房
            </Link>
          )}
          <Link href="/me" className="user-profile">
            <Avatar
              name={user.nickname}
              userId={user.id}
              avatarUpdatedAt={user.avatarUpdatedAt}
            />
            <span>
              <strong>{user.nickname}</strong>
              <small>{user.major || "书房成员"}</small>
            </span>
            <UserRound size={16} />
          </Link>
          <button
            className="logout"
            onClick={async () => {
              try {
                await mutate("/auth/logout");
                clearApiCache();
                refresh();
              } catch (e) {
                setLogoutError((e as Error).message);
              }
            }}
          >
            <LogOut size={14} />
            退出登录
          </button>
          <ErrorBox message={logoutError} />
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span className="breadcrumb">
            我们的书房 <span>/</span> <strong>{active}</strong>
          </span>
          <div className="topbar-actions" ref={popoversRef}>
            <form
              className="topbar-search"
              onSubmit={(e) => {
                e.preventDefault();
                const q = quickQuery.trim();
                router.push(
                  q ? `/materials?q=${encodeURIComponent(q)}` : "/library",
                );
              }}
            >
              <Search size={15} />
              <input
                type="search"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="搜课程、资料、年份…"
                aria-label="全局快速搜索"
              />
            </form>
            <button
              type="button"
              className="icon-button theme-toggle"
              aria-label={theme === "dark" ? "切换到日间模式" : "切换到夜间模式"}
              title={theme === "dark" ? "切换到日间模式" : "切换到夜间模式"}
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <span className="today-date">
              {new Date().toLocaleDateString("zh-CN", {
                timeZone: "Asia/Shanghai",
                month: "long",
                day: "numeric",
                weekday: "long",
              })}
            </span>
            <div className="notice-anchor">
              <button
                type="button"
                className="topbar-guide-btn"
                aria-label="发布页与使用指南"
                aria-expanded={guideOpen}
                onClick={() => {
                  setGuideOpen((prev) => !prev);
                  setNoticeOpen(false);
                }}
              >
                <Compass size={15} />
                <span>发布与指南</span>
              </button>
              {guideOpen && (
                <div className="notice-panel guide-popover">
                  <div className="guide-popover-badge">
                    <Compass size={13} />
                    <span>站点发布页 · 使用指南</span>
                  </div>
                  <h3>校内课程资料沉淀库</h3>
                  <p className="muted">
                    无广告、免限速、AI 伴读溯源。支持二级学科归档、Notebook 同科伴读、原文件直下与资料包一键打包。
                  </p>
                  <div className="guide-popover-pills">
                    <span>二级科目归档</span>
                    <span>AI 伴读溯源</span>
                    <span>原件直下·打包</span>
                    <span>同学轨迹互助</span>
                  </div>
                  <div className="guide-popover-links">
                    <Link
                      href="/guide"
                      className="button"
                      onClick={() => setGuideOpen(false)}
                    >
                      查看完整发布页与指南
                      <ArrowUpRight size={14} />
                    </Link>
                    <div className="guide-popover-sublinks">
                      <Link href="/qa" onClick={() => setGuideOpen(false)}>
                        常见问题 Q&amp;A
                      </Link>
                      <Link href="/notebook" onClick={() => setGuideOpen(false)}>
                        Notebook 伴读
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="notice-anchor">
              <button
                className="icon-button"
                aria-label="通知"
                aria-expanded={noticeOpen}
                onClick={() => {
                  setNoticeOpen(!noticeOpen);
                  setGuideOpen(false);
                }}
              >
                <Bell size={19} />
                {notices.data?.items.some((n) => !n.read) && (
                  <span className="notice-dot" />
                )}
              </button>
              {noticeOpen && (
                <div className="notice-panel">
                  <div className="section-title">
                    <h2>书房来信</h2>
                    <div className="notice-panel-actions">
                      <button
                        className="text-button"
                        onClick={async () => {
                          await mutate("/notifications", {}, "PATCH");
                          refresh();
                        }}
                      >
                        全部已读
                      </button>
                      <button
                        className="text-button"
                        onClick={async () => {
                          await mutate("/notifications/read", undefined, "DELETE");
                          refresh();
                        }}
                      >
                        清空已读
                      </button>
                    </div>
                  </div>
                  <ErrorBox message={notices.error} />
                  {notices.data?.items.length ? (
                    notices.data.items.map((n) => (
                      <Link
                        key={n.id}
                        className={`notice-item ${n.read ? "" : "unread"}`}
                        href={
                          /^\/(resources|topics|admin|checkins|me|users)(\/|$)/.test(
                            n.href,
                          )
                            ? n.href
                            : "/"
                        }
                        onClick={() => {
                          setNoticeOpen(false);
                          mutate("/notifications", { id: n.id }, "PATCH")
                            .then(refresh)
                            .catch(() => {});
                        }}
                      >
                        {n.text}
                        <small>
                          {new Date(n.createdAt).toLocaleString("zh-CN", {
                            timeZone: "Asia/Shanghai",
                          })}
                        </small>
                      </Link>
                    ))
                  ) : (
                    <p className="muted">暂时没有新消息。</p>
                  )}
                </div>
              )}
            </div>
            <Link className="top-avatar" href="/me" aria-label="我的主页">
              <Avatar
                name={user.nickname}
                userId={user.id}
                avatarUpdatedAt={user.avatarUpdatedAt}
                small
              />
            </Link>
          </div>
        </header>
        <main
          className={`main-content ${resourceMatch?.[2] ? "reader-main" : ""}`}
          key={path}
        >
          {content}
        </main>
        <footer className="site-footer">
          <BookOpen size={13} />
          留一点时间，给阅读与彼此。<span>仅书房成员可见</span>
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="移动导航">
        {[
          { href: "/", label: "今日", icon: LayoutGrid },
          { href: "/library", label: "书架", icon: Library },
          { href: "/notebook", label: "伴读", icon: Sparkles },
          { href: "/topics", label: "交流", icon: MessagesSquare },
          { href: "/me", label: "我的", icon: UserRound },
        ].map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={path === href ? "active" : ""}
          >
            <Icon size={21} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const payload = Object.fromEntries(f);
    if (register) {
      if (payload.password !== payload.confirmPassword) {
        setError("两次输入的密码不一致");
        return;
      }
      delete payload.confirmPassword;
    }
    setBusy(true);
    try {
      await mutate(
        register ? "/auth/register" : "/auth/login",
        payload,
      );
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <section className="login-story">
        <div className="brand">
          <span className="brand-symbol">
            <BookOpen size={25} />
          </span>
          <span>
            {process.env.NEXT_PUBLIC_APP_NAME || "书房"}
            <small>同学之间，分享所知</small>
          </span>
        </div>
        <div className="login-editorial">
          <p className="eyebrow">一间属于我们的线上书房</p>
          <h1>
            把好内容，
            <br className="desktop-break" />
            留在同学之间。
          </h1>
          <p>
            一份笔记，一本好书，一个值得讨论的问题。
            <br />
            在这里，遇见知识，也遇见同行的人。
          </p>
          <div className="login-books">
            <div>
              读书
              <br />
              <small>与世界相遇</small>
            </div>
            <div>
              学习
              <br />
              <small>把所知分享</small>
            </div>
            <div>
              交流
              <br />
              <small>让想法生长</small>
            </div>
          </div>
        </div>
        <p className="login-footnote">留一点时间，给阅读与彼此。</p>
      </section>
      <section className="login-form-side">
        <form className="login-form" onSubmit={submit}>
          <span className="badge">邀请制 · 同学社区</span>
          <h2>{register ? "认识一下，新同学" : "欢迎回到书房"}</h2>
          <p className="muted">
            {register
              ? "带上同学分享的邀请码，一起加入。"
              : "继续上次的阅读，看看同学们的新分享。"}
          </p>
          {register && (
            <Field label="邀请码">
              <input
                name="inviteCode"
                required
                autoComplete="off"
                placeholder="由书房管理员提供"
                maxLength={200}
              />
            </Field>
          )}
          <Field
            label="用户名"
            hint={
              register
                ? "2–32 位，支持中英文、数字或 . _ - @（不含空格）"
                : undefined
            }
          >
            <input
              name="username"
              required
              autoComplete="username"
              placeholder="你的登录用户名"
              minLength={2}
              maxLength={32}
            />
          </Field>
          {register && (
            <Field label="昵称">
              <input
                name="nickname"
                required
                placeholder="希望同学们怎么称呼你"
                maxLength={30}
              />
            </Field>
          )}
          <Field
            label="密码"
            hint={
              register
                ? "至少 10 位，建议组合使用字母、数字和符号。"
                : undefined
            }
          >
            <input
              type="password"
              name="password"
              autoComplete={register ? "new-password" : "current-password"}
              required
              minLength={register ? 10 : 1}
              maxLength={128}
              placeholder="输入密码"
            />
          </Field>
          {register && (
            <Field label="确认密码">
              <input
                type="password"
                name="confirmPassword"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
                placeholder="再次输入密码"
              />
            </Field>
          )}
          <ErrorBox message={error} />
          <button className="button full" disabled={busy}>
            {busy ? "正在打开…" : register ? "加入书房" : "进入书房"}
          </button>
          <p className="login-switch">
            {register ? "已经是书房成员？" : "第一次来到这里？"}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setRegister(!register);
                setError("");
              }}
            >
              {register ? "登录" : "使用邀请码加入"}
            </button>
          </p>
          <p className="privacy-note">资料、讨论与记录，仅向书房成员开放。</p>
        </form>
      </section>
    </div>
  );
}
