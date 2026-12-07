import { z } from "zod";
import type { Member } from "./auth";
import { db, writeTransaction } from "./db";
import { fail, missing } from "./errors";
import { body, id, json, textField } from "./http";

const NOTE_KINDS = ["QUIZ", "OUTLINE", "MISTAKES", "FORMULAS", "NOTE"] as const;

export async function listNotebookNotes(req: Request, user: Member) {
  const url = new URL(req.url);
  const courseId = id
    .optional()
    .parse(url.searchParams.get("courseId") || undefined);
  const rows = await db.notebookNote.findMany({
    where: {
      userId: user.id,
      ...(courseId ? { courseId } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 80,
    select: {
      id: true,
      courseId: true,
      title: true,
      kind: true,
      content: true,
      sourceIds: true,
      createdAt: true,
      course: { select: { id: true, name: true } },
    },
  });
  return json({
    items: rows.map((r) => ({
      id: r.id,
      courseId: r.courseId,
      courseName: r.course.name,
      title: r.title,
      kind: r.kind,
      content: r.content,
      sourceIds: Array.isArray(r.sourceIds) ? r.sourceIds : [],
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

export async function createNotebookNote(req: Request, user: Member) {
  const data = await body(
    req,
    z
      .object({
        courseId: id,
        title: textField(120),
        kind: z.enum(NOTE_KINDS).default("NOTE"),
        content: z.string().trim().min(1).max(32000),
        sourceIds: z.array(id).max(10).default([]),
      })
      .strict(),
  );

  const course = await db.course.findUnique({
    where: { id: data.courseId },
    select: { id: true, name: true },
  });
  if (!course) fail(404, "科目不存在");

  const created = await writeTransaction(async (tx) => {
    const existingCount = await tx.notebookNote.count({
      where: { userId: user.id, courseId: data.courseId },
    });
    if (existingCount >= 100) {
      fail(409, "单个科目的云端笔记最多保存 100 条，请先清理旧笔记");
    }
    return tx.notebookNote.create({
      data: {
        userId: user.id,
        courseId: data.courseId,
        title: data.title,
        kind: data.kind,
        content: data.content,
        sourceIds: data.sourceIds,
      },
      select: {
        id: true,
        courseId: true,
        title: true,
        kind: true,
        content: true,
        sourceIds: true,
        createdAt: true,
      },
    });
  });

  return new Response(
    JSON.stringify({
      note: {
        ...created,
        courseName: course.name,
        sourceIds: Array.isArray(created.sourceIds) ? created.sourceIds : [],
        createdAt: created.createdAt.toISOString(),
      },
    }),
    {
      status: 201,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "private, no-store",
      },
    },
  );
}

export async function deleteNotebookNote(noteId: string, user: Member) {
  const existing = await db.notebookNote.findUnique({
    where: { id: noteId },
    select: { id: true, userId: true },
  });
  if (!existing) missing();
  if (existing.userId !== user.id && user.role !== "ADMIN") {
    fail(403, "无权删除他人笔记");
  }
  await db.notebookNote.delete({ where: { id: noteId } });
  return json({ ok: true });
}
