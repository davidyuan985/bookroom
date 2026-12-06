import { Category, Prisma, TargetType } from "@prisma/client";
import { z } from "zod";
import { db, type Tx, writeTransaction } from "./db";
import type { Member } from "./auth";
import { body, id, json, limit, textField } from "./http";
import { fail, missing } from "./errors";
import { commentDto, commentPage, commentSelect } from "./comment-page";
import {
  audienceIdsSchema,
  canAccessScopedItem,
  canManageScopedItem,
  type ScopedAccessItem,
  visibilitySchema,
  visibilityToDto,
} from "./visibility";

const courseBrief = { select: { id: true, name: true } } as const;
const author = {
  select: { id: true, username: true, nickname: true },
} as const;
const topicSelect = {
  id: true,
  title: true,
  content: true,
  category: true,
  requestedType: true,
  term: true,
  courseId: true,
  course: courseBrief,
  resolved: true,
  visibility: true,
  audienceIds: true,
  anonymous: true,
  authorId: true,
  createdAt: true,
  author,
  _count: { select: { comments: { where: { deleted: false } } } },
} as const;
function topicDto(
  {
    _count,
    authorId,
    ...topic
  }: Prisma.TopicGetPayload<{ select: typeof topicSelect }>,
  viewer?: Member,
) {
  return {
    ...topic,
    ...visibilityToDto(topic),
    author: topic.anonymous
      ? { id: "anonymous", username: "anonymous", nickname: "匿名同学" }
      : topic.author,
    isMine: viewer ? authorId === viewer.id : false,
    commentCount: _count.comments,
  };
}
const targetSchema = z.object({
  targetType: z.enum(["RESOURCE", "TOPIC"]),
  targetId: id,
});
type Target = z.infer<typeof targetSchema>;
function relation(target: Target) {
  return target.targetType === "TOPIC"
    ? { topicId: target.targetId }
    : { resourceId: target.targetId };
}
async function targetOwner(tx: Tx, target: Target, user: Member) {
  if (target.targetType === "TOPIC") {
    const topic = await tx.topic.findFirst({
      where: { id: target.targetId, hidden: false },
      select: { authorId: true, visibility: true, audienceIds: true },
    });
    if (!topic || !canAccessScopedItem(topic, user)) missing();
    return topic.authorId;
  }
  const resource = await tx.resource.findFirst({
    where: { id: target.targetId, status: "PUBLISHED" },
    select: { uploadedById: true, visibility: true, audienceIds: true },
  });
  if (!resource || !canAccessScopedItem(resource, user)) missing();
  return resource.uploadedById;
}
export async function notify(
  tx: Tx,
  user: Member,
  content: string,
  href: string,
  message: string,
  recipients: string[],
  courseId?: string | null,
  scope?: ScopedAccessItem,
  anonymous = false,
) {
  if (scope?.visibility === "PRIVATE") return;
  const names = [
    ...new Set(
      Array.from(
        content.matchAll(/(?:^|[^\w@])@([a-z0-9_]{3,32})(?!\w)/gi),
        (m) => m[1].toLowerCase(),
      ),
    ),
  ].slice(0, 32);
  const conditions: Prisma.UserWhereInput[] = [
    { id: { in: recipients } },
    { username: { in: names } },
  ];
  if (courseId) conditions.push({ follows: { some: { courseId } } });
  const users = await tx.user.findMany({
    where: { disabled: false, id: { not: user.id }, OR: conditions },
    select: { id: true, role: true },
  });
  const allowedUsers = scope
    ? users.filter((recipient) => canAccessScopedItem(scope, recipient))
    : users;
  if (allowedUsers.length)
    await tx.notification.createMany({
      data: allowedUsers.map((recipient) => ({
        userId: recipient.id,
        text: (anonymous ? "匿名同学" : user.nickname) + message,
        href,
      })),
    });
}

export async function community(
  req: Request,
  route: string,
  key: string,
  user: Member,
) {
  const url = new URL(req.url);
  switch (route) {
    case "GET /topics": {
      const q = z
        .string()
        .trim()
        .max(160)
        .parse(url.searchParams.get("q") ?? "");
      const courseId = id
        .optional()
        .parse(url.searchParams.get("courseId") || undefined);
      const contains = { contains: q };
      const where: Prisma.TopicWhereInput = { hidden: false, courseId };
      if (q) where.OR = [{ title: contains }, { content: contains }];
      if (user.role !== "ADMIN") {
        const scoped = await db.topic.findMany({
          where: {
            hidden: false,
            visibility: { not: "MEMBERS" },
            authorId: { not: user.id },
          },
          select: {
            id: true,
            authorId: true,
            visibility: true,
            audienceIds: true,
          },
        });
        const excludedIds = scoped
          .filter((t) => !canAccessScopedItem(t, user))
          .map((t) => t.id);
        if (excludedIds.length) where.id = { notIn: excludedIds };
      }
      return json({
        items: (
          await db.topic.findMany({
            where,
            select: topicSelect,
            take: limit(url),
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          })
        ).map((t) => topicDto(t, user)),
      });
    }
    case "GET /topics/:id": {
      const topic = await db.topic.findFirst({
        where: { id: key, hidden: false },
        select: topicSelect,
      });
      if (
        !topic ||
        !canAccessScopedItem(
          {
            authorId: topic.authorId,
            visibility: topic.visibility,
            audienceIds: topic.audienceIds,
          },
          user,
        )
      )
        missing();
      return json(topicDto(topic, user));
    }
    case "POST /topics": {
      const data = await body(
        req,
        z
          .object({
            title: textField(200),
            content: textField(20000),
            category: z.enum(Category),
            courseId: id.nullish(),
            requestedType: z.string().max(100).optional(),
            term: z.string().max(100).optional(),
            visibility: visibilitySchema.optional(),
            audienceIds: audienceIdsSchema.optional(),
            anonymous: z.boolean().optional(),
          })
          .strict(),
      );
      if (data.category === "MATERIAL_REQUEST" && !data.courseId)
        fail(400, "求资料需要选择课程");
      return json(
        await writeTransaction(async (tx) => {
          const topic = await tx.topic.create({
            data: {
              ...data,
              visibility: data.visibility ?? "MEMBERS",
              audienceIds: data.audienceIds ?? [],
              anonymous: Boolean(data.anonymous),
              authorId: user.id,
            },
            select: topicSelect,
          });
          await notify(
            tx,
            user,
            data.content,
            "/topics/" + topic.id,
            "发布了与你有关的新讨论",
            [],
            data.courseId,
            {
              authorId: user.id,
              visibility: topic.visibility,
              audienceIds: topic.audienceIds,
            },
            topic.anonymous,
          );
          return topicDto(topic, user);
        }),
      );
    }
    case "PATCH /topics/:id": {
      const data = await body(
        req,
        z
          .object({
            resolved: z.boolean().optional(),
            title: textField(200).optional(),
            content: textField(20000).optional(),
            visibility: visibilitySchema.optional(),
            audienceIds: audienceIdsSchema.optional(),
            anonymous: z.boolean().optional(),
          })
          .strict(),
      );
      const topic = await db.topic.findFirst({
        where: { id: key, hidden: false },
        select: { authorId: true },
      });
      if (!topic) missing();
      if (!canManageScopedItem({ authorId: topic.authorId }, user))
        fail(403, "仅作者或管理员可修改讨论");
      return json(
        topicDto(
          await db.topic.update({
            where: { id: key, hidden: false },
            data,
            select: topicSelect,
          }),
          user,
        ),
      );
    }
    case "DELETE /topics/:id": {
      const topic = await db.topic.findFirst({
        where: { id: key, hidden: false },
        select: { authorId: true },
      });
      if (!topic) missing();
      if (!canManageScopedItem({ authorId: topic.authorId }, user))
        fail(403, "仅作者或管理员可删除讨论");
      await db.topic.update({
        where: { id: key },
        data: { hidden: true },
      });
      return json({ ok: true });
    }
    case "GET /comments": {
      const target = targetSchema.parse(Object.fromEntries(url.searchParams));
      return json(
        await writeTransaction(async (tx) => {
          await targetOwner(tx, target, user);
          return commentPage(tx, relation(target), url, user);
        }, {}),
      );
    }
    case "POST /comments": {
      const data = await body(
        req,
        targetSchema
          .extend({
            parentId: id.nullish(),
            content: textField(10000),
            attachedResourceId: id.nullish(),
            anonymous: z.boolean().optional(),
          })
          .strict(),
      );
      return json(
        await writeTransaction(async (tx) => {
          const owner = await targetOwner(tx, data, user);
          const where = relation(data);
          let targetScope: ScopedAccessItem | undefined;
          if (data.targetType === "TOPIC") {
            const t = await tx.topic.findUnique({
              where: { id: data.targetId },
              select: { authorId: true, visibility: true, audienceIds: true },
            });
            if (t) targetScope = t;
          } else {
            const r = await tx.resource.findUnique({
              where: { id: data.targetId },
              select: { uploadedById: true, visibility: true, audienceIds: true },
            });
            if (r) targetScope = r;
          }
          if (data.attachedResourceId) {
            const attached = await tx.resource.findFirst({
              where: { id: data.attachedResourceId, status: "PUBLISHED" },
              select: {
                id: true,
                uploadedById: true,
                visibility: true,
                audienceIds: true,
              },
            });
            if (!attached || !canAccessScopedItem(attached, user))
              fail(400, "只能附上已发布资料");
          }
          const recipients = [owner];
          let parentId = data.parentId;
          if (data.parentId) {
            const selected = await tx.comment.findFirst({
              where: { ...where, id: data.parentId },
              select: {
                id: true,
                authorId: true,
                parent: { select: { id: true, authorId: true } },
              },
            });
            if (!selected) fail(400, "上级评论不属于此讨论");
            parentId = selected.parent?.id ?? selected.id;
            recipients.push(selected.authorId);
            if (selected.parent) recipients.push(selected.parent.authorId);
          }
          const comment = await tx.comment.create({
            data: {
              ...where,
              parentId,
              attachedResourceId: data.attachedResourceId,
              content: data.content,
              anonymous: Boolean(data.anonymous),
              authorId: user.id,
            },
            select: commentSelect,
          });
          const href =
            (data.targetType === "TOPIC" ? "/topics/" : "/resources/") +
            data.targetId +
            "#comment-" +
            comment.id;
          await notify(
            tx,
            user,
            data.content,
            href,
            "发表了与你有关的评论",
            recipients,
            undefined,
            targetScope,
            comment.anonymous,
          );
          return commentDto(comment, user);
        }),
      );
    }
    case "DELETE /comments/:id": {
      const comment = await db.comment.findUnique({
        where: { id: key },
        select: { authorId: true, topicId: true, resourceId: true },
      });
      if (!comment) missing();
      if (user.role !== "ADMIN") {
        await targetOwner(
          db,
          comment.topicId
            ? { targetType: "TOPIC", targetId: comment.topicId }
            : { targetType: "RESOURCE", targetId: comment.resourceId! },
          user,
        );
        if (comment.authorId !== user.id) fail(403, "仅作者或管理员可删除评论");
      }
      await db.comment.update({
        where: { id: key },
        data: { deleted: true, content: "" },
      });
      return json({ ok: true });
    }
    case "POST /reports": {
      const data = await body(
        req,
        z
          .object({
            targetType: z.enum(TargetType),
            targetId: id,
            reason: textField(1000),
            category: z
              .enum([
                "BAD_FILE",
                "WRONG_COURSE",
                "OUTDATED",
                "ANSWER_ERROR",
                "OTHER",
              ])
              .optional(),
          })
          .strict(),
      );
      await writeTransaction(async (tx) => {
        if (data.targetType === "COMMENT") {
          const c = await tx.comment.findFirst({
            where: { id: data.targetId, deleted: false },
            select: { topicId: true, resourceId: true },
          });
          if (!c) missing();
          await targetOwner(
            tx,
            c.topicId
              ? { targetType: "TOPIC", targetId: c.topicId }
              : { targetType: "RESOURCE", targetId: c.resourceId! },
            user,
          );
        } else
          await targetOwner(
            tx,
            {
              targetId: data.targetId,
              targetType: data.targetType,
            },
            user,
          );
        await tx.report.create({ data: { ...data, userId: user.id } });
      });
      return json({ ok: true });
    }
    default:
      return missing();
  }
}
