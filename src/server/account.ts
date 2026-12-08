import { z } from "zod";
import { CheckInType, Visibility } from "@prisma/client";
import { db } from "./db";
import { changePassword, userFields, type Member } from "./auth";
import { removeAvatar, uploadAvatar } from "./avatar";
import { body, id, json, limit, optionalText, textField } from "./http";
import { fail, missing } from "./errors";
import { beijingDate } from "./security";
import {
  computeFortune,
  drawQuoteForUser,
  getCheckInStats,
} from "./fortune";
import { resourceDto, resourceSelect } from "./library";
import { canAccessScopedItem } from "./visibility";
import { dayStart } from "./resource-fields";
import {
  assertUserCheckinImagesExist,
  parseCheckinImageKeys,
} from "./checkin-images";

const entrySelect = {
  id: true,
  date: true,
  content: true,
  type: true,
  visibility: true,
  minutes: true,
  imageKeys: true,
  user: { select: { id: true, nickname: true } },
  createdAt: true,
} as const;

function formatCheckIn<T extends { imageKeys: string }>(row: T) {
  return {
    ...row,
    imageKeys: parseCheckinImageKeys(row.imageKeys),
  };
}
export async function account(
  req: Request,
  route: string,
  user: Member,
  key = "",
) {
  const url = new URL(req.url);
  switch (route) {
    case "GET /me":
      return json({ user });
    case "PATCH /me": {
      const data = await body(
        req,
        z
          .object({
            nickname: textField(60).optional(),
            major: optionalText(100).nullish(),
            year: optionalText(40).nullish(),
            bio: optionalText(1000).nullish(),
          })
          .strict(),
      );
      return json({
        user: await db.user.update({
          where: { id: user.id },
          data,
          select: userFields,
        }),
      });
    }
    case "POST /me/password":
      return await changePassword(req, user);
    case "POST /me/avatar":
      return await uploadAvatar(req, user);
    case "DELETE /me/avatar":
      return await removeAvatar(user);
    case "POST /me/guide-seen":
      return json({
        user: await db.user.update({
          where: { id: user.id },
          data: { guideSeenAt: user.guideSeenAt ?? new Date() },
          select: userFields,
        }),
      });
    case "GET /me/ai-quota": {
      const used = await db.aiAttempt.count({
        where: { userId: user.id, createdAt: { gte: dayStart() } },
      });
      return json({
        used,
        limit: 50,
        remaining: Math.max(0, 50 - used),
      });
    }
    case "GET /me/recent-reading": {
      const rows = await db.progress.findMany({
        where: {
          userId: user.id,
          resource: { status: "PUBLISHED" },
        },
        orderBy: [{ resource: { publishedAt: "desc" } }],
        take: 12,
        select: {
          format: true,
          position: true,
          percentage: true,
          resource: { select: resourceSelect(user.id) },
        },
      });
      const items = rows
        .filter((row) => canAccessScopedItem(row.resource, user))
        .slice(0, 3)
        .map((row) => ({
          format: row.format,
          position: row.position,
          percentage: row.percentage,
          resource: resourceDto(row.resource),
        }));
      return json({ items });
    }
    case "GET /users/directory": {
      const q = z
        .string()
        .trim()
        .max(80)
        .parse(url.searchParams.get("q") ?? "");
      const today = beijingDate();
      const rows = await db.user.findMany({
        where: {
          disabled: false,
          ...(q
            ? {
                OR: [
                  { username: { contains: q.toLowerCase() } },
                  { nickname: { contains: q } },
                  { major: { contains: q } },
                ],
              }
            : {}),
        },
        orderBy: [{ nickname: "asc" }, { username: "asc" }],
        take: 40,
        select: {
          id: true,
          username: true,
          nickname: true,
          major: true,
          year: true,
          bio: true,
          avatarUpdatedAt: true,
          _count: {
            select: {
              checkins: { where: { visibility: "MEMBERS" } },
              follows: true,
            },
          },
          checkins: {
            where: { date: today, visibility: "MEMBERS" },
            take: 1,
            select: { id: true, content: true, type: true, minutes: true },
          },
        },
      });
      return json({
        items: rows.map((u) => ({
          id: u.id,
          username: u.username,
          nickname: u.nickname,
          major: u.major,
          year: u.year,
          bio: u.bio,
          avatarUpdatedAt: u.avatarUpdatedAt,
          publicCheckInCount: u._count.checkins,
          followedCount: u._count.follows,
          todayCheckIn: u.checkins[0] ?? null,
        })),
      });
    }
    case "GET /users/:id": {
      if (!key) missing();
      const target = await db.user.findFirst({
        where: { id: key, disabled: false },
        select: {
          id: true,
          username: true,
          nickname: true,
          role: true,
          major: true,
          year: true,
          bio: true,
          avatarUpdatedAt: true,
          createdAt: true,
        },
      });
      if (!target) missing();

      const today = beijingDate();
      const isSelf = key === user.id;
      const [
        checkInStats,
        recentCheckIns,
        follows,
        resourceCandidates,
        topicCandidates,
        publishedResourcesCount,
        topicsCount,
      ] = await Promise.all([
        getCheckInStats(key, today),
        db.checkIn.findMany({
          where: {
            userId: key,
            ...(isSelf ? {} : { visibility: "MEMBERS" as const }),
          },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          take: 45,
          select: {
            id: true,
            date: true,
            content: true,
            type: true,
            visibility: true,
            minutes: true,
            createdAt: true,
          },
        }),
        db.follow.findMany({
          where: { userId: key },
          select: {
            course: { select: { id: true, name: true, iconKey: true } },
          },
        }),
        db.resource.findMany({
          where: { uploadedById: key, status: "PUBLISHED" },
          orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
          take: 12,
          select: resourceSelect(user.id),
        }),
        db.topic.findMany({
          where: { authorId: key, hidden: false },
          orderBy: [{ createdAt: "desc" }],
          take: 12,
          select: {
            id: true,
            title: true,
            content: true,
            category: true,
            courseId: true,
            course: { select: { id: true, name: true } },
            resolved: true,
            visibility: true,
            audienceIds: true,
            authorId: true,
            createdAt: true,
            _count: { select: { comments: { where: { deleted: false } } } },
          },
        }),
        db.resource.count({
          where: { uploadedById: key, status: "PUBLISHED" },
        }),
        db.topic.count({
          where: { authorId: key, hidden: false },
        }),
      ]);

      const recentResources = resourceCandidates
        .filter((r) => canAccessScopedItem(r, user))
        .slice(0, 6)
        .map(resourceDto);
      const recentTopics = topicCandidates
        .filter((t) => canAccessScopedItem(t, user))
        .slice(0, 5)
        .map(({ _count, authorId: _a, visibility: _v, audienceIds: _aud, ...t }) => ({
          ...t,
          author: {
            id: target.id,
            username: target.username,
            nickname: target.nickname,
          },
          commentCount: _count.comments,
        }));
      const totalMinutes = recentCheckIns.reduce(
        (sum, c) => sum + (c.minutes ?? 0),
        0,
      );

      return json({
        member: target,
        stats: {
          checkedIn: checkInStats.checkedIn,
          streak: checkInStats.streak,
          totalDays: checkInStats.totalDays,
          totalMinutes,
          followedCoursesCount: follows.length,
          publishedResourcesCount,
          topicsCount,
        },
        followedCourses: follows.map((f) => f.course),
        recentCheckIns,
        recentResources,
        recentTopics,
      });
    }
    case "POST /users/:id/encourage": {
      if (!key) missing();
      if (key === user.id) fail(400, "不能给自己发送加油");
      const target = await db.user.findFirst({
        where: { id: key, disabled: false },
        select: { id: true, nickname: true },
      });
      if (!target) missing();
      const data = await body(
        req,
        z
          .object({
            message: optionalText(120).optional(),
          })
          .strict(),
      );
      const prefix = `${user.nickname} 为你的学习轨迹加油`;
      const recent = await db.notification.findFirst({
        where: {
          userId: key,
          text: { startsWith: prefix },
          createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
        },
        select: { id: true },
      });
      if (recent) return json({ ok: true, alreadySent: true });
      await db.notification.create({
        data: {
          userId: key,
          text: `${prefix}：${data.message?.trim() || "今天也在认真学习，一起加油 ✨"}`,
          href: `/users/${user.id}`,
        },
      });
      return json({ ok: true, alreadySent: false });
    }
    case "GET /stats": {
      const [members, resources, topics, todayCheckIns] = await Promise.all([
        db.user.count({ where: { disabled: false } }),
        db.resource.count({ where: { status: "PUBLISHED" } }),
        db.topic.count({ where: { hidden: false } }),
        db.checkIn.count({
          where: { date: beijingDate(), visibility: "MEMBERS" },
        }),
      ]);
      return json({ members, resources, topics, todayCheckIns });
    }
    case "GET /checkins": {
      const where =
        url.searchParams.get("mine") === "1"
          ? { userId: user.id }
          : { OR: [{ visibility: "MEMBERS" as const }, { userId: user.id }] };
      const items = await db.checkIn.findMany({
        where,
        take: limit(url),
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        select: entrySelect,
      });
      return json({ items: items.map(formatCheckIn) });
    }
    case "POST /checkins": {
      const data = await body(
        req,
        z
          .object({
            content: textField(3000),
            type: z.enum(CheckInType),
            visibility: z.enum(Visibility),
            minutes: z.number().int().min(0).max(1440).nullish(),
            imageKeys: z.array(z.string().uuid()).max(3).optional(),
          })
          .strict(),
      );
      const imageKeys = data.imageKeys ?? [];
      if (imageKeys.length) {
        await assertUserCheckinImagesExist(user.id, imageKeys);
      }
      const payload = {
        content: data.content,
        type: data.type,
        visibility: data.visibility,
        minutes: data.minutes ?? null,
        imageKeys: JSON.stringify(imageKeys),
      };
      const where = { userId: user.id, date: beijingDate() };
      const saved = await db.checkIn.upsert({
        where: { userId_date: where },
        create: { ...payload, ...where },
        update: payload,
        select: entrySelect,
      });
      return json(formatCheckIn(saved));
    }
    case "GET /quotes/today": {
      const today = beijingDate();
      const stats = await getCheckInStats(user.id, today);
      if (!stats.checkedIn) {
        return json({
          checkedIn: false,
          streak: stats.streak,
          totalDays: stats.totalDays,
          fortune: null,
          quote: null,
        });
      }
      const [fortune, quote] = await Promise.all([
        Promise.resolve(
          computeFortune(user.id, today, stats.streak, stats.totalDays),
        ),
        drawQuoteForUser(user.id, today),
      ]);
      return json({
        checkedIn: true,
        streak: stats.streak,
        totalDays: stats.totalDays,
        fortune,
        quote,
      });
    }
    case "POST /quotes/checkin": {
      const today = beijingDate();
      await db.checkIn.upsert({
        where: { userId_date: { userId: user.id, date: today } },
        create: {
          userId: user.id,
          date: today,
          content: "已完成今日书房签到",
          type: "STUDY",
          visibility: "MEMBERS",
        },
        update: {},
      });
      const stats = await getCheckInStats(user.id, today);
      const [fortune, quote] = await Promise.all([
        Promise.resolve(
          computeFortune(user.id, today, stats.streak, stats.totalDays),
        ),
        drawQuoteForUser(user.id, today),
      ]);
      return json({
        checkedIn: true,
        streak: stats.streak,
        totalDays: stats.totalDays,
        fortune,
        quote,
      });
    }
    case "GET /notifications":
      return json({
        items: await db.notification.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: limit(url),
          select: {
            id: true,
            text: true,
            href: true,
            read: true,
            createdAt: true,
          },
        }),
      });
    case "PATCH /notifications": {
      const data = await body(req, z.object({ id: id.optional() }).strict());
      await db.notification.updateMany({
        where: { userId: user.id, id: data.id },
        data: { read: true },
      });
      return json({ ok: true });
    }
    case "DELETE /notifications/read": {
      await db.notification.deleteMany({
        where: { userId: user.id, read: true },
      });
      return json({ ok: true });
    }
    default:
      return missing();
  }
}
