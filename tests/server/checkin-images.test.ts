import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dispatch } from "../../src/server/router";
import { db } from "../../src/server/db";
import { digest, token } from "../../src/server/security";

describe("checkin image attachments and visibility", () => {
  const userIds: string[] = [];
  let cookieA = "";
  let cookieB = "";
  let dir = "";
  const prevDataDir = process.env.DATA_DIR;

  async function call(path: string, method: string, body: unknown, cookie: string) {
    const init: RequestInit = {
      method,
      headers: {
        cookie,
        origin: "http://127.0.0.1:3000",
      },
    };
    if (body instanceof FormData) {
      init.body = body;
    } else if (body !== undefined) {
      init.headers = {
        ...init.headers,
        "content-type": "application/json",
      };
      init.body = JSON.stringify(body);
    }
    return dispatch(
      new Request(`http://127.0.0.1:3000/api/${path}`, init),
      path.split("/"),
    );
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "checkin-img-"));
    process.env.DATA_DIR = dir;
    for (let i = 0; i < 2; i++) {
      const u = await db.user.create({
        data: {
          username: "ci_" + randomUUID(),
          nickname: i === 0 ? "同学A" : "同学B",
          passwordHash: "unused",
          role: "MEMBER",
        },
      });
      userIds.push(u.id);
      const raw = token();
      await db.session.create({
        data: {
          userId: u.id,
          hash: digest(raw),
          expiresAt: new Date(Date.now() + 600_000),
        },
      });
      if (i === 0) cookieA = "bookroom_session=" + raw;
      else cookieB = "bookroom_session=" + raw;
    }
  });

  afterAll(async () => {
    await db.checkIn.deleteMany({ where: { userId: { in: userIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    await rm(dir, { recursive: true, force: true });
  });

  it("uploads a checkin image and enforces visibility on image serving", async () => {
    const png = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 3,
        background: { r: 80, g: 130, b: 95 },
      },
    })
      .png()
      .toBuffer();

    const fd = new FormData();
    fd.append("file", new File([new Uint8Array(png)], "note.png", { type: "image/png" }));

    const upRes = await call("checkins/image", "POST", fd, cookieA);
    expect(upRes.status).toBe(200);
    const { key } = await upRes.json();
    expect(key).toMatch(/^[a-f0-9-]{36}$/i);

    const savePub = await call(
      "checkins",
      "POST",
      {
        content: "今天整理了高数笔记",
        type: "STUDY",
        visibility: "MEMBERS",
        imageKeys: [key],
      },
      cookieA,
    );
    expect(savePub.status).toBe(200);
    const created = await savePub.json();
    expect(created.imageKeys).toEqual([key]);

    const imgMember = await call(
      `checkins/${created.id}/image/0`,
      "GET",
      undefined,
      cookieB,
    );
    expect(imgMember.status).toBe(200);
    expect(imgMember.headers.get("content-type")).toBe("image/webp");

    const savePriv = await call(
      "checkins",
      "POST",
      {
        content: "仅自己可见的反思",
        type: "STUDY",
        visibility: "PRIVATE",
        imageKeys: [key],
      },
      cookieA,
    );
    expect(savePriv.status).toBe(200);

    const imgDenied = await call(
      `checkins/${created.id}/image/0`,
      "GET",
      undefined,
      cookieB,
    );
    expect(imgDenied.status).toBe(403);

    const imgOwner = await call(
      `checkins/${created.id}/image/0`,
      "GET",
      undefined,
      cookieA,
    );
    expect(imgOwner.status).toBe(200);
  });
});
