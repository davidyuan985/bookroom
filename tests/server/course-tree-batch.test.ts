import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { digest, token } from "../../src/server/security";

const run = process.env.BOOKROOM_TEST_DATABASE === "1";

describe.skipIf(!run)("course tree hierarchy and batch zip download", () => {
  const origin = process.env.APP_URL || "http://localhost";
  const previousDataDir = process.env.DATA_DIR;
  let dataDir = "";
  let userId = "";
  let cookie = "";
  let parentCourseId = "";
  let childCourseId = "";
  const createdResourceIds: string[] = [];

  async function call(path: string, method = "GET", body?: unknown) {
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

  beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "bookroom-tree-"));
    process.env.DATA_DIR = dataDir;
    userId = randomUUID();
    const tok = token();
    await db.user.create({
      data: {
        id: userId,
        username: `tree-${Date.now()}`,
        passwordHash: "x",
        nickname: "TreeTester",
        role: "ADMIN",
      },
    });
    await db.session.create({
      data: {
        hash: digest(tok),
        userId,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    cookie = `bookroom_session=${tok}`;
  });

  afterAll(async () => {
    process.env.DATA_DIR = previousDataDir;
    await db.resource.deleteMany({ where: { id: { in: createdResourceIds } } });
    if (childCourseId) await db.course.deleteMany({ where: { id: childCourseId } });
    if (parentCourseId) await db.course.deleteMany({ where: { id: parentCourseId } });
    if (userId) await db.user.deleteMany({ where: { id: userId } });
    if (dataDir) await rm(dataDir, { recursive: true, force: true });
  });

  it("creates 2-level parent/child courses, aggregates child resources, and streams batch ZIP", async () => {
    const parentRes = await call("courses", "POST", {
      name: `理学测试_${Date.now()}`,
      iconKey: "math",
    });
    expect(parentRes.status).toBe(200);
    const parent = (await parentRes.json()) as { id: string; iconKey: string };
    expect(parent.iconKey).toBe("math");
    parentCourseId = parent.id;

    const childRes = await call("courses", "POST", {
      name: `高等数学测试_${Date.now()}`,
      iconKey: "math",
      parentId: parentCourseId,
    });
    expect(childRes.status).toBe(200);
    const child = (await childRes.json()) as { id: string; parentId: string };
    expect(child.parentId).toBe(parentCourseId);
    childCourseId = child.id;

    // Seed two published assets on disk for batch download
    for (const [idx, text] of ["note one", "note two"].entries()) {
      const storageKey = randomUUID();
      const buf = Buffer.from(text, "utf8");
      await writeFile(join(dataDir, `${storageKey}.blob`), buf);
      const rid = randomUUID();
      createdResourceIds.push(rid);
      await db.resource.create({
        data: {
          id: rid,
          title: `讲义${idx + 1}`,
          kind: "COURSE",
          courseId: childCourseId,
          uploadedById: userId,
          format: "txt",
          fileName: `note-${idx + 1}.txt`,
          fileSize: buf.byteLength,
          assetKey: storageKey,
          status: "PUBLISHED",
          publishedAt: new Date(),
          assets: {
            create: {
              fileName: `note-${idx + 1}.txt`,
              format: "txt",
              fileSize: buf.byteLength,
              storageKey,
              sha256: createHash("sha256").update(buf).digest("hex"),
              complete: true,
              order: 0,
            },
          },
        },
      });
    }

    // Parent course resource filter includes child course resources
    const listRes = await call(`resources?courseId=${parentCourseId}`);
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { items: { id: string }[]; total: number };
    expect(listed.total).toBe(2);

    // Parent course DTO reflects children and aggregated resourceCount
    const getParent = await call(`courses/${parentCourseId}`);
    expect(getParent.status).toBe(200);
    const pDto = (await getParent.json()) as {
      resourceCount: number;
      children: { id: string; resourceCount: number }[];
    };
    expect(pDto.resourceCount).toBe(2);
    expect(pDto.children).toHaveLength(1);
    expect(pDto.children[0].resourceCount).toBe(2);

    // Batch download returns valid ZIP with both files
    const zipRes = await call("resources/batch-download", "POST", {
      resourceIds: createdResourceIds,
    });
    expect(zipRes.status).toBe(200);
    expect(zipRes.headers.get("content-type")).toBe("application/zip");
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    const zip = await JSZip.loadAsync(zipBuf);
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual(["note-1.txt", "note-2.txt"]);
    expect(await zip.file("note-1.txt")!.async("string")).toBe("note one");
    expect(await zip.file("note-2.txt")!.async("string")).toBe("note two");
  });
});
