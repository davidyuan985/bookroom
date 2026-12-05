import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db, lock, writeTransaction } from "./db";
import { fail } from "./errors";
import { optionalText, textField } from "./http";
import { courseNameKey, stringArray } from "../lib/normalization";

function normalizeName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export const COURSE_ICON_KEYS = [
  "math",
  "physics",
  "engineering",
  "cs",
  "english",
  "agri",
  "humanities",
  "econ",
  "book",
] as const;

export const courseInput = z.strictObject({
  name: z.string().transform(normalizeName).pipe(textField(160)),
  description: optionalText(2000).optional(),
  aliases: z.array(textField(160)).max(30).optional(),
  iconKey: z.enum(COURSE_ICON_KEYS).optional(),
  parentId: z.string().uuid().nullable().optional(),
});

export function courseSelect(userId: string) {
  return {
    id: true,
    slug: true,
    name: true,
    description: true,
    aliases: true,
    iconKey: true,
    parentId: true,
    parent: { select: { id: true, name: true, iconKey: true } },
    children: {
      orderBy: { name: "asc" as const },
      select: {
        id: true,
        name: true,
        iconKey: true,
        _count: {
          select: { resources: { where: { status: "PUBLISHED" as const } } },
        },
      },
    },
    follows: { where: { userId }, select: { userId: true }, take: 1 },
    _count: {
      select: { resources: { where: { status: "PUBLISHED" as const } } },
    },
  } satisfies Prisma.CourseSelect;
}

type CourseView = Prisma.CourseGetPayload<{
  select: ReturnType<typeof courseSelect>;
}>;

export function courseDto({
  _count,
  follows,
  children,
  ...course
}: CourseView) {
  const mappedChildren = children.map((c) => ({
    id: c.id,
    name: c.name,
    iconKey: c.iconKey,
    resourceCount: c._count.resources,
  }));
  const childrenCount = mappedChildren.reduce(
    (sum, c) => sum + c.resourceCount,
    0,
  );
  return {
    ...course,
    aliases: stringArray(course.aliases),
    children: mappedChildren,
    resourceCount: _count.resources + childrenCount,
    followed: follows.length > 0,
  };
}

export async function createCourse(
  userId: string,
  data: z.infer<typeof courseInput> & { slug?: string },
) {
  return writeTransaction(async (tx) => {
    await lock(tx, 7);
    const key = courseNameKey(data.name);
    if (
      await tx.course.findUnique({
        where: { nameKey: key },
        select: { id: true },
      })
    ) {
      fail(409, "同名课程已存在");
    }
    if (data.parentId) {
      const parent = await tx.course.findUnique({
        where: { id: data.parentId },
        select: { id: true, parentId: true },
      });
      if (!parent) fail(400, "所属一级学科不存在");
      if (parent.parentId) fail(400, "仅支持两级父子科目树");
    }
    const id = randomUUID();
    const course = await tx.course.create({
      data: {
        ...data,
        nameKey: key,
        id,
        slug: data.slug ?? "course-" + id,
        follows: { create: { userId } },
      },
      select: courseSelect(userId),
    });
    return courseDto(course);
  });
}
