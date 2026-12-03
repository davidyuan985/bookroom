import { z } from "zod";
import { CheckInType, Visibility } from "@prisma/client";
import { db } from "./db";
import { changePassword, userFields, type Member } from "./auth";
import { removeAvatar, uploadAvatar } from "./avatar";
import { body, id, json, limit, optionalText, textField } from "./http";
import { missing } from "./errors";
import { beijingDate } from "./security";

const entrySelect = {
  id: true,
  date: true,
  content: true,
  type: true,
  visibility: true,
  minutes: true,
  user: { select: { id: true, nickname: true } },
  createdAt: true,
} as const;
export async function account(req: Request, route: string, user: Member) {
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
      return json({ items });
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
          })
          .strict(),
      );
      const where = { userId: user.id, date: beijingDate() };
      return json(
        await db.checkIn.upsert({
          where: { userId_date: where },
          create: { ...data, ...where },
          update: { ...data, minutes: data.minutes ?? null },
          select: entrySelect,
        }),
      );
    }
    case "GET /quotes/today":
      return json({
        quote: await db.quote.findFirst({
          where: { date: { lte: beijingDate() } },
          orderBy: { date: "desc" },
        }),
      });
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
    default:
      return missing();
  }
}
