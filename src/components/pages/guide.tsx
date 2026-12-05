"use client";
import Link from "next/link";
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
} from "lucide-react";
import { useApi } from "@/lib/api";

const PILLARS = [
  {
    icon: Library,
    tag: "STRUCTURED ARCHIVE",
    title: "按课程与考纲结构化沉淀",
    desc: "告别群聊文件过期和目录混乱。资料按课程、年份、题型与资料类型（课件/真题/解析/实验/笔记）规范归档，考前复习直奔主题。",
  },
  {
    icon: Sparkles,
    tag: "AI READING COMPANION",
    title: "AI 伴读与页码级原文溯源",
    desc: "每份文本资料都经过预提取切片，阅读页内置 AI 书童可针对当前文档提问、梳理知识点，并附带定位出处，点击即可跳回原页核对。",
  },
  {
    icon: Zap,
    tag: "CLEAN & BATCH",
    title: "零广告 · 原件直下与批量打包",
    desc: "没有弹窗广告与网盘限速。PDF / EPUB / DOCX / 图片支持在线阅读并记忆进度，MP3 听力与课件支持单份直下，也支持勾选多份资料一键打包 ZIP 下载。",
  },
  {
    icon: MessagesSquare,
    tag: "CAMPUS COMMUNITY",
    title: "学习记录与同学互助广场",
    desc: "在「成长记录」沉淀每日学习投入；遇到缺漏试卷、笔记或实验指导，可在交流广场发起「求资料」话题，由同学和管理员接力补充。",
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
    title: "在线阅读或原件直下",
    desc: "点击「开始阅读」即可沉浸式翻页与唤起 AI 伴读；若遇到 10MB 以上大型解析或 MP3 听力音频，推荐直接点击「下载原文件」保存到本地。",
    href: "/materials",
    cta: "浏览课程资料",
  },
  {
    num: "03",
    title: "讨论答疑与求资料互助",
    desc: "在「交流广场」围绕课程难点提问、分享复习心得，或发起「求资料」请求；也可以在「成长记录」写下每天的学习进度。",
    href: "/topics",
    cta: "逛逛交流广场",
  },
];

export function GuidePage() {
  const stats = useApi<{
    members: number;
    resources: number;
    topics: number;
    todayCheckIns: number;
  }>("/stats");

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
            <Link href="/materials" className="button">
              <BookOpen size={16} />
              浏览课程资料
            </Link>
            <Link href="/courses" className="button secondary">
              <Search size={16} />
              按科目查找
            </Link>
            <Link href="/publish?category=MATERIAL_REQUEST" className="button secondary">
              <MessagesSquare size={16} />
              发起求资料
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
              <strong>在线阅读与 AI 伴读</strong>
            </div>
            <p>
              支持 <strong>PDF、EPUB、DOCX、TXT 与常见图片</strong> 在线阅读并自动同步进度。首次打开十兆以上的大型 PDF 时，浏览器会按需拉取页面数据并渲染，稍等数秒即可流畅翻页；也可直接点击「下载原文件」离线使用。
            </p>
          </div>
          <div className="guide-tip-card">
            <div className="guide-tip-title">
              <Headphones size={17} />
              <strong>听力音频与演示文稿（纯下载）</strong>
            </div>
            <p>
              四六级听力 <strong>MP3</strong> 与 <strong>PPTX / XLSX</strong> 等文件采用纯原件直下模式，不消耗在线流媒体带宽，点开详情页即可一键高速下载到本地播放器或设备中反复精听。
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
            <Link href="/" className="button secondary">
              回到今日书房
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
