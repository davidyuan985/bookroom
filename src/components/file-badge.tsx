"use client";
import {
  AlignLeft,
  Atom,
  BookOpen,
  Cog,
  Cpu,
  FileSpreadsheet,
  FileText,
  FileType2,
  Headphones,
  Image as ImageIcon,
  Landmark,
  Languages,
  Presentation,
  Sigma,
  Sprout,
  TrendingUp,
} from "lucide-react";

const FORMAT_META: Record<
  string,
  { label: string; tone: string; Icon: typeof FileText }
> = {
  pdf: { label: "PDF", tone: "fmt-pdf", Icon: FileText },
  docx: { label: "DOCX", tone: "fmt-docx", Icon: FileType2 },
  epub: { label: "EPUB", tone: "fmt-epub", Icon: BookOpen },
  txt: { label: "TXT", tone: "fmt-txt", Icon: AlignLeft },
  ppt: { label: "PPT", tone: "fmt-pptx", Icon: Presentation },
  pptx: { label: "PPTX", tone: "fmt-pptx", Icon: Presentation },
  xlsx: { label: "XLSX", tone: "fmt-xlsx", Icon: FileSpreadsheet },
  mp3: { label: "MP3", tone: "fmt-mp3", Icon: Headphones },
  jpg: { label: "JPG", tone: "fmt-img", Icon: ImageIcon },
  png: { label: "PNG", tone: "fmt-img", Icon: ImageIcon },
  webp: { label: "WEBP", tone: "fmt-img", Icon: ImageIcon },
};

export function FileTypeIcon({
  format,
  size = 14,
  strokeWidth = 1.8,
  className = "",
}: {
  format: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const meta = FORMAT_META[format.toLowerCase()] ?? FORMAT_META.pdf;
  const Icon = meta.Icon;
  return <Icon size={size} strokeWidth={strokeWidth} className={className} />;
}

export function FileTypeBadge({
  format,
  compact = false,
}: {
  format: string;
  compact?: boolean;
}) {
  const key = format.toLowerCase();
  const meta = FORMAT_META[key] ?? {
    label: format.toUpperCase(),
    tone: "fmt-txt",
    Icon: FileText,
  };
  const Icon = meta.Icon;
  return (
    <span className={`file-type-badge ${meta.tone} ${compact ? "compact" : ""}`}>
      <Icon size={compact ? 10 : 12} strokeWidth={2} />
      {meta.label}
    </span>
  );
}

const COURSE_ICONS: Record<string, typeof BookOpen> = {
  math: Sigma,
  physics: Atom,
  engineering: Cog,
  cs: Cpu,
  english: Languages,
  agri: Sprout,
  humanities: Landmark,
  econ: TrendingUp,
  book: BookOpen,
};

export function CourseIcon({
  iconKey,
  size = 18,
  strokeWidth = 1.6,
  className = "",
}: {
  iconKey?: string | null;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const Icon = COURSE_ICONS[iconKey || "book"] ?? BookOpen;
  return <Icon size={size} strokeWidth={strokeWidth} className={className} />;
}
