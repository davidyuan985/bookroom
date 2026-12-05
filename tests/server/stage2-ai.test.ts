import { afterAll, beforeAll, describe, it, expect } from "vitest";
import sharp from "sharp";
import { createServer, type Server } from "node:http";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { token, digest } from "../../src/server/security";
import { storageStats } from "../../src/server/storage";
import { quotaBytes } from "../../src/server/storage-rules";
import { runWorkerOnce } from "../../src/server/ai";
const enabled = process.env.BOOKROOM_TEST_DATABASE === "1";
describe.skipIf(!enabled)(
  "bounded DeepSeek attempts and persistent jobs with a local provider",
  () => {
    let server: Server,
      cookie = "",
      uid = "",
      resource = "",
      asset = "",
      dir = "",
      calls = 0,
      mode = "ok";
    const captured: Record<string, unknown>[] = [];
    const env = {
      mode: process.env.CONTENT_PROCESSING_MODE,
      key: process.env.DEEPSEEK_API_KEY,
      base: process.env.DEEPSEEK_BASE_URL,
      timeout: process.env.DEEPSEEK_TIMEOUT_MS,
      data: process.env.DATA_DIR,
    };
    const origin = process.env.APP_URL || "http://localhost";
    async function call(path: string, data: unknown) {
      return dispatch(
        new Request(origin + "/api/" + path, {
          method: "POST",
          headers: { origin, cookie, "content-type": "application/json" },
          body: JSON.stringify(data),
        }),
        path.split("/"),
      );
    }
    beforeAll(async () => {
      process.env.CONTENT_PROCESSING_MODE = "cloud";
      server = createServer((req, res) => {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          calls++;
          captured.push(JSON.parse(body));
          if (mode === "hang") return;
          if (mode === "invalid") {
            res.end("{broken");
            return;
          }
          const request = JSON.parse(body);
          const arranged = request.response_format;
          const content = arranged
            ? JSON.stringify({
                kind: "GENERAL",
                title: "AI建议标题",
                description: "仅片段",
                materialType: "SUMMARY",
                answerStatus: "UNKNOWN",
                courseId: null,
                examYear: "",
                evidence: "原文片段支持分类建议",
                tags: ["复习"],
              })
            : "矩阵秩见资料 [invented-id]";
          res.setHeader("content-type", "application/json");
          res.end(
            JSON.stringify({
              choices: [{ message: { content } }],
              usage: { prompt_tokens: 20, completion_tokens: 15 },
            }),
          );
        });
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const address = server.address();
      process.env.DEEPSEEK_BASE_URL =
        "http://127.0.0.1:" +
        (typeof address === "object" && address ? address.port : 0);
      process.env.DEEPSEEK_API_KEY = "local-fake-only";
      process.env.DEEPSEEK_TIMEOUT_MS = "1000";
      dir = await mkdtemp(join(tmpdir(), "s2-ai-"));
      process.env.DATA_DIR = dir;
      const raw = token();
      const u = await db.user.create({
        data: {
          username: "s2ai" + randomUUID(),
          passwordHash: "unused",
          nickname: "AI测试",
        },
      });
      uid = u.id;
      await db.session.create({
        data: {
          hash: digest(raw),
          userId: uid,
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      cookie = "bookroom_session=" + raw;
      const text = "线性代数考试：矩阵的秩等于最大非零子式的阶数。";
      const created = await call("uploads", {
        files: [
          {
            fileName: "matrix.txt",
            size: Buffer.byteLength(text),
            sha256: digest(text),
          },
        ],
        groupImages: false,
      });
      const row = (await created.json()).items[0];
      resource = row.id;
      asset = row.assets[0].id;
      const path = "uploads/" + resource + "/assets/" + asset;
      await dispatch(
        new Request(origin + "/api/" + path, {
          method: "PUT",
          headers: {
            origin,
            cookie,
            "content-type": "application/octet-stream",
          },
          body: text,
        }),
        path.split("/"),
      );
    });
    afterAll(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.usageEvent.deleteMany({ where: { userId: uid } });
      await db.aiAttempt.deleteMany({ where: { userId: uid } });
      await db.resource.deleteMany({ where: { uploadedById: uid } });
      await db.user.deleteMany({ where: { id: uid } });
      for (const [key, value] of Object.entries({
        CONTENT_PROCESSING_MODE: env.mode,
        DEEPSEEK_API_KEY: env.key,
        DEEPSEEK_BASE_URL: env.base,
        DEEPSEEK_TIMEOUT_MS: env.timeout,
        DATA_DIR: env.data,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await rm(dir, { recursive: true, force: true });
    });
    it("queues one job, keeps user edits, and validates a fake-provider suggestion", async () => {
      const one = await (
        await call("uploads/" + resource + "/arrange", {})
      ).json();
      const two = await (
        await call("uploads/" + resource + "/arrange", {})
      ).json();
      expect(two.jobId).toBe(one.jobId);
      expect(await runWorkerOnce()).toBe(true);
      const r = await db.resource.findUniqueOrThrow({
        where: { id: resource },
      });
      expect(r.title).toBe("matrix");
      expect(r.status).toBe("DRAFT");
      expect(r.suggestion).toMatchObject({ title: "AI建议标题" });
      expect(
        (await db.job.findUniqueOrThrow({ where: { id: one.jobId } })).status,
      ).toBe("DONE");
      await call("uploads/" + resource + "/publish", {});
    });
    it("reserves once, bounds Chinese context, and suppresses manufactured citations", async () => {
      const requestKey = randomUUID();
      const payload = {
        question: "请说明矩阵秩定义",
        requestKey,
        history: Array.from({ length: 8 }, (_, i) => ({
          role: i % 2 ? "assistant" : "user",
          content: "中文历史".repeat(500),
        })),
      };
      const before = calls;
      const first = await call("resources/" + resource + "/ask", payload);
      expect(first.status).toBe(200);
      const result = await first.json();
      expect(result.usage.contextBytes).toBeLessThanOrEqual(8192);
      expect(result.answer).not.toContain("invented-id");
      expect(result.sources[0].excerpt).toContain("矩阵");
      expect(result.remaining).toBe(49);
      const repeat = await (
        await call("resources/" + resource + "/ask", payload)
      ).json();
      expect(repeat).toEqual(result);
      expect(calls - before).toBe(1);
      const sent = captured.at(-1)!;
      expect(sent.max_tokens).toBeUndefined();
      expect(sent).toMatchObject({
        thinking: { type: "disabled" },
      });
      expect(
        Buffer.byteLength(
          (sent.messages as { content: string }[])
            .map((m) => m.content)
            .join(""),
        ),
      ).toBeLessThanOrEqual(8192);
    });
    it("counts failed attempts and returns the stored invalid-provider result", async () => {
      mode = "invalid";
      const key = randomUUID();
      const before = calls;
      expect(
        (
          await call("resources/" + resource + "/ask", {
            question: "失败问题",
            requestKey: key,
          })
        ).status,
      ).toBe(502);
      expect(
        (
          await call("resources/" + resource + "/ask", {
            question: "失败问题",
            requestKey: key,
          })
        ).status,
      ).toBe(502);
      expect(calls - before).toBe(1);
      expect(await db.aiAttempt.count({ where: { userId: uid } })).toBe(2);
      mode = "ok";
    });
    it("accepts long assistant history turns over 4000 chars without 400", async () => {
      mode = "ok";
      const res = await call("resources/" + resource + "/ask", {
        question: "继续展开说说",
        requestKey: randomUUID(),
        history: [
          { role: "user", content: "第一轮问题" },
          { role: "assistant", content: "教学讲解".repeat(1500) },
        ],
      });
      expect(res.status).toBe(200);
    });
    it("returns timeout without repeating the same request", async () => {
      mode = "hang";
      const key = randomUUID();
      const before = calls;
      expect(
        (
          await call("resources/" + resource + "/ask", {
            question: "超时问题",
            requestKey: key,
          })
        ).status,
      ).toBe(504);
      expect(
        (
          await call("resources/" + resource + "/ask", {
            question: "超时问题",
            requestKey: key,
          })
        ).status,
      ).toBe(504);
      expect(calls - before).toBe(1);
      mode = "ok";
    });

    it("sends bounded private image copies, samples six for arrangement, and answers only the current image", async () => {
      const bytes = await sharp({
        create: {
          width: 1600,
          height: 800,
          channels: 3,
          background: "#317a87",
        },
      })
        .jpeg()
        .toBuffer();
      const meta = {
        files: Array.from({ length: 7 }, (_, i) => ({
          fileName: "page" + i + ".jpg",
          size: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        })),
        groupImages: true,
      };
      const upload = await call("uploads", meta);
      expect(upload.status).toBe(200);
      const album = (await upload.json()).items[0];
      for (const a of album.assets) {
        const path = "uploads/" + album.id + "/assets/" + a.id;
        expect(
          (
            await dispatch(
              new Request(origin + "/api/" + path, {
                method: "PUT",
                headers: {
                  origin,
                  cookie,
                  "content-type": "application/octet-stream",
                },
                body: new Uint8Array(bytes),
              }),
              path.split("/"),
            )
          ).status,
        ).toBe(200);
      }
      const queued = await (
        await call("uploads/" + album.id + "/arrange", {})
      ).json();
      expect(await runWorkerOnce()).toBe(true);
      const arranged = captured.at(-1)!;
      const content = (arranged.messages as { content: unknown }[])[1]
        .content as { type: string; image_url?: { url: string } }[];
      expect(content.filter((c) => c.type === "image_url")).toHaveLength(6);
      expect(
        content
          .filter((c) => c.type === "image_url")
          .every((c) => c.image_url?.url.startsWith("data:image/jpeg;base64,")),
      ).toBe(true);
      const suggested = await db.resource.findUniqueOrThrow({
        where: { id: album.id },
      });
      expect(suggested.suggestion).toMatchObject({
        imageAnalysis: { sampled: 6, total: 7 },
      });
      // A failed rerun remains bounded by the task's two-attempt budget.
      mode = "invalid";
      const retry = await dispatch(
        new Request(origin + "/api/uploads/" + album.id + "/arrange?retry=1", {
          method: "POST",
          headers: { origin, cookie, "content-type": "application/json" },
          body: "{}",
        }),
        ["uploads", album.id, "arrange"],
      );
      expect(retry.status).toBe(200);
      await runWorkerOnce();
      expect(
        (await db.job.findUniqueOrThrow({ where: { id: queued.jobId } }))
          .status,
      ).toBe("FAILED");
      mode = "ok";
      const third = await dispatch(
        new Request(origin + "/api/uploads/" + album.id + "/arrange?retry=1", {
          method: "POST",
          headers: { origin, cookie, "content-type": "application/json" },
          body: "{}",
        }),
        ["uploads", album.id, "arrange"],
      );
      expect(third.status).toBe(429);
      await call("uploads/" + album.id + "/publish", {});
      const question = await call("resources/" + album.id + "/ask", {
        question: "当前图片上写了什么",
        requestKey: randomUUID(),
        locator: album.assets[3].id,
      });
      expect(question.status).toBe(200);
      const result = await question.json();
      expect(
        result.sources.some((s: { id: string }) => s.id === album.assets[3].id),
      ).toBe(true);
      const sent = captured.at(-1)!;
      const messages = sent.messages as {
        content:
          | string
          | { type: string; text?: string; image_url?: { url: string } }[];
      }[];
      const last = messages.at(-1)!.content;
      expect(Array.isArray(last)).toBe(true);
      if (Array.isArray(last)) {
        expect(last.filter((p) => p.type === "image_url")).toHaveLength(1);
        const encoded = last.find((p) => p.type === "image_url")!.image_url!
          .url;
        const dimensions = await sharp(
          Buffer.from(encoded.split(",")[1], "base64"),
        ).metadata();
        expect(
          Math.max(dimensions.width!, dimensions.height!),
        ).toBeLessThanOrEqual(1024);
      }
      expect(result.usage.contextBytes).toBeLessThanOrEqual(8192);
    });
    it("enforces DB daily quota and concurrency before contacting provider", async () => {
      const data = Array.from({ length: 1 }, () => ({
        userId: uid,
        resourceId: resource,
        requestKey: randomUUID(),
        leaseUntil: new Date(Date.now() + 60000),
      }));
      await db.aiAttempt.createMany({ data });
      const before = calls;
      expect(
        (
          await call("resources/" + resource + "/ask", {
            question: "并发限制",
            requestKey: randomUUID(),
          })
        ).status,
      ).toBe(429);
      expect(calls).toBe(before);
      await db.aiAttempt.updateMany({
        where: { userId: uid },
        data: { status: "DONE" },
      });
      const count = await db.aiAttempt.count({ where: { userId: uid } });
      await db.aiAttempt.createMany({
        data: Array.from({ length: 50 - count }, () => ({
          ...data[0],
          status: "FAILED",
          requestKey: randomUUID(),
        })),
      });
      expect(
        (
          await call("resources/" + resource + "/ask", {
            question: "日限额",
            requestKey: randomUUID(),
          })
        ).status,
      ).toBe(429);
      expect(calls).toBe(before);
    });
    it("keeps arrangement usage after deleting jobs and exposes safe admin totals", async () => {
      const before = await db.usageEvent.count({
        where: { userId: uid, purpose: "ARRANGE" },
      });
      expect(before).toBeGreaterThanOrEqual(3);
      const draft = await call("uploads", {
        files: [{ fileName: "quota.txt", size: 1, sha256: digest("x") }],
        groupImages: false,
      });
      const row = (await draft.json()).items[0];
      const p = "uploads/" + row.id + "/assets/" + row.assets[0].id;
      await dispatch(
        new Request(origin + "/api/" + p, {
          method: "PUT",
          headers: {
            origin,
            cookie,
            "content-type": "application/octet-stream",
          },
          body: "x",
        }),
        p.split("/"),
      );
      const queued = await (
        await call("uploads/" + row.id + "/arrange", {})
      ).json();
      await dispatch(
        new Request(origin + "/api/uploads/" + row.id, {
          method: "DELETE",
          headers: { origin, cookie },
        }),
        ["uploads", row.id],
      );
      expect(
        await db.job.findUnique({ where: { id: queued.jobId } }),
      ).toBeNull();
      expect(
        await db.usageEvent.count({
          where: { userId: uid, purpose: "ARRANGE" },
        }),
      ).toBe(before + 1);
      await db.user.update({ where: { id: uid }, data: { role: "ADMIN" } });
      const stats = await dispatch(
        new Request(origin + "/api/admin/list?tab=ai", { headers: { cookie } }),
        ["admin", "list"],
      );
      expect(stats.status).toBe(200);
      const overview = await stats.json();
      expect(overview.ai.today.questions).toBeGreaterThanOrEqual(50);
      expect(overview.ai.today.arrangements).toBeGreaterThanOrEqual(4);
      expect(overview.ai.limits.globalDailyQuestions).toBeNull();
      expect(overview.ai.jobs.length).toBeGreaterThanOrEqual(1);
      expect(JSON.stringify(overview)).not.toContain("local-fake-only");
    });
    it("charges crash recovery on today's durable quota and preserves the prior day", async () => {
      const created = await (
        await call("uploads", {
          files: [{ fileName: "recover.txt", size: 1, sha256: digest("x") }],
          groupImages: false,
        })
      ).json();
      const row = created.items[0];
      const path = "uploads/" + row.id + "/assets/" + row.assets[0].id;
      await dispatch(
        new Request(origin + "/api/" + path, {
          method: "PUT",
          headers: {
            origin,
            cookie,
            "content-type": "application/octet-stream",
          },
          body: "x",
        }),
        path.split("/"),
      );
      const queued = await (
        await call("uploads/" + row.id + "/arrange", {})
      ).json();
      const yesterday = new Date(Date.now() - 86400000);
      await db.usageEvent.updateMany({
        where: { subjectId: queued.jobId },
        data: { createdAt: yesterday },
      });
      await db.job.update({
        where: { id: queued.jobId },
        data: { status: "RUNNING", attempts: 1, leaseUntil: yesterday },
      });
      expect(await runWorkerOnce()).toBe(true);
      const job = await db.job.findUniqueOrThrow({
        where: { id: queued.jobId },
      });
      expect(job.status).toBe("DONE");
      expect(job.attempts).toBe(2);
      const charges = await db.usageEvent.findMany({
        where: { subjectId: queued.jobId },
        orderBy: { createdAt: "asc" },
      });
      expect(charges.length).toBe(2);
      expect(charges[0].createdAt.getTime()).toBe(yesterday.getTime());
      expect(charges[1].inputTokens).toBe(20);
      const total = await db.usageEvent.count({
        where: {
          userId: uid,
          purpose: "ARRANGE",
          createdAt: { gte: new Date(Date.now() - 3600000) },
        },
      });
      if (total < 20)
        await db.usageEvent.createMany({
          data: Array.from({ length: 20 - total }, () => ({
            userId: uid,
            purpose: "ARRANGE",
          })),
        });
      const denied = await dispatch(
        new Request(origin + "/api/uploads/" + row.id + "/arrange?retry=1", {
          method: "POST",
          headers: { origin, cookie, "content-type": "application/json" },
          body: "{}",
        }),
        ["uploads", row.id, "arrange"],
      );
      expect(denied.status).toBe(429);
    });
    it("serializes a member reservation and a bearer import at the same storage ceiling", async () => {
      const raw = token();
      await db.importToken.create({
        data: { ownerId: uid, hash: digest(raw), label: "isolated test" },
      });
      const bearer = "Bearer " + raw;
      const imported = await dispatch(
        new Request(origin + "/api/imports", {
          method: "POST",
          headers: {
            Authorization: bearer,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            key: randomUUID(),
            title: "concurrent import",
            kind: "GENERAL",
            fileName: "import.txt",
            size: 4,
            sha256: digest("abcd"),
          }),
        }),
        ["imports"],
      );
      expect(imported.status).toBe(200);
      const row = await imported.json();
      const stats = await storageStats(db);
      let remaining = quotaBytes - stats.usedBytes - stats.reservedBytes - 4;
      const sizes: number[] = [];
      while (remaining > 0) {
        const n = Math.min(2147483647, remaining);
        sizes.push(n);
        remaining -= n;
      }
      await db.resource.create({
        data: {
          title: "isolated quota ballast",
          kind: "GENERAL",
          format: "txt",
          fileSize: 1,
          uploadedById: uid,
          assets: {
            create: sizes.map((fileSize, order) => ({
              fileName: "ballast" + order + ".txt",
              format: "txt",
              fileSize,
              order,
              storageKey: randomUUID(),
            })),
          },
        },
      });
      const [member, cli] = await Promise.all([
        call("uploads", {
          files: [{ fileName: "member.txt", size: 4, sha256: digest("abcd") }],
          groupImages: false,
        }),
        dispatch(
          new Request(origin + "/api/imports/" + row.id + "/file", {
            method: "PUT",
            headers: {
              Authorization: bearer,
              "content-type": "application/octet-stream",
            },
            body: "abcd",
          }),
          ["imports", row.id, "file"],
        ),
      ]);
      expect([member.status, cli.status].sort()).toEqual([200, 507]);
      const after = await storageStats(db);
      expect(after.usedBytes + after.reservedBytes).toBeLessThanOrEqual(
        quotaBytes,
      );
    });
  },
);
