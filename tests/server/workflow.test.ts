import { createHash, randomUUID } from "node:crypto";
import {
  access,
  mkdir,
  mkdtemp,
  rm,
  rmdir,
  utimes,
  writeFile,
} from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { digest, hashPassword } from "../../src/server/security";
import { removeOrphanFiles } from "../../src/server/storage";
import { join } from "node:path";

const run = process.env.BOOKROOM_TEST_DATABASE === "1";
describe.skipIf(!run)("transactional member and import workflow", () => {
  const prefix = "u" + randomUUID().slice(0, 8);
  const origin = process.env.APP_URL ?? "http://localhost";
  const pass = randomUUID();
  const originalDir = process.env.DATA_DIR;
  const users: string[] = [];
  let owner = "",
    memberCookie = "",
    memberId = "",
    bearer = "",
    inviteHash = "",
    resourceId = "",
    importId = "";
  let quoteId = "",
    courseId = "";
  const createdCourseIds: string[] = [];
  async function call(
    path: string,
    method = "GET",
    auth = "",
    data?: unknown,
    extra: Record<string, string> = {},
  ) {
    const headers = new Headers({ origin, ...extra });
    if (auth.startsWith("Bearer ")) headers.set("Authorization", auth);
    else if (auth) headers.set("Cookie", auth);
    const raw = typeof data === "string";
    if (data !== undefined)
      headers.set(
        "content-type",
        raw ? "application/octet-stream" : "application/json",
      );
    const req = new Request(origin + "/api/" + path, {
      method,
      headers,
      body: raw ? data : JSON.stringify(data),
    });
    return dispatch(req, new URL(req.url).pathname.slice(5).split("/"));
  }
  beforeAll(async () => {
    process.env.APP_URL = origin;
    if (!process.env.DATA_DIR || !process.env.DATABASE_URL)
      throw new Error("Test requires explicit DATA_DIR and DATABASE_URL");
    await mkdir(process.env.DATA_DIR, { recursive: true });
    process.env.DATA_DIR = await mkdtemp(
      join(process.env.DATA_DIR, "bookroom-fixture-"),
    );
    const admin = await db.user.create({
      data: {
        username: prefix,
        passwordHash: await hashPassword(pass),
        nickname: prefix,
        role: "ADMIN",
      },
    });
    users.push(admin.id);
    const login = await call("auth/login", "POST", "", {
      username: prefix,
      password: pass,
    });
    expect(login.status).toBe(200);
    owner = login.headers.get("set-cookie")!.split(";")[0];
  });
  afterAll(async () => {
    const ids = { in: users };
    const resources = await db.resource.findMany({
      where: { uploadedById: ids },
    });
    await db.report.deleteMany({ where: { userId: ids } });
    await db.topic.deleteMany({ where: { authorId: ids } });
    await db.resource.deleteMany({ where: { uploadedById: ids } });
    if (quoteId) await db.quote.deleteMany({ where: { id: quoteId } });
    if (courseId) await db.course.deleteMany({ where: { id: courseId } });
    await db.course.deleteMany({ where: { id: { in: createdCourseIds } } });
    await db.user.deleteMany({ where: { id: ids } });
    if (inviteHash)
      await db.invite.deleteMany({ where: { codeHash: inviteHash } });
    for (const r of resources)
      if (r.assetKey)
        await rm(join(process.env.DATA_DIR!, r.assetKey + ".blob"), {
          force: true,
        });
    if (process.env.DATA_DIR !== originalDir)
      await rmdir(process.env.DATA_DIR!);
    process.env.DATA_DIR = originalDir;
    await db.$disconnect();
  });
  it("claims a final invitation exactly once under concurrent registration", async () => {
    const invite = await (
      await call("admin/invites", "POST", owner, {
        maxUses: 1,
        expiresInDays: 1,
      })
    ).json();
    inviteHash = digest(invite.code);
    const attempts = await Promise.all(
      ["a", "b"].map((s) =>
        call("auth/register", "POST", "", {
          username: prefix + s,
          nickname: s,
          password: pass,
          inviteCode: invite.code,
        }),
      ),
    );
    expect(attempts.map((a) => a.status).sort()).toEqual([200, 429]);
    expect(
      (
        await call("auth/register", "POST", "", {
          username: prefix + "retry",
          nickname: "retry",
          password: pass,
          inviteCode: invite.code,
        })
      ).status,
    ).toBe(400);
    const success = attempts.find((a) => a.ok)!;
    memberCookie = success.headers.get("set-cookie")!.split(";")[0];
    memberId = (await success.json()).user.id;
    users.push(memberId);
    expect((await call("admin/overview", "GET", memberCookie)).status).toBe(
      403,
    );
  });
  it("imports idempotently and only exposes complete published assets", async () => {
    bearer =
      "Bearer " +
      (
        await (
          await call("admin/tokens", "POST", owner, { label: "workflow" })
        ).json()
      ).token;
    const metadata = {
      key: prefix,
      title: "回归",
      kind: "GENERAL",
      fileName: "sample.txt",
      size: 5,
      sha256: digest("hello"),
    };
    const create = () =>
      call("imports", "POST", bearer, metadata).then((r) => r.json());
    const [first, again] = await Promise.all([create(), create()]);
    expect(first.status).toBe("PENDING");
    expect(first.id).toBe(again.id);
    resourceId = first.resourceId;
    const path = "imports/" + first.id;
    importId = first.id;
    expect(
      (await call("imports", "POST", bearer, { ...metadata, title: "改名" }))
        .status,
    ).toBe(409);
    expect((await call(path + "/publish", "POST", bearer)).status).toBe(409);
    expect(
      (await call("files/" + resourceId, "GET", memberCookie)).status,
    ).toBe(404);
    expect((await call(path + "/file", "PUT", bearer, "other")).status).toBe(
      422,
    );
    expect((await call(path + "/file", "PUT", bearer, "hi")).status).toBe(422);
    expect((await call(path + "/file", "PUT", bearer, "hello!")).status).toBe(
      413,
    );
    expect(
      (await (await call(path + "/file", "PUT", bearer, "hello")).json())
        .status,
    ).toBe("UPLOADED");
    expect(
      (await call("files/" + resourceId, "GET", memberCookie)).status,
    ).toBe(404);
    for (let i = 0; i < 2; i++)
      expect(
        (await (await call(path + "/publish", "POST", bearer)).json()).status,
      ).toBe("PUBLISHED");
    const slice = await call(
      "files/" + resourceId,
      "GET",
      memberCookie,
      undefined,
      { Range: "bytes=1-3" },
    );
    expect(slice.status).toBe(206);
    expect(slice.headers.get("content-range")).toBe("bytes 1-3/5");
    expect(await slice.text()).toBe("ell");
    expect(
      (
        await call(
          "resources/" + resourceId + "/bookmark",
          "POST",
          memberCookie,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await (await call("resources?bookmarked=1", "GET", memberCookie)).json()
      ).items.map((r: { id: string }) => r.id),
    ).toContain(resourceId);
  });
  it("keeps import tokens scoped to their owner and revokes them on disable", async () => {
    const name = prefix + "other";
    const other = await db.user.create({
      data: {
        username: name,
        nickname: name,
        role: "ADMIN",
        passwordHash: await hashPassword(pass),
      },
    });
    users.push(other.id);
    const login = await call("auth/login", "POST", "", {
      username: name,
      password: pass,
    });
    const otherCookie = login.headers.get("set-cookie")!.split(";")[0];
    const otherBearer =
      "Bearer " +
      (
        await (
          await call("admin/tokens", "POST", otherCookie, { label: "other" })
        ).json()
      ).token;
    expect((await call("imports/" + importId, "GET", otherBearer)).status).toBe(
      404,
    );
    expect((await call("me", "GET", otherBearer)).status).toBe(401);
    expect((await call("imports/" + importId, "GET", owner)).status).toBe(401);
    expect(
      (
        await call("admin/users/" + other.id, "PATCH", owner, {
          disabled: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call("admin/users/" + other.id, "PATCH", owner, {
          disabled: false,
        })
      ).status,
    ).toBe(200);
    expect((await call("imports/" + importId, "GET", otherBearer)).status).toBe(
      401,
    );
    expect((await call("me", "GET", otherCookie)).status).toBe(401);
  });
  it("lets a signed-in member create and follow a course visible to the community", async () => {
    const name = prefix + " ＡＩ　基础";
    const data = { name, description: "课程介绍" };
    expect((await call("courses", "POST", "", data)).status).toBe(401);
    const response = await call("courses", "POST", memberCookie, data);
    expect(response.status).toBe(200);
    const course = await response.json();
    createdCourseIds.push(course.id);
    expect(course).toMatchObject({
      name: prefix + " AI 基础",
      description: "课程介绍",
      followed: true,
      resourceCount: 0,
      slug: "course-" + course.id,
    });
    const list = await (await call("courses", "GET", owner)).json();
    expect(
      list.items.find((c: { id: string }) => c.id === course.id),
    ).toMatchObject({ followed: false });
    expect(
      (
        await call("admin/courses", "POST", owner, {
          name: prefix + " ai  基础",
          slug: prefix + "-duplicate",
        })
      ).status,
    ).toBe(409);
  });
  it("creates only one course for concurrent normalized names", async () => {
    const results = await Promise.all([
      call("courses", "POST", memberCookie, {
        name: "  " + prefix + " ＡＩ　讨论 ",
      }),
      call("courses", "POST", memberCookie, {
        name: prefix.toUpperCase() + "  ai    讨论",
      }),
    ]);
    for (const r of results)
      if (r.ok) createdCourseIds.push((await r.json()).id);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("follows courses, saves private reading progress, and schedules a quote by date", async () => {
    const course = await (
      await call("admin/courses", "POST", owner, {
        slug: prefix,
        name: prefix + " 英语",
      })
    ).json();
    courseId = course.id;
    expect(course.slug).toBe(prefix);
    expect(course.followed).toBe(true);
    expect(
      (
        await call("courses", "POST", memberCookie, {
          name: prefix.toUpperCase() + "　 英语",
        })
      ).status,
    ).toBe(409);
    expect(course.resourceCount).toBe(0);
    expect(
      (
        await (
          await call("courses/" + courseId + "/follow", "POST", memberCookie)
        ).json()
      ).followed,
    ).toBe(true);
    const courses = await (await call("courses", "GET", memberCookie)).json();
    expect(
      courses.items.find((c: { id: string }) => c.id === courseId)?.followed,
    ).toBe(true);
    const path = "resources/" + resourceId + "/progress";
    const progress = { format: "txt", position: "4", percentage: 80 };
    expect(
      (await call(path, "PUT", memberCookie, { ...progress, format: "pdf" }))
        .status,
    ).toBe(400);
    expect((await call(path, "PUT", memberCookie, progress)).status).toBe(200);
    expect(
      (await (await call(path, "GET", memberCookie)).json()).progress,
    ).toEqual(progress);
    expect((await (await call(path, "GET", owner)).json()).progress).toBeNull();
    const date =
      String(3000 + (parseInt(prefix.slice(1, 5), 16) % 6000)) + "-12-01";
    const fixture = await db.quote.create({
      data: { date, author: prefix, text: "待更新" },
    });
    quoteId = fixture.id;
    const quote = await (
      await call("admin/quotes", "POST", owner, {
        date,
        author: "佚名",
        text: "未来的摘句",
      })
    ).json();
    expect(quote.id).toBe(quoteId);
    expect(
      (await (await call("quotes/today", "GET", owner)).json()).quote?.id,
    ).not.toBe(quoteId);
  });
  it("reserves a file across concurrent streams and releases the lease after a successful upload", async () => {
    const meta = {
      key: prefix + "lease",
      title: "并发",
      kind: "GENERAL",
      fileName: "sample.txt",
      size: 5,
      sha256: digest("hello"),
    };
    const row = await (await call("imports", "POST", bearer, meta)).json();
    const path = "imports/" + row.id + "/file";
    let streamController!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller;
      },
    });
    const first = dispatch(
      new Request(origin + "/api/" + path, {
        method: "PUT",
        body: stream,
        duplex: "half",
        headers: {
          "Content-Type": "application/octet-stream",
          Authorization: bearer,
        },
      } as RequestInit & { duplex: string }),
      path.split("/"),
    );
    try {
      await expect
        .poll(
          async () =>
            (await db.importRecord.findUnique({ where: { id: row.id } }))
              ?.uploadId,
        )
        .toBeTruthy();
      expect((await call(path, "PUT", bearer, "hello")).status).toBe(409);
    } finally {
      streamController.enqueue(new TextEncoder().encode("hello"));
      streamController.close();
    }
    expect((await (await first).json()).status).toBe("UPLOADED");
    expect((await call(path, "PUT", bearer, "hello")).status).toBe(200);
    expect(
      (await db.importRecord.findUnique({ where: { id: row.id } }))?.uploadId,
    ).toBeNull();
  });
  it("rejects unassigned course materials and invalid UTF-8 text files", async () => {
    const data = new Uint8Array([0xff, 0x61]);
    const meta = {
      key: prefix + "format",
      title: "编码",
      kind: "GENERAL",
      fileName: "sample.txt",
      size: 2,
      sha256: createHash("sha256").update(data).digest("hex"),
    };
    expect(
      (await call("imports", "POST", bearer, { ...meta, kind: "COURSE" }))
        .status,
    ).toBe(400);
    const row = await (await call("imports", "POST", bearer, meta)).json();
    const path = "imports/" + row.id + "/file";
    const res = await dispatch(
      new Request(origin + "/api/" + path, {
        method: "PUT",
        body: data,
        headers: {
          "Content-Type": "application/octet-stream",
          Authorization: bearer,
        },
      }),
      path.split("/"),
    );
    expect(res.status).toBe(422);
    expect(
      (await db.importRecord.findUnique({ where: { id: row.id } }))?.status,
    ).toBe("PENDING");
  });
  it("keeps private check-ins private and comments on their original target", async () => {
    const entry = {
      content: prefix,
      visibility: "PRIVATE",
      type: "READING",
      minutes: 12,
    };
    const first = await (
      await call("checkins", "POST", memberCookie, entry)
    ).json();
    const second = await (
      await call("checkins", "POST", memberCookie, { ...entry, minutes: 20 })
    ).json();
    expect(second.id).toBe(first.id);
    expect(
      (await (await call("checkins", "GET", owner)).json()).items.map(
        (x: { id: string }) => x.id,
      ),
    ).not.toContain(first.id);
    const topic = await (
      await call("topics", "POST", owner, {
        title: prefix,
        content: "讨论",
        category: "READING",
      })
    ).json();
    const target = { targetType: "TOPIC", targetId: topic.id };
    const comment = await (
      await call("comments", "POST", memberCookie, {
        ...target,
        content: "提问",
      })
    ).json();
    const reply = await (
      await call("comments", "POST", owner, {
        ...target,
        parentId: comment.id,
        content: "回复",
      })
    ).json();
    const alerts = await (
      await call("notifications", "GET", memberCookie)
    ).json();
    const alert = alerts.items.find(
      (n: { href: string }) =>
        n.href === "/topics/" + topic.id + "#comment-" + reply.id,
    );
    expect(alert?.read).toBe(false);
    expect(
      (await call("notifications", "PATCH", memberCookie, { id: alert.id }))
        .status,
    ).toBe(200);
    expect(
      (
        await (await call("notifications", "GET", memberCookie)).json()
      ).items.find((n: { id: string }) => n.id === alert.id).read,
    ).toBe(true);
    const resourceComment = await (
      await call("comments", "POST", owner, {
        targetType: "RESOURCE",
        targetId: resourceId,
        content: "资料评论",
      })
    ).json();
    const reportTargets = [
      {
        targetType: "COMMENT",
        targetId: reply.id,
        href: "/topics/" + topic.id + "#comment-" + reply.id,
      },
      {
        targetType: "COMMENT",
        targetId: resourceComment.id,
        href: "/resources/" + resourceId + "#comment-" + resourceComment.id,
      },
      { targetType: "TOPIC", targetId: topic.id, href: "/topics/" + topic.id },
      {
        targetType: "RESOURCE",
        targetId: resourceId,
        href: "/resources/" + resourceId,
      },
    ];
    for (const { targetType, targetId } of reportTargets) {
      expect(
        (
          await call("reports", "POST", memberCookie, {
            targetType,
            targetId,
            reason: prefix,
          })
        ).status,
      ).toBe(200);
    }
    const overview = await (
      await call("admin/list?tab=reports", "GET", owner)
    ).json();
    for (const target of reportTargets) {
      expect(
        overview.reports.find(
          (r: { targetId: string }) => r.targetId === target.targetId,
        )?.href,
      ).toBe(target.href);
    }
    const report = overview.reports.find(
      (r: { targetId: string }) => r.targetId === reply.id,
    );
    expect(report.resolved).toBe(false);
    expect(
      (
        await call("admin/reports/" + report.id, "PATCH", owner, {
          resolved: true,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call("comments", "POST", owner, {
          targetType: "RESOURCE",
          targetId: resourceId,
          parentId: comment.id,
          content: "跨资源",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call("topics/" + topic.id, "PATCH", memberCookie, {
          resolved: true,
        })
      ).status,
    ).toBe(403);
    await call("comments/" + comment.id, "DELETE", memberCookie);
    const tree = await (
      await call("comments?targetType=TOPIC&targetId=" + topic.id, "GET", owner)
    ).json();
    expect(tree.items[0].deleted).toBe(true);
    expect(tree.items[0].content).not.toBe("提问");
    expect(tree.items[0].replies[0].id).toBe(reply.id);
    expect(
      (await call("admin/topics/" + topic.id, "PATCH", owner, { hidden: true }))
        .status,
    ).toBe(200);
    expect((await call("topics/" + topic.id, "GET", memberCookie)).status).toBe(
      404,
    );
    expect(
      (
        await call(
          "comments?targetType=TOPIC&targetId=" + topic.id,
          "GET",
          memberCookie,
        )
      ).status,
    ).toBe(404);
  });
  it("honors moderator hiding even when the import publisher retries", async () => {
    expect(
      (
        await call("admin/resources/" + resourceId, "PATCH", owner, {
          status: "HIDDEN",
        })
      ).status,
    ).toBe(200);
    expect(
      (await call("resources/" + resourceId, "GET", memberCookie)).status,
    ).toBe(404);
    expect(
      (await call("files/" + resourceId, "GET", memberCookie)).status,
    ).toBe(404);
    expect(
      (await call("imports/" + importId + "/publish", "POST", bearer)).status,
    ).toBe(409);
  });
  it("paginates chronological comments and includes a reply’s parent outside its page", async () => {
    const topic = await db.topic.create({
      data: {
        title: prefix,
        content: "分页",
        category: "READING",
        authorId: users[0],
      },
    });
    const target = { targetType: "TOPIC", targetId: topic.id };
    const endpoint = "comments?targetType=TOPIC&targetId=" + topic.id;
    const roots = Array.from({ length: 101 }, (_, i) => ({
      id: randomUUID(),
      topicId: topic.id,
      authorId: memberId,
      content: String(i),
      createdAt: new Date("2021-01-01T00:00:00Z"),
    })).sort((a, b) => a.id.localeCompare(b.id));
    await db.comment.createMany({ data: roots });
    const reply = await (
      await call("comments", "POST", owner, {
        ...target,
        parentId: roots[0].id,
        content: "第 102 条",
      })
    ).json();
    const page1 = await (await call(endpoint, "GET", memberCookie)).json();
    expect(page1).toMatchObject({
      total: 102,
      offset: 0,
      prevOffset: null,
      nextOffset: 20,
    });
    expect(page1.items).toHaveLength(20);
    const page2 = await (
      await call(endpoint + "&offset=100", "GET", memberCookie)
    ).json();
    expect(page2).toMatchObject({
      total: 102,
      offset: 100,
      prevOffset: 80,
      nextOffset: null,
    });
    expect(page2.items.map((c: { id: string }) => c.id)).toEqual([
      roots[0].id,
      roots[100].id,
    ]);
    expect(page2.items[0].replies.map((c: { id: string }) => c.id)).toEqual([
      reply.id,
    ]);
    const anchored = await (
      await call(endpoint + "&anchor=" + reply.id, "GET", memberCookie)
    ).json();
    expect(anchored).toEqual(page2);
    const tiedAnchor = await (
      await call(endpoint + "&anchor=" + roots[100].id, "GET", memberCookie)
    ).json();
    expect(tiedAnchor).toEqual(page2);
    expect(
      (await call(endpoint + "&anchor=" + randomUUID(), "GET", memberCookie))
        .status,
    ).toBe(404);
    expect(
      (await call(endpoint + "&offset=-1", "GET", memberCookie)).status,
    ).toBe(400);
  });
  it("places a reply to a child under its root and notifies both authors", async () => {
    const topic = await db.topic.create({
      data: {
        title: prefix,
        content: "回应",
        category: "READING",
        authorId: users[0],
      },
    });
    const root = await db.comment.create({
      data: { topicId: topic.id, authorId: memberId, content: "第一层" },
    });
    const childAuthor = await db.user.create({
      data: {
        username: prefix + "child",
        nickname: "回应者",
        passwordHash: await hashPassword(pass),
      },
    });
    users.push(childAuthor.id);
    const child = await db.comment.create({
      data: {
        topicId: topic.id,
        authorId: childAuthor.id,
        parentId: root.id,
        content: "第二层",
      },
    });
    const response = await call("comments", "POST", owner, {
      targetType: "TOPIC",
      targetId: topic.id,
      parentId: child.id,
      content: "回应第二层",
    });
    expect(response.status).toBe(200);
    const posted = await response.json();
    expect(posted.parentId).toBe(root.id);
    const notifications = await db.notification.findMany({
      where: { href: "/topics/" + topic.id + "#comment-" + posted.id },
      select: { userId: true },
    });
    expect(notifications.map((n) => n.userId).sort()).toEqual(
      [memberId, childAuthor.id].sort(),
    );
  });
  it("accepts 3000 check-in characters and rejects a longer entry", async () => {
    const entry = {
      visibility: "PRIVATE",
      type: "STUDY",
      content: "字".repeat(3000),
    };
    expect((await call("checkins", "POST", memberCookie, entry)).status).toBe(
      200,
    );
    expect(
      (
        await call("checkins", "POST", memberCookie, {
          ...entry,
          content: entry.content + "字",
        })
      ).status,
    ).toBe(400);
  });
  it("serializes course toggles using either spelling of the same UUID", async () => {
    const toggle = (key: string) =>
      call("courses/" + key + "/follow", "POST", memberCookie);
    for (let i = 0; i < 3; i++) {
      const toggles = await Promise.all([
        toggle(courseId.toUpperCase()),
        toggle(courseId),
      ]);
      expect(toggles.map((r) => r.status)).toEqual([200, 200]);
      const states = await Promise.all(toggles.map((r) => r.json()));
      expect(states.map((s) => s.followed).sort()).toEqual([false, true]);
    }
  });
  it("removes only stale, unreferenced storage files during maintenance", async () => {
    const directory = process.env.DATA_DIR!;
    const old = new Date(Date.now() - 3 * 86400000);
    const orphan = join(directory, randomUUID() + ".part");
    const other = join(directory, "operator-notes.txt");
    const fresh = join(directory, randomUUID() + ".blob");
    const row = await db.resource.findUniqueOrThrow({
      where: { id: resourceId },
      select: { assetKey: true },
    });
    const used = join(directory, row.assetKey + ".blob");
    await Promise.all(
      [orphan, other, fresh].map((path) => writeFile(path, "x")),
    );
    try {
      await Promise.all(
        [orphan, other, used].map((path) => utimes(path, old, old)),
      );
      expect(await removeOrphanFiles(db)).toBe(1);
      await expect(access(orphan)).rejects.toMatchObject({ code: "ENOENT" });
      await Promise.all([other, fresh, used].map((path) => access(path)));
    } finally {
      await Promise.all(
        [orphan, other, fresh].map((path) => rm(path, { force: true })),
      );
    }
  });
  it("ends all sessions when an administrator disables an account", async () => {
    expect(
      (
        await call("admin/users/" + memberId, "PATCH", owner, {
          disabled: true,
        })
      ).status,
    ).toBe(200);
    expect((await call("me", "GET", memberCookie)).status).toBe(401);
    expect(
      (
        await call("admin/users/" + users[0], "PATCH", owner, {
          disabled: true,
        })
      ).status,
    ).toBe(400);
  });
  it("preserves a signed-in administrator across differently cased concurrent self-disable requests", async () => {
    const accountId = users[0];
    expect(
      await db.user.count({
        where: { id: { not: accountId }, role: "ADMIN", disabled: false },
      }),
    ).toBeGreaterThan(0);
    const requests = await Promise.all(
      [accountId.toUpperCase(), accountId].map((key) =>
        call("admin/users/" + key, "PATCH", owner, { disabled: true }),
      ),
    );
    expect(requests.map((r) => r.status)).toEqual([400, 400]);
    expect((await call("me", "GET", owner)).status).toBe(200);
  });
});
