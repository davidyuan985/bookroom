"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Check,
  MessageCircle,
  Bookmark,
  Search,
  Lock,
} from "lucide-react";
import { FileTypeBadge, FileTypeIcon } from "./file-badge";
import {
  Resource,
  Topic,
  kinds,
  categories,
  dateText,
  sizeText,
  visibilityLabels,
} from "@/lib/models";

export function Avatar({
  name,
  userId,
  avatarUpdatedAt,
  small = false,
}: {
  name: string;
  userId?: string;
  avatarUpdatedAt?: string | null;
  small?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [userId, avatarUpdatedAt]);
  const version = avatarUpdatedAt ? new Date(avatarUpdatedAt).valueOf() : 0;
  const showImage = Boolean(userId && avatarUpdatedAt && !failed);
  return (
    <span className={`avatar ${small ? "small" : ""}`} aria-hidden="true">
      {showImage ? (
        <img
          src={`/api/avatars/${userId}?v=${version}`}
          alt=""
          onError={() => setFailed(true)}
        />
      ) : (
        name.slice(0, 1)
      )}
    </span>
  );
}
export function ErrorBox({ message }: { message?: string }) {
  return message ? (
    <div role="alert" className="error-box">
      {message}
    </div>
  ) : null;
}
export function Loading() {
  return (
    <div className="skeleton-shell" role="status" aria-label="正在打开书房…">
      <div className="skeleton-header">
        <span className="skeleton-block skeleton-eyebrow" />
        <span className="skeleton-block skeleton-title" />
        <span className="skeleton-block skeleton-sub" />
      </div>
      <div className="skeleton-grid">
        <div className="skeleton-card">
          <span className="skeleton-block skeleton-line" />
          <span className="skeleton-block skeleton-line short" />
        </div>
        <div className="skeleton-card">
          <span className="skeleton-block skeleton-line" />
          <span className="skeleton-block skeleton-line short" />
        </div>
      </div>
    </div>
  );
}
export function Empty({
  title = "这里还留着空白",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <BookOpen size={32} strokeWidth={1.2} />
      <h3>{title}</h3>
      <p>{children || "下一份值得分享的内容，也许就来自你。"}</p>
    </div>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="subtitle">{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function SectionTitle({
  title,
  href,
  link = "查看全部",
}: {
  title: string;
  href?: string;
  link?: string;
}) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {href && <Link href={href}>{link}</Link>}
    </div>
  );
}
export function BookCover({
  resource,
  large = false,
}: {
  resource: Resource;
  large?: boolean;
}) {
  const color =
    resource.kind === "LITERATURE"
      ? "rose"
      : resource.kind === "COURSE"
        ? "sage"
        : "sand";
  return (
    <div
      className={`book-cover ${color} ${large ? "large" : ""}`}
      aria-hidden="true"
    >
      <FileTypeBadge format={resource.format} compact />
      <span className="cover-title">{resource.title}</span>
      <span className="cover-line" />
      <span className="cover-author">
        {resource.author || kinds[resource.kind]}
      </span>
      <FileTypeIcon
        format={resource.format}
        className="cover-mark"
        size={large ? 54 : 30}
        strokeWidth={0.9}
      />
    </div>
  );
}
export function ResourceCard({
  resource,
  selectable = false,
  selected = false,
  onToggle,
}: {
  resource: Resource;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
}) {
  const inner = (
    <>
      {selectable && (
        <span
          className={`batch-checkbox ${selected ? "checked" : ""}`}
          aria-hidden="true"
        >
          {selected && <Check size={13} strokeWidth={2.5} />}
        </span>
      )}
      <BookCover resource={resource} />
      <div className="resource-info">
        <div className="resource-label">
          {resource.course?.name || kinds[resource.kind]}
          {resource.bookmarked && <Bookmark size={13} fill="currentColor" />}
        </div>
        {resource.recommendReason && (
          <span className="recommend-badge">{resource.recommendReason}</span>
        )}
        <h3>{resource.title}</h3>
        <p className="resource-author">
          {resource.author || resource.uploadedBy.nickname}
        </p>
        <p className="resource-desc">
          {resource.description || "打开看看这份同学分享的内容。"}
        </p>
        <div className="resource-meta">
          <span className="resource-meta-format">
            <FileTypeBadge format={resource.format} />
            <span>{sizeText(resource.fileSize)}</span>
          </span>
          <span>{dateText(resource.createdAt)}</span>
        </div>
      </div>
    </>
  );
  if (selectable) {
    return (
      <button
        type="button"
        className={`resource-card selectable ${selected ? "selected" : ""}`}
        aria-pressed={selected}
        onClick={onToggle}
      >
        {inner}
      </button>
    );
  }
  return (
    <Link href={`/resources/${resource.id}`} className="resource-card">
      {inner}
    </Link>
  );
}
export function TopicRow({ topic }: { topic: Topic }) {
  const canQuickRespond =
    topic.category === "MATERIAL_REQUEST" && !topic.resolved;
  return (
    <div className="topic-row">
      <Link className="topic-row-main-link" href={`/topics/${topic.id}`}>
        <Avatar name={topic.anonymous ? "匿" : topic.author.nickname} />
        <div className="topic-row-main">
          <div className="inline-meta">
            <span>{topic.anonymous ? "匿名同学" : topic.author.nickname}</span>
            {topic.anonymous && <span className="badge">匿名</span>}
            <span>{topic.course?.name || categories[topic.category]}</span>
            <span>{dateText(topic.createdAt)}</span>
          </div>
          <h3>
            {topic.resolved && <span className="badge resolved">已解决</span>}
            {topic.visibility && topic.visibility !== "MEMBERS" && (
              <span className="badge">
                <Lock size={11} /> {visibilityLabels[topic.visibility]}
              </span>
            )}
            {topic.title}
          </h3>
          <p>{topic.content}</p>
        </div>
      </Link>
      <div className="topic-row-side">
        {canQuickRespond && (
          <Link
            className="button secondary small"
            href={`/uploads?requestId=${topic.id}${topic.courseId ? "&courseId=" + topic.courseId : ""}`}
          >
            去上传回应
          </Link>
        )}
        <Link className="reply-count" href={`/topics/${topic.id}`}>
          <MessageCircle size={16} />
          {topic.commentCount}
        </Link>
      </div>
    </div>
  );
}
export function SearchBox({
  value,
  onChange,
  placeholder = "搜索书名、资料或关键词",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search-box">
      <Search size={18} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
