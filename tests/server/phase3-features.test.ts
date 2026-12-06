import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { digest, token } from "../../src/server/security";
import { buildUserProfiles } from "../../src/server/recommendations";

const run = process.env.BOOKROOM_TEST_DATABASE === "1";

describe.skipIf(!run)(
  "phase 3 visibility, deletion, notebook, recommendations and guide onboarding",
  () => {
    const origin = process.env.APP_URL || "http://localhost";
    const previousDataDir = process.env.DATA_DIR;
    let dataDir = "";

    let aliceId = "";
    let bobId = "";
    let charlieId = "";
    let adminId = "";

    let aliceCookie = "";
    let bobCookie = "";
    let charlieCookie = "";
    let adminCookie = "";

    let mathCourseId = "";
    let physCourseId = "";
    let mathResId = "";
    let mathRes2Id = "";
    let physResId = "";
    const createdResourceIds: string[] = [];
    const createdTopicIds: string[] = [];

    async function callAs(
      cookie: string,
      path: string,
      method = "GET",
      body?: unknown,
    ) {
      return dispatch(
        new Request(`${origin}/api/${path}`, {
          method,
          headers: {
            cookie,
            origin,
            "content-type": "application/json",
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        path.split("?")[0].split("/"),
      );
    }

    async function createUserSession(
      prefix: string,
      role: "ADMIN" | "MEMBER",
      nickname: string,
      major: string,
    ) {
      const id = randomUUID();
      const tok = token();
      await db.user.create({
        data: {
          id,
          username: `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          passwordHash: "x",
          nickname,
          role,
          major,
        },
      });
      await db.session.create({
        data: {
          hash: digest(tok),
          userId: id,
          expiresAt: new Date(Date.now() + 3600_000),
        },
      });
      return { id, cookie: `bookroom_session=${tok}` };
    }

    async function createPublishedTextResource(
      uploaderId: string,
      courseId: string,
      title: string,
      withTextCache = true,
    ) {
      const resourceId = randomUUID();
      const storageKey = randomUUID();
      const payload = Buffer.from(`Sample text content for ${title}`, "utf8");
      const sha256 = createHash("sha256").update(payload).digest("hex");
      await writeFile(join(dataDir, `${storageKey}.blob`), payload);

      await db.resource.create({
        data: {
          id: resourceId,
          title,
          kind: "COURSE",
          courseId,
          uploadedById: uploaderId,
          format: "txt",
          fileName: `${title}.txt`,
          fileSize: payload.length,
          assetKey: storageKey,
          status: "PUBLISHED",
          publishedAt: new Date(),
          assets: {
            create: {
              fileName: `${title}.txt`,
              format: "txt",
              fileSize: payload.length,
              sha256,
              storageKey,
              complete: true,
              order: 0,
              ...(withTextCache
                ? {
                    textCache: {
                      version: 1,
                      source: "local",
                      sourceSha256: sha256,
                      truncated: false,
                      chunks: [
                        {
                          id: "c-0",
                          locator: "第 1 段",
                          text: `${title} 的知识点总结与例题讲解。`,
                        },
                      ],
                    },
                  }
                : {}),
            },
          },
        },
      });
      createdResourceIds.push(resourceId);
      return { resourceId, storageKey };
    }

    beforeAll(async () => {
      dataDir = await mkdtemp(join(tmpdir(), "bookroom-p3-"));
      process.env.DATA_DIR = dataDir;

      const alice = await createUserSession("alice", "MEMBER", "爱丽丝", "数学与应用数学");
      const bob = await createUserSession("bob", "MEMBER", "鲍勃", "数学与应用数学");
      const charlie = await createUserSession("charlie", "MEMBER", "查理", "物理学");
      const adm = await createUserSession("adm", "ADMIN", "管理员", "计算机");

      aliceId = alice.id;
      aliceCookie = alice.cookie;
      bobId = bob.id;
      bobCookie = bob.cookie;
      charlieId = charlie.id;
      charlieCookie = charlie.cookie;
      adminId = adm.id;
      adminCookie = adm.cookie;

      const mathCourse = await db.course.create({
        data: {
          name: `线性代数P3_${Date.now()}`,
          nameKey: `p3-math-${Date.now()}`,
          slug: `p3-math-${Date.now()}`,
          iconKey: "math",
        },
      });
      const physCourse = await db.course.create({
        data: {
          name: `大学物理P3_${Date.now()}`,
          nameKey: `p3-phys-${Date.now()}`,
          slug: `p3-phys-${Date.now()}`,
          iconKey: "physics",
        },
      });
      mathCourseId = mathCourse.id;
      physCourseId = physCourse.id;

      const r1 = await createPublishedTextResource(aliceId, mathCourseId, "线性代数讲义A", true);
      const r2 = await createPublishedTextResource(adminId, mathCourseId, "线性代数扫描件B", false);
      const r3 = await createPublishedTextResource(adminId, physCourseId, "大学物理习题C", true);
      mathResId = r1.resourceId;
      mathRes2Id = r2.resourceId;
      physResId = r3.resourceId;
    });

    afterAll(async () => {
      process.env.DATA_DIR = previousDataDir;
      const userIds = [aliceId, bobId, charlieId, adminId].filter(Boolean);
      await db.comment.deleteMany({ where: { authorId: { in: userIds } } });
      await db.topic.deleteMany({
        where: { OR: [{ id: { in: createdTopicIds } }, { authorId: { in: userIds } }] },
      });
      await db.resource.deleteMany({ where: { id: { in: createdResourceIds } } });
      await db.course.deleteMany({
        where: { id: { in: [mathCourseId, physCourseId].filter(Boolean) } },
      });
      await db.user.deleteMany({
        where: { id: { in: userIds } },
      });
      if (dataDir) await rm(dataDir, { recursive: true, force: true });
    });

    it("handles directory search and new-user /me/guide-seen onboarding", async () => {
      const meBefore = await callAs(bobCookie, "me");
      expect(meBefore.status).toBe(200);
      const beforeBody = (await meBefore.json()) as { user: { guideSeenAt: string | null } };
      expect(beforeBody.user.guideSeenAt).toBeNull();

      const seenRes = await callAs(bobCookie, "me/guide-seen", "POST", {});
      expect(seenRes.status).toBe(200);
      const seenBody = (await seenRes.json()) as { user: { guideSeenAt: string | null } };
      expect(seenBody.user.guideSeenAt).toBeTruthy();

      const dirRes = await callAs(aliceCookie, "users/directory?q=鲍勃");
      expect(dirRes.status).toBe(200);
      const dirBody = (await dirRes.json()) as {
        items: { id: string; nickname: string; passwordHash?: string }[];
      };
      expect(dirBody.items.some((u) => u.id === bobId)).toBe(true);
      expect(dirBody.items[0]?.passwordHash).toBeUndefined();
    });

    it("enforces Option-A topic visibility and topic deletion", async () => {
      const allowTopicRes = await callAs(aliceCookie, "topics", "POST", {
        title: "仅鲍勃可见的问题",
        content: "请查收这份笔记提问",
        category: "QUESTION",
        courseId: mathCourseId,
        visibility: "ALLOWLIST",
        audienceIds: [bobId],
      });
      expect(allowTopicRes.status).toBe(200);
      const allowTopic = (await allowTopicRes.json()) as { id: string };
      createdTopicIds.push(allowTopic.id);

      expect((await callAs(bobCookie, `topics/${allowTopic.id}`)).status).toBe(200);
      expect((await callAs(adminCookie, `topics/${allowTopic.id}`)).status).toBe(200);
      expect((await callAs(charlieCookie, `topics/${allowTopic.id}`)).status).toBe(404);

      const charlieCommentRes = await callAs(charlieCookie, "comments", "POST", {
        targetType: "TOPIC",
        targetId: allowTopic.id,
        content: "尝试越权评论",
      });
      expect(charlieCommentRes.status).toBe(404);

      const listForCharlie = (await (
        await callAs(charlieCookie, "topics?limit=50")
      ).json()) as { items: { id: string }[] };
      expect(listForCharlie.items.some((t) => t.id === allowTopic.id)).toBe(false);

      // Non-owner cannot delete
      expect((await callAs(bobCookie, `topics/${allowTopic.id}`, "DELETE")).status).toBe(403);
      // Owner deletes cleanly
      expect((await callAs(aliceCookie, `topics/${allowTopic.id}`, "DELETE")).status).toBe(200);
      expect((await callAs(bobCookie, `topics/${allowTopic.id}`)).status).toBe(404);
    });

    it("enforces resource DENYLIST visibility across detail, file, batch download and recent reading, then supports deletion", async () => {
      const patchVis = await callAs(aliceCookie, `resources/${mathResId}`, "PATCH", {
        visibility: "DENYLIST",
        audienceIds: [charlieId],
      });
      expect(patchVis.status).toBe(200);

      // Charlie blocked everywhere
      expect((await callAs(charlieCookie, `resources/${mathResId}`)).status).toBe(404);
      expect((await callAs(charlieCookie, `files/${mathResId}`)).status).toBe(404);
      const charlieBatch = await callAs(charlieCookie, "resources/batch-download", "POST", {
        resourceIds: [mathResId],
      });
      expect(charlieBatch.status).toBe(404);

      // Bob can read and save progress
      expect((await callAs(bobCookie, `resources/${mathResId}`)).status).toBe(200);
      expect(
        (
          await callAs(bobCookie, `resources/${mathResId}/progress`, "PUT", {
            format: "txt",
            position: "42",
            percentage: 55,
          })
        ).status,
      ).toBe(200);
      const recentRes = await callAs(bobCookie, "me/recent-reading");
      expect(recentRes.status).toBe(200);
      const recentBody = (await recentRes.json()) as {
        items: { percentage: number; resource: { id: string } }[];
      };
      expect(recentBody.items.some((x) => x.resource.id === mathResId)).toBe(true);

      // Test notebook sources & cross-course enforcement
      const nbSourcesRes = await callAs(
        bobCookie,
        `notebook/sources?courseId=${mathCourseId}`,
      );
      expect(nbSourcesRes.status).toBe(200);
      const nbSources = (await nbSourcesRes.json()) as {
        items: { id: string; hasText: boolean }[];
      };
      expect(nbSources.items.find((s) => s.id === mathResId)?.hasText).toBe(true);
      expect(nbSources.items.find((s) => s.id === mathRes2Id)?.hasText).toBe(false);

      const prevKey = process.env.DEEPSEEK_API_KEY;
      process.env.DEEPSEEK_API_KEY = "test-placeholder-key";
      try {
        const crossCourseAsk = await callAs(bobCookie, "notebook/ask", "POST", {
          courseId: mathCourseId,
          resourceIds: [mathResId, physResId],
          question: "对比一下这两个不同科目的内容",
          requestKey: randomUUID(),
        });
        expect(crossCourseAsk.status).toBe(400);
      } finally {
        process.env.DEEPSEEK_API_KEY = prevKey;
      }

      // Build profile & test recommendations
      await callAs(bobCookie, `courses/${mathCourseId}/follow`, "POST", {});
      const profileSummary = await buildUserProfiles([bobId]);
      expect(profileSummary.updated).toBe(1);

      const recRes = await callAs(bobCookie, "resources/recommended?limit=4");
      expect(recRes.status).toBe(200);
      const recBody = (await recRes.json()) as {
        items: { id: string; recommendReason?: string }[];
      };
      expect(recBody.items.length).toBeGreaterThan(0);
      expect(recBody.items[0]?.recommendReason).toBeTruthy();

      // Create disposable resource and test deletion removes blob on disk
      const disposable = await createPublishedTextResource(
        aliceId,
        mathCourseId,
        "待删除的资料",
        true,
      );
      const blobPath = join(dataDir, `${disposable.storageKey}.blob`);
      expect(existsSync(blobPath)).toBe(true);

      // Non-owner bob cannot delete
      expect(
        (await callAs(bobCookie, `resources/${disposable.resourceId}`, "DELETE"))
          .status,
      ).toBe(404);
      // Owner alice deletes cleanly
      expect(
        (await callAs(aliceCookie, `resources/${disposable.resourceId}`, "DELETE"))
          .status,
      ).toBe(200);
      expect(existsSync(blobPath)).toBe(false);
    });

    it("supports member trajectory viewing (/users/:id) and encouragement interactions", async () => {
      // Alice posts a public check-in
      const checkinRes = await callAs(aliceCookie, "checkins", "POST", {
        content: "复习完线性代数特征值章节",
        type: "STUDY",
        visibility: "MEMBERS",
        minutes: 45,
      });
      expect(checkinRes.status).toBe(200);

      // Bob views Alice's trajectory
      const trajRes = await callAs(bobCookie, `users/${aliceId}`);
      expect(trajRes.status).toBe(200);
      const traj = (await trajRes.json()) as {
        member: { id: string; nickname: string };
        stats: { totalMinutes: number; checkedIn: boolean };
        recentCheckIns: { content: string }[];
      };
      expect(traj.member.id).toBe(aliceId);
      expect(traj.stats.checkedIn).toBe(true);
      expect(traj.stats.totalMinutes).toBeGreaterThanOrEqual(45);
      expect(traj.recentCheckIns.some((c) => c.content.includes("特征值"))).toBe(true);

      // Cannot encourage self
      expect(
        (await callAs(bobCookie, `users/${bobId}/encourage`, "POST", {})).status,
      ).toBe(400);

      // Bob cheers Alice -> notification created
      const cheerRes = await callAs(
        bobCookie,
        `users/${aliceId}/encourage`,
        "POST",
        { message: "冲刺顺利！" },
      );
      expect(cheerRes.status).toBe(200);
      const notifRes = await callAs(aliceCookie, "notifications");
      const notifs = (await notifRes.json()) as {
        items: { text: string; href: string }[];
      };
      expect(
        notifs.items.some(
          (n) => n.text.includes("冲刺顺利") && n.href === `/users/${bobId}`,
        ),
      ).toBe(true);
    });

    it("supports Phase 4 quota, pack ZIP download, textCache search and read notification cleanup", async () => {
      // 1. AI quota endpoint
      const quotaRes = await callAs(bobCookie, "me/ai-quota");
      expect(quotaRes.status).toBe(200);
      const quota = (await quotaRes.json()) as {
        used: number;
        limit: number;
        remaining: number;
      };
      expect(quota.limit).toBe(50);
      expect(quota.used + quota.remaining).toBe(50);

      // 2. textCache search & visibility filtering
      const secretRes = await createPublishedTextResource(
        aliceId,
        mathCourseId,
        "私密笔记",
        false,
      );
      await db.resource.update({
        where: { id: secretRes.resourceId },
        data: { visibility: "PRIVATE" },
      });
      await db.asset.updateMany({
        where: { resourceId: secretRes.resourceId },
        data: {
          textCache: JSON.stringify({
            version: 1,
            source: "local",
            sourceSha256: "abc",
            truncated: false,
            chunks: [
              {
                id: "c1",
                locator: "第 1 页",
                text: "ZyxxUniqueSecret99 高等数学补充推导",
              },
            ],
          }),
        },
      });

      const aliceSearch = await callAs(
        aliceCookie,
        "resources?q=ZyxxUniqueSecret99",
      );
      expect(aliceSearch.status).toBe(200);
      const aliceSearchBody = (await aliceSearch.json()) as {
        items: { id: string }[];
      };
      expect(aliceSearchBody.items.some((r) => r.id === secretRes.resourceId)).toBe(true);

      const bobSearch = await callAs(
        bobCookie,
        "resources?q=ZyxxUniqueSecret99",
      );
      expect(bobSearch.status).toBe(200);
      const bobSearchBody = (await bobSearch.json()) as {
        items: { id: string }[];
      };
      expect(bobSearchBody.items.some((r) => r.id === secretRes.resourceId)).toBe(false);

      // 3. Pack one-click ZIP download filters out PRIVATE items for non-owner
      const packRes = await callAs(
        adminCookie,
        `courses/${mathCourseId}/packs`,
        "POST",
        {
          title: "期末复习合集",
          description: "包含公开与私密测试项",
          term: "2026春",
          items: [
            { resourceId: mathResId, note: "公开讲义" },
            { resourceId: secretRes.resourceId, note: "私密项" },
          ],
        },
      );
      expect(packRes.status).toBe(200);
      const packBody = (await packRes.json()) as { id: string };

      const zipRes = await callAs(
        bobCookie,
        `packs/${packBody.id}/download`,
        "GET",
      );
      expect(zipRes.status).toBe(200);
      expect(zipRes.headers.get("content-type")).toBe("application/zip");
      const zipBuf = Buffer.from(await zipRes.arrayBuffer());
      expect(zipBuf.subarray(0, 2).toString("utf8")).toBe("PK");

      // 4. Mark notifications read and delete read notifications
      const markReadRes = await callAs(aliceCookie, "notifications", "PATCH", {});
      expect(markReadRes.status).toBe(200);
      const delReadRes = await callAs(aliceCookie, "notifications/read", "DELETE");
      expect(delReadRes.status).toBe(200);
      const delReadBody = (await delReadRes.json()) as { ok: boolean };
      expect(delReadBody.ok).toBe(true);

      const afterNotifs = await (
        await callAs(aliceCookie, "notifications")
      ).json() as { items: { read: boolean }[] };
      expect(afterNotifs.items.every((n) => !n.read)).toBe(true);
    });

    it("supports anonymous topic and comment publishing while preserving owner management", async () => {
      const anonTopicRes = await callAs(aliceCookie, "topics", "POST", {
        title: "匿名提问：考试重点怎么复习",
        content: "请问第3章证明题会考吗？",
        category: "QUESTION",
        anonymous: true,
      });
      expect(anonTopicRes.status).toBe(200);
      const created = (await anonTopicRes.json()) as {
        id: string;
        anonymous: boolean;
        isMine: boolean;
        author: { id: string; nickname: string; username: string };
      };
      expect(created.anonymous).toBe(true);
      expect(created.isMine).toBe(true);
      expect(created.author).toEqual({
        id: "anonymous",
        username: "anonymous",
        nickname: "匿名同学",
      });

      // Bob views the anonymous topic: author stays masked and isMine is false
      const bobTopicRes = await callAs(bobCookie, `topics/${created.id}`);
      expect(bobTopicRes.status).toBe(200);
      const bobTopic = (await bobTopicRes.json()) as typeof created;
      expect(bobTopic.isMine).toBe(false);
      expect(bobTopic.author.nickname).toBe("匿名同学");
      expect(bobTopic.author.id).toBe("anonymous");

      // Bob posts an anonymous comment
      const anonCommentRes = await callAs(bobCookie, "comments", "POST", {
        targetType: "TOPIC",
        targetId: created.id,
        content: "课后习题第4题很关键。",
        anonymous: true,
      });
      expect(anonCommentRes.status).toBe(200);
      const anonComment = (await anonCommentRes.json()) as {
        id: string;
        anonymous: boolean;
        isMine: boolean;
        author: { id: string; nickname: string };
      };
      expect(anonComment.anonymous).toBe(true);
      expect(anonComment.isMine).toBe(true);
      expect(anonComment.author.nickname).toBe("匿名同学");

      // Alice sees Bob's comment masked
      const commentsListRes = await callAs(
        aliceCookie,
        `comments?targetType=TOPIC&targetId=${created.id}`,
      );
      const commentsList = (await commentsListRes.json()) as {
        items: (typeof anonComment)[];
      };
      expect(commentsList.items[0]?.isMine).toBe(false);
      expect(commentsList.items[0]?.author.nickname).toBe("匿名同学");

      // Alice can still resolve and delete her own anonymous topic
      const resolveRes = await callAs(
        aliceCookie,
        `topics/${created.id}`,
        "PATCH",
        { resolved: true },
      );
      expect(resolveRes.status).toBe(200);
      const delRes = await callAs(
        aliceCookie,
        `topics/${created.id}`,
        "DELETE",
      );
      expect(delRes.status).toBe(200);
    });
  },
);
