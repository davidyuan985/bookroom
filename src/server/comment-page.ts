import { type Prisma } from "@prisma/client";
import { z } from "zod";
import type { Tx } from "./db";
import { id, limit } from "./http";
import { missing } from "./errors";

export const commentSelect = {
  id: true,
  parentId: true,
  content: true,
  attachedResource: { select: { id: true, title: true, status: true } },
  createdAt: true,
  deleted: true,
  author: { select: { id: true, username: true, nickname: true } },
} as const;

type Row = Prisma.CommentGetPayload<{ select: typeof commentSelect }>;
type Comment = Row & { replies: Comment[] };

export function commentDto(row: Row): Comment {
  return {
    ...row,
    attachedResource:
      !row.deleted && row.attachedResource?.status === "PUBLISHED"
        ? row.attachedResource
        : null,
    content: row.deleted ? "此评论已删除" : row.content,
    replies: [],
  };
}

export async function commentPage(
  tx: Tx,
  where: Prisma.CommentWhereInput,
  url: URL,
) {
  const pageSize = limit(url);
  let offset = z.coerce
    .number()
    .int()
    .nonnegative()
    .parse(url.searchParams.get("offset") ?? 0);
  const anchor = id
    .optional()
    .parse(url.searchParams.get("anchor") ?? undefined);
  const total = await tx.comment.count({ where });

  if (anchor) {
    const match = await tx.comment.findFirst({
      where: { ...where, id: anchor },
      select: { id: true, createdAt: true },
    });
    if (!match) missing();
    const index = await tx.comment.count({
      where: {
        ...where,
        OR: [
          { createdAt: { lt: match.createdAt } },
          { createdAt: match.createdAt, id: { lt: match.id } },
        ],
      },
    });
    offset = Math.floor(index / pageSize) * pageSize;
  } else if (offset >= total) {
    offset = Math.floor(Math.max(0, total - 1) / pageSize) * pageSize;
  }

  const orderBy = [
    { createdAt: "asc" },
    { id: "asc" },
  ] satisfies Prisma.CommentOrderByWithRelationInput[];
  const page = await tx.comment.findMany({
    where,
    orderBy,
    skip: offset,
    take: pageSize,
    select: commentSelect,
  });
  const ids = new Set(page.map((row) => row.id));
  const missingParents = new Set<string>();
  for (const row of page) {
    if (row.parentId && !ids.has(row.parentId))
      missingParents.add(row.parentId);
  }
  const parents = missingParents.size
    ? await tx.comment.findMany({
        where: { ...where, id: { in: [...missingParents] } },
        orderBy,
        select: commentSelect,
      })
    : [];
  const rows = [...parents, ...page].sort(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
  const nodes = new Map(rows.map((row) => [row.id, commentDto(row)]));
  const items: Comment[] = [];
  for (const node of nodes.values()) {
    if (node.parentId) nodes.get(node.parentId)?.replies.push(node);
    else items.push(node);
  }
  return {
    items,
    total,
    offset,
    nextOffset: offset + pageSize < total ? offset + pageSize : null,
    prevOffset: offset ? Math.max(0, offset - pageSize) : null,
  };
}
