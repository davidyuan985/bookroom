export type User = {
  id: string;
  username: string;
  nickname: string;
  role: "ADMIN" | "MEMBER";
  major: string | null;
  year: string | null;
  bio: string | null;
  avatarUpdatedAt?: string | null;
  disabled: boolean;
};
export type Course = {
  id: string;
  slug: string;
  name: string;
  description: string;
  followed: boolean;
  resourceCount: number;
  aliases?: string[];
};
export type Resource = {
  id: string;
  title: string;
  kind: "COURSE" | "GENERAL" | "LITERATURE";
  author: string | null;
  description: string;
  source: string | null;
  tags: string[];
  courseId: string | null;
  course: { id: string; name: string } | null;
  format: string;
  fileSize: number;
  status: string;
  createdAt: string;
  publishedAt: string | null;
  bookmarked: boolean;
  uploadedBy: { id: string; nickname: string };
  materialType?: string;
  term?: string;
  teacher?: string;
  examYear?: number | null;
  examType?: string;
  answerStatus?: string;
  scope?: string;
  usageAdvice?: string;
  assets?: Asset[];
  totalSize?: number;
  job?: { id: string; status: string; error?: string | null } | null;
  suggestion?: Record<string, unknown> | null;
};
export type Asset = {
  id: string;
  resourceId: string;
  format: string;
  fileSize: number;
  order: number;
  fileName: string;
  complete?: boolean;
};
export type Pack = {
  id: string;
  title: string;
  description: string;
  term: string;
  updatedAt: string;
  author: { id: string; nickname: string };
  items: {
    resourceId: string;
    note: string;
    resource: { id: string; title: string; status: string };
  }[];
  missing: string[];
};
export const materialTypes: Record<string, string> = {
  SLIDES: "课件",
  NOTES: "笔记",
  SUMMARY: "课程总结",
  EXAM: "历年题",
  EXERCISE: "练习",
  LAB: "实验资料",
  OTHER: "其他",
};
export const answerLabels: Record<string, string> = {
  INCLUDED: "附答案",
  NONE: "无答案",
  UNKNOWN: "答案未注明",
};
export type Topic = {
  id: string;
  title: string;
  content: string;
  category: string;
  courseId: string | null;
  course: { id: string; name: string } | null;
  resolved: boolean;
  createdAt: string;
  author: { id: string; username: string; nickname: string };
  commentCount: number;
};
export type Comment = {
  id: string;
  content: string;
  createdAt: string;
  deleted: boolean;
  author: { id: string; username: string; nickname: string };
  parentId: string | null;
  replies: Comment[];
  attachedResource?: { id: string; title: string } | null;
};
export type CheckIn = {
  id: string;
  date: string;
  content: string;
  type: string;
  visibility: string;
  minutes: number | null;
  user: { id: string; nickname: string };
  createdAt: string;
};
export type Quote = {
  id: string;
  text: string;
  author: string;
  source: string | null;
  date: string;
};
export type Notice = {
  id: string;
  text: string;
  href: string;
  read: boolean;
  createdAt: string;
};
export type Progress = {
  format: "pdf" | "epub" | "txt" | "docx" | "pptx" | "xlsx" | "mp3" | "jpg" | "png" | "webp";
  position: string;
  percentage: number;
};
export const kinds: Record<string, string> = {
  COURSE: "课程资料",
  GENERAL: "通用资源",
  LITERATURE: "文章与书籍",
};
export const categories: Record<string, string> = {
  QUESTION: "学习求助",
  READING: "阅读讨论",
  WRITING: "文字交流",
  GENERAL: "同学闲谈",
  MATERIAL_REQUEST: "求资料",
};
export const checkTypes: Record<string, string> = {
  STUDY: "学习",
  READING: "阅读",
  WRITING: "写作",
  OTHER: "其他",
};
export function dateText(value: string) {
  return new Date(value).toLocaleDateString("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "long",
    day: "numeric",
  });
}
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function sizeText(n: number) {
  return n >= 1048576
    ? `${(n / 1048576).toFixed(1)} MB`
    : `${Math.ceil(n / 1024)} KB`;
}
