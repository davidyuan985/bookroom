import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { digest, token } from "../../src/server/security";
import { runWorkerOnce } from "../../src/server/ai";
import { userFields } from "../../src/server/auth";
import { compactAiResults } from "../../src/server/retention";
import { assetPath } from "../../src/server/storage";
import {
  accessibleResource,
  assertResourceAccess,
} from "../../src/server/uploads";

describe.skipIf(process.env.BOOKROOM_TEST_DATABASE !== "1")(
  "local maintenance access and prepared evidence",
  () => {
    const env = {
      mode: process.env.CONTENT_PROCESSING_MODE,
      data: process.env.DATA_DIR,
      key: process.env.DEEPSEEK_API_KEY,
    };
    const origin = process.env.APP_URL || "http://localhost";
    const ids: string[] = [];
    let cookie = "",
      member = "",
      bearer = "",
      otherBearer = "",
      resource = "",
      asset = "",
      record = "",
      directory = "";
    const text = "本地提取：番茄需要充足日照。",
      sha = digest(text);
    const metadata = {
      key: randomUUID(),
      title: "本地维护测试",
      kind: "GENERAL",
      fileName: "local.txt",
      size: Buffer.byteLength(text),
      sha256: sha,
    };
    async function call(
      path: string,
      method = "GET",
      data?: unknown,
      auth = cookie,
    ) {
      return dispatch(
        new Request(origin + "/api/" + path, {
          method,
          headers: {
            origin,
            ...(auth.startsWith("Bearer ")
              ? { Authorization: auth }
              : { cookie: auth }),
            "content-type":
              typeof data === "string"
                ? "application/octet-stream"
                : "application/json",
          },
          ...(data === undefined
            ? {}
            : { body: typeof data === "string" ? data : JSON.stringify(data) }),
        }),
        path.split("/"),
      );
    }
    beforeAll(async () => {
      process.env.CONTENT_PROCESSING_MODE = "local";
      process.env.DEEPSEEK_API_KEY = "local-test-no-network";
      directory = await mkdtemp(join(tmpdir(), "local-maintenance-"));
      process.env.DATA_DIR = directory;
      for (let i = 0; i < 3; i++) {
        const u = await db.user.create({
          data: {
            username: "local" + randomUUID(),
            nickname: "本地维护测试",
            passwordHash: "unused",
            role: i === 1 ? "MEMBER" : "ADMIN",
          },
        });
        ids.push(u.id);
        const raw = token();
        await db.session.create({
          data: {
            userId: u.id,
            hash: digest(raw),
            expiresAt: new Date(Date.now() + 600000),
          },
        });
        if (i === 1) member = "bookroom_session=" + raw;
        else if (i === 0) cookie = "bookroom_session=" + raw;
        const b = token();
        await db.importToken.create({
          data: { ownerId: u.id, label: "local test", hash: digest(b) },
        });
        if (i === 2) otherBearer = "Bearer " + b;
        else if (i === 0) bearer = "Bearer " + b;
      }
      const created = await call("imports", "POST", metadata, bearer);
      expect(created.status).toBe(200);
      const r = await created.json();
      record = r.id;
      resource = r.resourceId;
      expect(
        (await call(`imports/${record}/file`, "PUT", text, bearer)).status,
      ).toBe(200);
      expect(
        (await call(`imports/${record}/publish`, "POST", {}, bearer)).status,
      ).toBe(200);
      asset = (
        await db.asset.findFirstOrThrow({ where: { resourceId: resource } })
      ).id;
    });
    afterAll(async () => {
      vi.unstubAllGlobals();
      await db.aiAttempt.deleteMany({ where: { userId: { in: ids } } });
      await db.resource.deleteMany({ where: { uploadedById: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
      for (const [key, value] of Object.entries({
        CONTENT_PROCESSING_MODE: env.mode,
        DATA_DIR: env.data,
        DEEPSEEK_API_KEY: env.key,
      })) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await rm(directory, { recursive: true, force: true });
    });
    it("blocks member upload and cloud arrangement without queueing a task", async () => {
      expect((await call("uploads", "POST", {}, member)).status).toBe(403);
      const created = await call("uploads", "POST", {
        files: [{ fileName: "draft.txt", size: 1, sha256: digest("x") }],
        groupImages: false,
      });
      expect(created.status).toBe(200);
      const draft = (await created.json()).items[0];
      expect(
        (await call(`uploads/${draft.id}/arrange`, "POST", {})).status,
      ).toBe(409);
      expect(await runWorkerOnce()).toBe(false);
      expect(await db.job.count({ where: { resourceId: resource } })).toBe(0);
    });
    it("does not parse an uncached source or charge questions without evidence", async () => {
      const r = await call(`resources/${resource}/text`);
      expect((await r.json()).chunks).toEqual([]);
      const before = await db.aiAttempt.count({
        where: { resourceId: resource },
      });
      expect(
        (
          await call(`resources/${resource}/ask`, "POST", {
            question: "介绍内容",
            requestKey: randomUUID(),
          })
        ).status,
      ).toBe(409);
      expect(
        await db.aiAttempt.count({ where: { resourceId: resource } }),
      ).toBe(before);
    });
    it("binds prepared evidence to the original SHA and maintains import ownership", async () => {
      const prepared = {
        sha256: sha,
        chunks: [{ locator: "正文", text }],
        truncated: false,
      };
      expect(
        (await call(`admin/assets/${asset}/text`, "PUT", prepared, member))
          .status,
      ).toBe(403);
      expect(
        (await call(`imports/${record}/text`, "PUT", prepared, otherBearer))
          .status,
      ).toBe(404);
      expect(
        (
          await call(
            `imports/${record}/text`,
            "PUT",
            { ...prepared, sha256: "0".repeat(64) },
            bearer,
          )
        ).status,
      ).toBe(409);
      expect(
        (await call(`imports/${record}/text`, "PUT", prepared, bearer)).status,
      ).toBe(200);
      expect(
        (await call(`admin/assets/${asset}/text`, "PUT", prepared)).status,
      ).toBe(200);
      const stored = await (await call(`resources/${resource}/text`)).json();
      expect(stored.chunks[0].id).toBe(asset + "-0");
      const a = await db.asset.findUniqueOrThrow({ where: { id: asset } });
      await rm(assetPath(a.storageKey!, "blob"));
      const fetch = vi.fn(async (_input: unknown, _options?: RequestInit) =>
        Response.json({
          choices: [{ message: { content: `番茄需要日照。[${asset}-0]` } }],
          usage: { prompt_tokens: 20, completion_tokens: 10 },
        }),
      );
      vi.stubGlobal("fetch", fetch);
      const answer = await call(
        `resources/${resource}/ask`,
        "POST",
        { question: "番茄需要什么", requestKey: randomUUID() },
        member,
      );
      expect(answer.status).toBe(200);
      expect((await answer.json()).sources[0].id).toBe(asset + "-0");
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(
        JSON.stringify(JSON.parse(fetch.mock.calls[0]?.[1]?.body as string)),
      ).not.toContain("image_url");
      vi.unstubAllGlobals();
      const repeated = await call("imports", "POST", metadata, bearer);
      expect((await repeated.json()).resourceId).toBe(resource);
    });
    it("omits textCache from accessibleResource and enforces assertResourceAccess", async () => {
      const adminUser = await db.user.findUniqueOrThrow({
        where: { id: ids[0] },
        select: userFields,
      });
      const memberUser = await db.user.findUniqueOrThrow({
        where: { id: ids[1] },
        select: userFields,
      });
      const loaded = await accessibleResource(resource, adminUser);
      expect(loaded.assets.length).toBeGreaterThan(0);
      expect("textCache" in loaded.assets[0]).toBe(false);
      await expect(
        assertResourceAccess(resource, memberUser),
      ).resolves.toBeUndefined();

      const draft = await db.resource.create({
        data: {
          title: "草稿隔离测试",
          kind: "GENERAL",
          uploadedById: ids[0],
          format: "txt",
          fileSize: 1,
          status: "DRAFT",
        },
      });
      const hidden = await db.resource.create({
        data: {
          title: "隐藏隔离测试",
          kind: "GENERAL",
          uploadedById: ids[0],
          format: "txt",
          fileSize: 1,
          status: "HIDDEN",
        },
      });
      await expect(
        assertResourceAccess(draft.id, memberUser),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        assertResourceAccess(hidden.id, adminUser),
      ).rejects.toMatchObject({ status: 404 });
    });
    it("archives aged non-pending AI attempt results without altering token counts", async () => {
      const now = new Date();
      const oldDate = new Date(now.getTime() - 31 * 86_400_000);
      const lease = new Date(now.getTime() + 60_000);
      const oldSucceeded = await db.aiAttempt.create({
        data: {
          userId: ids[0],
          resourceId: resource,
          requestKey: randomUUID(),
          status: "SUCCEEDED",
          inputTokens: 120,
          outputTokens: 45,
          result: { answer: "old ok" },
          createdAt: oldDate,
          leaseUntil: lease,
        },
      });
      const oldFailed = await db.aiAttempt.create({
        data: {
          userId: ids[0],
          resourceId: resource,
          requestKey: randomUUID(),
          status: "FAILED",
          httpStatus: 502,
          inputTokens: 10,
          outputTokens: 0,
          result: { error: "bad gateway" },
          createdAt: oldDate,
          leaseUntil: lease,
        },
      });
      const oldPending = await db.aiAttempt.create({
        data: {
          userId: ids[0],
          resourceId: resource,
          requestKey: randomUUID(),
          status: "PENDING",
          createdAt: oldDate,
          leaseUntil: lease,
        },
      });
      const freshSucceeded = await db.aiAttempt.create({
        data: {
          userId: ids[0],
          resourceId: resource,
          requestKey: randomUUID(),
          status: "SUCCEEDED",
          inputTokens: 80,
          outputTokens: 30,
          result: { answer: "fresh ok" },
          createdAt: now,
          leaseUntil: lease,
        },
      });

      const firstCount = await compactAiResults(now, 30);
      expect(firstCount).toBeGreaterThanOrEqual(2);

      const checkRows = async () => {
        const s = await db.aiAttempt.findUniqueOrThrow({
          where: { id: oldSucceeded.id },
        });
        expect(s.result).toEqual({ archived: true });
        expect(s.inputTokens).toBe(120);
        expect(s.outputTokens).toBe(45);
        expect(s.status).toBe("SUCCEEDED");

        const f = await db.aiAttempt.findUniqueOrThrow({
          where: { id: oldFailed.id },
        });
        expect(f.result).toEqual({ archived: true });
        expect(f.httpStatus).toBe(502);
        expect(f.inputTokens).toBe(10);
        expect(f.outputTokens).toBe(0);
        expect(f.status).toBe("FAILED");

        const p = await db.aiAttempt.findUniqueOrThrow({
          where: { id: oldPending.id },
        });
        expect(p.result).toBeNull();
        expect(p.status).toBe("PENDING");

        const fresh = await db.aiAttempt.findUniqueOrThrow({
          where: { id: freshSucceeded.id },
        });
        expect(fresh.result).toEqual({ answer: "fresh ok" });
      };

      await checkRows();
      await compactAiResults(now, 30);
      await checkRows();
    });
  },
);
