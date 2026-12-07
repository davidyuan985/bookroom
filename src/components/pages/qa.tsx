"use client";
import Link from "next/link";
import {
  HelpCircle,
  BookOpen,
  Sparkles,
  ShieldCheck,
  Lock,
  Moon,
  MessageSquarePlus,
  Compass,
} from "lucide-react";
import { PageTitle } from "../ui";

const QA_ITEMS = [
  {
    icon: BookOpen,
    tag: "READING & DOWNLOAD",
    q: "在线阅读打不开、加载慢，或者 MP3 / XLSX 怎么看？",
    a: "本站对 PDF / EPUB / DOCX / PPT / PPTX / TXT / 图片支持浏览器直接在线阅读，并自动保存页码与百分比进度。十兆以上扫描件或合集推荐直接点击详情页的「下载原文件」；多份资料可在课程页或书架页勾选「批量下载」一键打包成 ZIP。听力 MP3 与 XLSX 采用纯原件下载模式，点击下载即可用本地播放器或办公软件流畅使用。",
  },
  {
    icon: Sparkles,
    tag: "NOTEBOOK WORKSPACE",
    q: "新版 Notebook 伴读支持哪些能力？为什么多页教材会优先参考近邻页面？",
    a: "「Notebook 伴读」采用分步选课选来源 + 同屏预览 + AI 伴读设计：检索层采用 BM25 关键词匹配与当前阅读页「±1 近邻页面」连续性加权，确保大部头教材也能紧扣正在看的内容并强制标注 [片段ID] 溯源，减弱大模型幻觉。输入框内支持切换「重点梳理 / 自测出题 / 对比总结」模式胶囊，支持 KaTeX 数学公式渲染、自测题参考答案自动折叠，以及一键保存到「云端课程笔记」（可在右侧抽屉与个人主页 /me 查看）。每位同学每天全局限额 50 次（次日零点重置）；纯扫描 PDF 与音频可在左侧预览或下载，暂不参与文本检索。",
  },
  {
    icon: ShieldCheck,
    tag: "UPLOAD & SECURITY",
    q: "自己上传资料安全吗？文件类型找不到对应科目怎么办？",
    a: "允许上传的资料格式（PDF、EPUB、TXT、DOCX、PPT、PPTX、XLSX、MP3、JPG/PNG/WEBP）在上库与分片校验阶段都会经过严格的文件头魔数校验、ZIP 容器内嵌脚本检查、SVG 阻断与 SHA-256 一致性检查。在上传页（/uploads）的课程选择旁，现在可以直接点击「+ 新建科目」即时创建一/二级课程，不会清空已经选中的待传文件。",
  },
  {
    icon: Lock,
    tag: "VISIBILITY & DELETION",
    q: "话题和上传的资源可以删除吗？资料与话题的可见范围有什么区别？",
    a: "发布者本人与管理员均可随时删除自己发布的话题（Topic）与资源（Resource）。为保证学习资料库全员开放共建，上传的资源默认面向全体成员共享；而在「交流广场」发帖讨论时，你可以按 4 档设置可见范围：全员可见、仅自己与管理员可见、仅指定同学可见（白名单），或对指定同学隐藏（黑名单），无权成员即使拿到直链也无法查看。",
  },
  {
    icon: MessageSquarePlus,
    tag: "REQUESTS & RECOMMENDATIONS",
    q: "找不到某门课的历年题怎么办？「为你推荐」是如何计算的？",
    a: "可以在交流广场发起「求资料」话题并绑定课程，有该资料的同学可以直接点击求资料卡片上的「去上传回应」，上传完成后系统会自动回帖并通知你。主页「为你推荐」会综合你关注的课程、专业方向、收藏与阅读记录构建兴趣画像，优先展示契合且尚未读过的资料。",
  },
  {
    icon: Moon,
    tag: "THEME & VIEW SIZE",
    q: "怎么开启夜间护眼模式，或调整主页与书架卡片密度？",
    a: "点击右上角顶栏的「夜间 / 日间」图标即可全站切换护眼暗色主题并自动记住偏好；在主页与书架右上角可以使用「紧凑 / 标准 / 宽大」三档视图切换，方便在一屏浏览更多资料或沉浸阅读封面简介。",
  },
];

export function QAPage() {
  return (
    <div className="guide-page">
      <PageTitle
        eyebrow="FREQUENTLY ASKED QUESTIONS"
        title="书房常见问题（Q&A）"
        description="关于资料下载、Notebook 同屏伴读、私密可见与日常使用的快捷说明。"
        action={
          <div className="page-title-actions">
            <Link href="/guide" className="button secondary">
              <Compass size={16} />
              返回发布页指南
            </Link>
            <Link href="/notebook" className="button">
              <Sparkles size={16} />
              前往 Notebook
            </Link>
          </div>
        }
      />

      <div className="qa-grid">
        {QA_ITEMS.map((item, idx) => {
          const Icon = item.icon;
          return (
            <article key={item.tag} className="qa-card">
              <div className="qa-card-head">
                <span className="guide-icon-box">
                  <Icon size={18} />
                </span>
                <div>
                  <span className="guide-pillar-tag">
                    Q{idx + 1} · {item.tag}
                  </span>
                  <h3>{item.q}</h3>
                </div>
              </div>
              <p>{item.a}</p>
            </article>
          );
        })}
      </div>

      <section className="qa-placeholder">
        <div className="qa-placeholder-head">
          <HelpCircle size={18} />
          <strong>联系管理员 / 社群与更新说明（待正式发布后补充）</strong>
        </div>
        <p className="muted">
          此区块预留用于填写交流群二维码/群号、邀请码获取说明、站点镜像地址或版本更新公告。如有资料纠错或版权下架需求，目前也可直接点击任意资料或话题中的「反馈问题」按钮通知管理员。
        </p>
      </section>
    </div>
  );
}
