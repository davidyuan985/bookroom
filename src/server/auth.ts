import { z } from "zod";
import { db, lock, type Tx , writeTransaction} from "./db";
import { appUrl, body, json, password, textField, username } from "./http";
import { digest, hashPassword, token, verifyPassword } from "./security";
import { fail } from "./errors";
import type { Prisma } from "@prisma/client";

export const userFields = {
  id: true,
  username: true,
  nickname: true,
  role: true,
  major: true,
  year: true,
  bio: true,
  avatarUpdatedAt: true,
  guideSeenAt: true,
  disabled: true,
} as const;
export type Member = Prisma.UserGetPayload<{ select: typeof userFields }>;
const cookieName = "bookroom_session";
const sessionSeconds = 30 * 86400;
const dummyHash = ["s2", "0".repeat(32), "0".repeat(128)].join("$");

function cookie(raw: string, age: number) {
  const secure = new URL(appUrl()).protocol === "https:" ? "; Secure" : "";
  return (
    cookieName +
    "=" +
    raw +
    "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" +
    age +
    secure
  );
}
function sessionHash(req: Request) {
  const value = req.headers
    .get("cookie")
    ?.split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  return value && /^[\w-]{43}$/.test(value) ? digest(value) : null;
}
export async function member(req: Request) {
  const hash = sessionHash(req);
  if (!hash) fail(401, "请先登录");
  const session = await db.session.findFirst({
    where: { hash, expiresAt: { gt: new Date() }, user: { disabled: false } },
    select: { user: { select: userFields } },
  });
  if (!session) fail(401, "登录已失效");
  return session.user;
}
export async function importer(req: Request, client: Tx = db) {
  const raw = /^Bearer ([\w-]{43})$/i.exec(
    req.headers.get("authorization") ?? "",
  )?.[1];
  if (!raw) fail(401, "需要导入令牌");
  const owner = await client.importToken.findFirst({
    where: {
      hash: digest(raw),
      revoked: false,
      owner: { disabled: false, role: "ADMIN" },
    },
    select: { ownerId: true },
  });
  if (!owner) fail(401, "导入令牌无效");
  return owner.ownerId;
}
async function newSession(tx: Tx, userId: string) {
  const raw = token();
  await tx.session.create({
    data: {
      hash: digest(raw),
      userId,
      expiresAt: new Date(Date.now() + sessionSeconds * 1000),
    },
  });
  return cookie(raw, sessionSeconds);
}

// Bound the expensive password work on the small single-instance host.
const authWindows = new Map<string, { expires: number; count: number }>();
let active = 0;
async function boundedAuth<T>(key: string, work: () => Promise<T>) {
  const now = Date.now();
  for (const [name, entry] of authWindows)
    if (entry.expires <= now) authWindows.delete(name);
  const budget = authWindows.get(key) ?? { expires: now + 60_000, count: 0 };
  if (budget.count >= 12 || active >= 1 || authWindows.size >= 4000)
    fail(429, "尝试过于频繁，请稍后再试");
  budget.count++;
  authWindows.set(key, budget);
  active++;
  try {
    return await work();
  } finally {
    active--;
  }
}

export async function authenticate(req: Request, action: string) {
  if (action === "logout") {
    const hash = sessionHash(req);
    if (hash) await db.session.deleteMany({ where: { hash } });
    return json({ ok: true }, { "Set-Cookie": cookie("", 0) });
  }
  if (action === "login") {
    const data = await body(
      req,
      z.object({ username, password: z.string().min(1).max(128) }),
    );
    return boundedAuth(data.username, async () => {
      const found = await db.user.findUnique({
        where: { username: data.username },
        select: { id: true, passwordHash: true },
      });
      const valid = await verifyPassword(
        data.password,
        found?.passwordHash ?? dummyHash,
      );
      if (!found || !valid) fail(401, "用户名或密码有误");
      return writeTransaction(async (tx) => {
        await lock(tx, 1, found.id);
        const user = await tx.user.findFirst({
          where: { id: found.id, disabled: false },
          select: userFields,
        });
        if (!user) fail(401, "用户名或密码有误");
        return json({ user }, { "Set-Cookie": await newSession(tx, user.id) });
      });
    });
  }
  const data = await body(
    req,
    z.object({
      username,
      password,
      nickname: textField(60),
      inviteCode: textField(100),
    }),
  );
  return boundedAuth(data.username, async () => {
    const codeHash = digest(data.inviteCode);
    const candidate = await db.invite.findUnique({ where: { codeHash } });
    if (
      !candidate ||
      candidate.expiresAt <= new Date() ||
      candidate.uses >= candidate.maxUses
    )
      fail(400, "邀请码无效或已用尽");
    const passwordHash = await hashPassword(data.password);
    return writeTransaction(async (tx) => {
      const claimed = await tx.invite.updateMany({
        where: {
          codeHash,
          expiresAt: { gt: new Date() },
          uses: { lt: candidate.maxUses },
        },
        data: { uses: { increment: 1 } },
      });
      if (!claimed.count) fail(400, "邀请码无效或已用尽");
      const user = await tx.user.create({
        data: {
          username: data.username,
          nickname: data.nickname,
          passwordHash,
        },
        select: userFields,
      });
      return json({ user }, { "Set-Cookie": await newSession(tx, user.id) });
    });
  });
}

export async function changePassword(req: Request, user: Member) {
  const data = await body(
    req,
    z
      .object({
        currentPassword: z.string().min(1).max(128),
        newPassword: password,
      })
      .strict(),
  );
  if (data.currentPassword === data.newPassword)
    fail(400, "新密码不能与当前密码相同");
  const keepHash = sessionHash(req);
  return boundedAuth("pw:" + user.username, async () => {
    const found = await db.user.findUnique({
      where: { id: user.id },
      select: { passwordHash: true },
    });
    const valid = await verifyPassword(
      data.currentPassword,
      found?.passwordHash ?? dummyHash,
    );
    if (!found || !valid) fail(400, "当前密码有误");
    const passwordHash = await hashPassword(data.newPassword);
    await writeTransaction(async (tx) => {
      await lock(tx, 1, user.id);
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
      await tx.session.deleteMany({
        where: {
          userId: user.id,
          ...(keepHash ? { hash: { not: keepHash } } : {}),
        },
      });
    });
    return json({ ok: true });
  });
}
