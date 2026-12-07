"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Compass,
  Download,
  Library,
  MessagesSquare,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
  ArrowRight,
  FileText,
  Headphones,
  HelpCircle,
  Moon,
  Check,
} from "lucide-react";
import { useApi, mutate } from "@/lib/api";
import type { User } from "@/lib/models";

const PILLARS = [
  {
    icon: Library,
    tag: "STRUCTURED ARCHIVE",
    title: "按课程与考纲结构化沉淀",
    desc: "告别群聊文件过期和目录混乱。资料按课程、年份、题型与资料类型（课件/真题/解析/实验/笔记）规范归档，考前复习直奔主题。",
  },
  {
    icon: Sparkles,
    tag: "GROUNDED IN YOUR COURSE",
    title: "强溯源伴读 · BM25 检索与笔记沉淀",
    desc: "在「Notebook 伴读」紧扣本校课件、真题与教材原文切片作答并强制标注 [片段ID] 溯源，显著减弱通用大模型幻觉。支持 BM25 + 近邻页面优先检索、KaTeX 公式渲染、自测题参考答案折叠，以及一键保存至云端课程笔记。",
  },
  {
    icon: Zap,
    tag: "CLEAN & BATCH",
    title: "零广告 · 全格式在线阅读与批量打包",
    desc: "没有弹窗广告与网盘限速。PDF / EPUB / DOCX / PPT / PPTX / TXT / 图片均支持在线阅读并记忆进度，MP3 与 XLSX 支持原件直下，也支持勾选多份资料一键打包 ZIP 下载。",
  },
  {
    icon: ShieldCheck,
    tag: "PRIVACY & SECURITY",
    title: "安全校验与开放共享",
    desc: "上传文件经过文件头魔数与容器脚本检查；资料默认全员共享共建，交流话题支持「全员 / 私密 / 白名单 / 黑名单」四档可见范围，并可随时自主删除。",
  },
];

const STEPS = [
  {
    num: "01",
    title: "关注课程或全局检索",
    desc: "在「科目与复习」中关注自己本学期修读的课程，或直接用顶部搜索框按课程名、考试年份（如 2024）、标签精准筛选。",
    href: "/courses",
    cta: "去选课与浏览",
  },
  {
    num: "02",
    title: "同屏伴读、自测与云端笔记",
    desc: "在线翻页可自动记忆进度；打开「Notebook 伴读」可分步选课与来源，使用「重点梳理 / 自测出题 / 对比总结」胶囊指令、KaTeX 公式渲染与答案折叠自测，并一键沉淀到云端课程笔记。",
    href: "/notebook",
    cta: "进入 Notebook 伴读",
  },
  {
    num: "03",
    title: "求资料互助与个性主页",
    desc: "可在「交流广场」发起带可见权限的讨论或求资料（也可点击卡片直传回应）；主页可区分关注课程，并在顶栏随时切换白天/夜间模式与视图大小。",
    href: "/qa",
    cta: "查看常见问题 Q&A",
  },
];

export function GuidePage({
  user,
  onSeen,
}: {
  user?: User;
  onSeen?: () => void;
}) {
  const router = useRouter();
  const [marking, setMarking] = useState(false);
  const stats = useApi<{
    members: number;
    resources: number;
    topics: number;
    todayCheckIns: number;
  }>("/stats");

  async function enterHome() {
    if (marking) return;
    setMarking(true);
    try {
      await mutate("/me/guide-seen", {});
      onSeen?.();
    } catch {
      // Allow navigation even if transient error
    } finally {
      setMarking(false);
      router.push("/");
    }
  }

  return (
    <div className="guide-page">
      <section className="guide-hero">
        <div className="guide-hero-copy">
          <span className="guide-eyebrow">
            <Compass size={14} />
            BOOKROOM · 站点发布页与使用指南
          </span>
          <h1>让每一份好资料，都不再沉没在群聊与过期链接里</h1>
          <p className="guide-lead">
            「书房」是一个面向校内同学的轻量级学习资料共享与阅读社区。我们把零散的课件、历年真题、实验讲义与经典读物整理成可检索、可伴读、可直连下载的长期知识库。
          </p>
          <div className="guide-hero-actions">
            {user && !user.guideSeenAt ? (
              <button
                type="button"
                className="button"
                disabled={marking}
                onClick={enterHome}
              >
                <Check size={16} />
                {marking ? "正在进入…" : "我已了解，开始探索书房主页"}
              </button>
            ) : (
              <Link href="/materials" className="button">
                <BookOpen size={16} />
                浏览课程资料
              </Link>
            )}
            <Link href="/notebook" className="button secondary">
              <Sparkles size={16} />
              Notebook 伴读工作台
            </Link>
            <Link href="/qa" className="button secondary">
              <HelpCircle size={16} />
              常见问题 Q&amp;A
            </Link>
            <Link href="/courses" className="button secondary">
              <Search size={16} />
              按科目查找
            </Link>
          </div>
        </div>
        <div className="guide-metrics" aria-label="站点实时概况">
          <div className="guide-metric">
            <strong>{stats.data?.resources ?? "—"}</strong>
            <span>已收录共享资料</span>
          </div>
          <div className="guide-metric">
            <strong>{stats.data?.members ?? "—"}</strong>
            <span>位同校书房成员</span>
          </div>
          <div className="guide-metric">
            <strong>{stats.data?.topics ?? "—"}</strong>
            <span>个学习交流话题</span>
          </div>
          <div className="guide-metric">
            <strong>2 级</strong>
            <span>学科与科目分类</span>
          </div>
        </div>
      </section>

      <section className="guide-section">
        <div className="section-title">
          <h2>
            为什么选择「书房」
            <span className="tiny-label">CORE ADVANTAGES</span>
          </h2>
          <Link href="/">返回今日书房</Link>
        </div>
        <div className="guide-pillars">
          {PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="guide-pillar-card">
                <div className="guide-pillar-head">
                  <span className="guide-icon-box">
                    <Icon size={18} strokeWidth={1.7} />
                  </span>
                  <span className="guide-pillar-tag">{item.tag}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="guide-section">
        <div className="section-title">
          <h2>
            三步快速上手
            <span className="tiny-label">QUICK START</span>
          </h2>
        </div>
        <div className="guide-steps">
          {STEPS.map((step) => (
            <div key={step.num} className="guide-step-card">
              <span className="guide-step-num">{step.num}</span>
              <h3>{step.title}</h3>
              <p>{step.desc}</p>
              <Link href={step.href} className="guide-step-link">
                {step.cta}
                <ArrowRight size={14} />
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="guide-section">
        <div className="section-title">
          <h2>
            文件格式与使用贴士
            <span className="tiny-label">FORMATS &amp; TIPS</span>
          </h2>
        </div>
        <div className="guide-tips-grid">
          <div className="guide-tip-card">
            <div className="guide-tip-title">
              <FileText size={17} />
              <strong>在线阅读、公式自测与额度说明</strong>
            </div>
            <p>
              支持 <strong>PDF、EPUB、DOCX、PPT / PPTX、TXT 与图片</strong> 在线阅读与进度同步；Notebook 伴读支持 <strong>KaTeX 公式渲染</strong>、<strong>自测题参考答案折叠</strong> 与 <strong>云端课程笔记保存</strong>，每位同学设置 <strong>每天全局 50 次</strong> 提问上限（零点重置），保障所有同学稳定可用。
            </p>
          </div>
          <div className="guide-tip-card">
            <div className="guide-tip-title">
              <Headphones size={17} />
              <strong>听力音频与表格原件（纯下载）</strong>
            </div>
            <p>
              四六级听力 <strong>MP3</strong> 与 <strong>XLSX</strong> 表格采用纯原件直下模式，不消耗在线流媒体带宽，点开详情页即可一键高速下载到本地播放器或办公软件中使用。
            </p>
          </div>
          <div className="guide-tip-card">
            <div className="guide-tip-title">
              <ShieldCheck size={17} />
              <strong>安全与共建规范</strong>
            </div>
            <p>
              本站仅面向校内成员开放，所有入库文件均经过格式校验与体积限制保护。如果你有更清晰的试卷、笔记或补充资料，欢迎通过「求资料 / 维护入口」共同完善书架。
            </p>
          </div>
        </div>
        <div className="guide-footer-cta">
          <div>
            <strong>准备好了吗？</strong>
            <span>去课程书架挑选你需要的第一份资料，或按科目批量打包下载。</span>
          </div>
          <div className="guide-footer-btns">
            <Link href="/materials" className="button">
              <Download size={16} />
              进入资料库
            </Link>
            <Link href="/qa" className="button secondary">
              <Moon size={16} />
              查看 Q&amp;A 说明
            </Link>
            <Link href="/" className="button secondary">
              回到今日书房
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
