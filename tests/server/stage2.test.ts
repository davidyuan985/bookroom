import { afterAll, beforeAll, describe, it, expect } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import JSZip from "jszip";
import { tmpdir } from "node:os";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { digest, token } from "../../src/server/security";
const digestLocal = (s: string) => createHash("sha256").update(s).digest("hex");
const run = process.env.BOOKROOM_TEST_DATABASE === "1";
describe.skipIf(!run)("stage 2 member uploads and packs", () => {
  const ids: string[] = [];
  let cookie = "",
    other = "",
    dir = "",
    resource = "",
    asset = "",
    course = "";
  const previous = process.env.DATA_DIR;
  const previousMode = process.env.CONTENT_PROCESSING_MODE;
  const origin = process.env.APP_URL || "http://localhost";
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
          cookie: auth,
          origin,
          "content-type":
            typeof data === "string"
              ? "application/octet-stream"
              : "application/json",
        },
        body:
          data === undefined
            ? undefined
            : typeof data === "string"
              ? data
              : JSON.stringify(data),
      }),
      path.split("?")[0].split("/"),
    );
  }
  beforeAll(async () => {
    process.env.CONTENT_PROCESSING_MODE = "cloud";
    dir = await mkdtemp(join(tmpdir(), "stage2-"));
    process.env.DATA_DIR = dir;
    for (let i = 0; i < 2; i++) {
      const raw = token();
      const u = await db.user.create({
        data: {
          username: "s2" + randomUUID(),
          passwordHash: "unused",
          nickname: "测试",
        },
      });
      ids.push(u.id);
      await db.session.create({
        data: {
          hash: digest(raw),
          userId: u.id,
          expiresAt: new Date(Date.now() + 60000),
        },
      });
      if (i) other = "bookroom_session=" + raw;
      else cookie = "bookroom_session=" + raw;
    }
    const c = await db.course.create({
      data: {
        name: "阶段二" + randomUUID(),
        nameKey: randomUUID(),
        slug: randomUUID(),
      },
    });
    course = c.id;
  });
  afterAll(async () => {
    await db.usageEvent.deleteMany({ where: { userId: { in: ids } } });
    await db.resource.deleteMany({ where: { uploadedById: { in: ids } } });
    await db.topic.deleteMany({ where: { authorId: { in: ids } } });
    await db.course.deleteMany({ where: { id: course } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    process.env.DATA_DIR = previous;
    if (previousMode === undefined) delete process.env.CONTENT_PROCESSING_MODE;
    else process.env.CONTENT_PROCESSING_MODE = previousMode;
    await rm(dir, { recursive: true, force: true });
  });
  it("paginates uploads and course packs with stable default20/max50 bounds", async () => {
    await db.resource.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        title: "分页资料 " + i,
        kind: "GENERAL" as const,
        format: "txt" as const,
        fileSize: 1,
        uploadedById: ids[0],
      })),
    });
    await db.pack.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({
        id: randomUUID(),
        title: "分页资料包 " + i,
        courseId: course,
        authorId: ids[0],
      })),
    });
    for (const path of ["uploads", `courses/${course}/packs`]) {
      const first = await (await call(path + "?page=1")).json(),
        second = await (await call(path + "?page=2")).json();
      expect(first.pageSize).toBe(20);
      expect(first.items).toHaveLength(20);
      expect(second.items.length).toBeGreaterThan(0);
      const ids = new Set(first.items.map((r: { id: string }) => r.id));
      expect(second.items.every((r: { id: string }) => !ids.has(r.id))).toBe(
        true,
      );
      expect((await (await call(path + "?limit=100")).json()).pageSize).toBe(
        50,
      );
    }
  });
  it("creates private drafts, verifies bytes, preserves completed retry and publishes explicitly", async () => {
    const data = "考试复习重点：矩阵的秩。";
    const meta = {
      files: [
        {
          fileName: "复习.txt",
          size: Buffer.byteLength(data),
          sha256: createHash("sha256").update(data).digest("hex"),
        },
      ],
      groupImages: false,
    };
    const response = await call("uploads", "POST", meta);
    expect(response.status).toBe(200);
    const r = (await response.json()).items[0];
    resource = r.id;
    asset = r.assets[0].id;
    expect(r.status).toBe("DRAFT");
    expect(
      (await call("uploads/" + resource, "GET", undefined, other)).status,
    ).toBe(404);
    expect(
      (await call("assets/" + asset, "GET", undefined, other)).status,
    ).toBe(404);
    expect((await call("files/" + resource)).status).toBe(404);
    expect(
      (await call("uploads/" + resource + "/publish", "POST", {})).status,
    ).toBe(409);
    const p = "uploads/" + resource + "/assets/" + asset;
    expect((await call(p, "PUT", "incorrect")).status).toBe(422);
    expect((await call(p, "PUT", data)).status).toBe(200);
    expect((await call(p, "PUT", data)).status).toBe(200);
    expect(await (await call("assets/" + asset)).text()).toBe(data);
    expect(
      (
        await call("uploads/" + resource, "PATCH", {
          title: "复习资料",
          kind: "COURSE",
          courseId: course,
          materialType: "SUMMARY",
          answerStatus: "UNKNOWN",
        })
      ).status,
    ).toBe(200);
    expect(
      (await call("uploads/" + resource + "/publish", "POST", {})).status,
    ).toBe(200);
    const text = await (await call("resources/" + resource + "/text")).json();
    expect(text.chunks[0].text).toContain("矩阵");
  });

  it("searches partial course aliases and paginates exam metadata", async () => {
    await db.course.update({
      where: { id: course },
      data: { aliases: ["线代测试课程"] },
    });
    const response = await (
      await call(
        "resources?q=" +
          encodeURIComponent("线代测试") +
          "&materialType=SUMMARY&pageSize=1&page=1",
      )
    ).json();
    expect(response.total).toBe(1);
    expect(response.items[0].id).toBe(resource);
    expect(response.pageSize).toBe(1);
    expect(response.page).toBe(1);
    const filename = await (
      await call("resources?q=" + encodeURIComponent("复习.txt"))
    ).json();
    expect(filename.items.some((r: { id: string }) => r.id === resource)).toBe(
      true,
    );
  });
  it("enforces pack ownership and only links published materials", async () => {
    const response = await call("courses/" + course + "/packs", "POST", {
      title: "期末包",
      items: [{ resourceId: resource, note: "先看" }],
      missing: ["试卷"],
    });
    expect(response.status).toBe(200);
    const p = await response.json();
    expect(p.items[0].resource.id).toBe(resource);
    expect(
      (await call("packs/" + p.id, "PATCH", { title: "篡改" }, other)).status,
    ).toBe(403);
  });
  it("requires a course for material requests and validates attached publications", async () => {
    const meta = {
      title: "求试卷",
      content: "需要期末卷",
      category: "MATERIAL_REQUEST",
    };
    expect((await call("topics", "POST", meta)).status).toBe(400);
    const response = await call("topics", "POST", {
      ...meta,
      courseId: course,
      requestedType: "EXAM",
      term: "2026秋",
    });
    expect(response.status).toBe(200);
    const t = await response.json();
    const c = await call("comments", "POST", {
      targetType: "TOPIC",
      targetId: t.id,
      content: "已找到",
      attachedResourceId: resource,
    });
    expect(c.status).toBe(200);
    expect((await c.json()).attachedResource.id).toBe(resource);
  });
  it("validates image signatures, preserves album order in a private ZIP, and links a requested upload", async () => {
    const requested = await (
      await call(
        "topics",
        "POST",
        {
          title: "求图片",
          content: "需要题目",
          category: "MATERIAL_REQUEST",
          courseId: course,
        },
        other,
      )
    ).json();
    const bytes = await sharp({
      create: { width: 800, height: 400, channels: 3, background: "#4321ab" },
    })
      .jpeg()
      .toBuffer();
    const hash = createHash("sha256").update(bytes).digest("hex");
    const uploadKey = randomUUID();
    const meta = {
      files: [
        { fileName: "page1.jpg", size: bytes.length, sha256: hash },
        { fileName: "page2.jpg", size: bytes.length, sha256: hash },
      ],
      groupImages: true,
      requestId: requested.id,
      uploadKey,
    };
    const response = await call("uploads", "POST", meta);
    expect(response.status).toBe(200);
    const album = (await response.json()).items[0];
    expect(album.assets.length).toBe(2);
    expect(
      (await (await call("uploads", "POST", meta)).json()).items[0].id,
    ).toBe(album.id);
    for (const a of album.assets) {
      const path = "uploads/" + album.id + "/assets/" + a.id;
      expect(
        (
          await dispatch(
            new Request(origin + "/api/" + path, {
              method: "PUT",
              headers: {
                cookie,
                origin,
                "content-type": "application/octet-stream",
              },
              body: new Uint8Array(bytes),
            }),
            path.split("/"),
          )
        ).status,
      ).toBe(200);
    }
    expect(
      (
        await call("uploads/" + album.id, "PATCH", {
          assetOrder: [album.assets[1].id, album.assets[0].id],
        })
      ).status,
    ).toBe(200);
    expect(
      (await call("uploads/" + album.id + "/publish", "POST", {})).status,
    ).toBe(200);
    const zipResponse = await call("resources/" + album.id + "/download");
    expect(zipResponse.headers.get("content-type")).toBe("application/zip");
    const zip = await JSZip.loadAsync(await zipResponse.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(["01-page2.jpg", "02-page1.jpg"]);
    const comments = await (
      await call("comments?targetType=TOPIC&targetId=" + requested.id)
    ).json();
    expect(comments.items[0].attachedResource.id).toBe(album.id);
    const n = await db.notification.findMany({
      where: {
        userId: ids[1],
        href: { startsWith: "/topics/" + requested.id },
      },
    });
    expect(n.length).toBeGreaterThan(0);
    const bad = "not an image";
    const invalid = (
      await (
        await call("uploads", "POST", {
          files: [
            { fileName: "bad.png", size: bad.length, sha256: digestLocal(bad) },
          ],
          groupImages: false,
        })
      ).json()
    ).items[0];
    expect(
      (
        await call(
          "uploads/" + invalid.id + "/assets/" + invalid.assets[0].id,
          "PUT",
          bad,
        )
      ).status,
    ).toBe(422);
  });

  it("rejects partial album publication through admin and invalidates old extraction cache", async () => {
    const asset = await db.asset.findFirstOrThrow({
      where: { resourceId: resource },
    });
    await db.asset.update({
      where: { id: asset.id },
      data: {
        textCache: {
          chunks: [{ id: "stale", locator: "stale", text: "STALE EXTRACTION" }],
          truncated: false,
        },
      },
    });
    const extracted = await (
      await call("resources/" + resource + "/text")
    ).json();
    expect(JSON.stringify(extracted)).not.toContain("STALE EXTRACTION");
    expect(
      (await db.asset.findUniqueOrThrow({ where: { id: asset.id } })).textCache,
    ).toMatchObject({ version: 2 });
    const created = await (
      await call("uploads", "POST", {
        files: [{ fileName: "pending.txt", size: 1, sha256: digestLocal("x") }],
        groupImages: false,
      })
    ).json();
    const draft = created.items[0];
    await db.user.update({ where: { id: ids[0] }, data: { role: "ADMIN" } });
    try {
      expect(
        (
          await call("admin/resources/" + draft.id, "PATCH", {
            status: "PUBLISHED",
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await call("admin/resources/" + draft.id, "PATCH", {
            kind: "COURSE",
            courseId: null,
          })
        ).status,
      ).toBe(400);
    } finally {
      await db.user.update({ where: { id: ids[0] }, data: { role: "MEMBER" } });
    }
  });
  it("prevents more than 20 daily member upload resources", async () => {
    const existing = await db.resource.count({
      where: { uploadedById: ids[0], uploadRequestId: { not: null } },
    });
    const files = Array.from({ length: 20 - existing }, (_, i) => ({
      fileName: "quota" + i + ".txt",
      size: 1,
      sha256: digestLocal("x"),
    }));
    if (files.length)
      expect(
        (await call("uploads", "POST", { files, groupImages: false })).status,
      ).toBe(200);
    expect(
      (
        await call("uploads", "POST", {
          files: [{ fileName: "extra.txt", size: 1, sha256: digestLocal("x") }],
          groupImages: false,
        })
      ).status,
    ).toBe(429);
    const draft = await db.resource.findFirstOrThrow({
      where: { uploadedById: ids[0], status: "DRAFT" },
    });
    expect((await call("uploads/" + draft.id, "DELETE")).status).toBe(200);
    expect(
      (
        await call("uploads", "POST", {
          files: [
            {
              fileName: "deletion-bypass.txt",
              size: 1,
              sha256: digestLocal("x"),
            },
          ],
          groupImages: false,
        })
      ).status,
    ).toBe(429);
  });
});
