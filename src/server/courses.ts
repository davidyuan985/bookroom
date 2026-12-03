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

export const courseInput = z.strictObject({
  name: z.string().transform(normalizeName).pipe(textField(160)),
  description: optionalText(2000).optional(),
  aliases: z.array(textField(160)).max(30).optional(),
});

export function courseSelect(userId: string) {
  return {
    id: true,
    slug: true,
    name: true,
    description: true,
    aliases: true,
    follows: { where: { userId }, select: { userId: true }, take: 1 },
    _count: {
      select: { resources: { where: { status: "PUBLISHED" as const } } },
    },
  } as const;
}

type CourseView = Prisma.CourseGetPayload<{
  select: ReturnType<typeof courseSelect>;
}>;

export function courseDto({ _count, follows, ...course }: CourseView) {
  return {
    ...course,
    aliases: stringArray(course.aliases),
    resourceCount: _count.resources,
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
