import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { hashPassword } from "../../src/server/security";

const ORIGIN = "http://localhost";
const createdUserIds: string[] = [];

function cookieOf(res: Response) {
  return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function call(
  path: string,
  init: RequestInit = {},
  cookie?: string,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.method && !["GET", "HEAD"].includes(init.method)) {
    headers.set("Origin", ORIGIN);
  }
  if (cookie) headers.set("Cookie", cookie);
  return dispatch(new Request(`${ORIGIN}/api/${path}`, { ...init, headers }), path.split("/"));
}

describe("Account password and avatar settings", () => {
  const username = `acct_${Date.now().toString(36)}`;
  const initialPassword = "initial-password-123";
  const nextPassword = "updated-password-456";
  let userId = "";

  beforeAll(async () => {
    process.env.APP_URL = ORIGIN;
    const user = await db.user.create({
      data: {
        username,
        nickname: "测试同学",
        passwordHash: await hashPassword(initialPassword),
      },
    });
    userId = user.id;
    createdUserIds.push(userId);
  });

  afterAll(async () => {
    if (createdUserIds.length) {
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  });

  it("changes password, revokes other sessions, and authenticates with the new password", async () => {
    const login1 = await call("auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: initialPassword }),
    });
    expect(login1.status).toBe(200);
    const cookie1 = cookieOf(login1);

    const login2 = await call("auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: initialPassword }),
    });
    expect(login2.status).toBe(200);
    const cookie2 = cookieOf(login2);

    const wrongRes = await call(
      "me/password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: "wrong-password-000",
          newPassword: nextPassword,
        }),
      },
      cookie1,
    );
    expect(wrongRes.status).toBe(400);

    const okRes = await call(
      "me/password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: initialPassword,
          newPassword: nextPassword,
        }),
      },
      cookie1,
    );
    expect(okRes.status).toBe(200);

    // Current session stays valid; other session is revoked.
    expect((await call("me", {}, cookie1)).status).toBe(200);
    expect((await call("me", {}, cookie2)).status).toBe(401);

    const oldLogin = await call("auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: initialPassword }),
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await call("auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: nextPassword }),
    });
    expect(newLogin.status).toBe(200);
  });

  it("uploads, serves, and deletes user avatars as WebP", async () => {
    const login = await call("auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password: nextPassword }),
    });
    expect(login.status).toBe(200);
    const cookie = cookieOf(login);

    const badForm = new FormData();
    badForm.append("file", new File([Buffer.from("not-an-image")], "bad.png", { type: "image/png" }));
    const badRes = await call("me/avatar", { method: "POST", body: badForm }, cookie);
    expect(badRes.status).toBe(400);

    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 95, g: 114, b: 87 } },
    })
      .png()
      .toBuffer();
    const goodForm = new FormData();
    goodForm.append("file", new File([new Uint8Array(png)], "avatar.png", { type: "image/png" }));
    const uploadRes = await call("me/avatar", { method: "POST", body: goodForm }, cookie);
    expect(uploadRes.status).toBe(200);
    const uploaded = (await uploadRes.json()) as { user: { avatarUpdatedAt: string | null } };
    expect(uploaded.user.avatarUpdatedAt).toBeTruthy();

    const serveRes = await call(`avatars/${userId}`, {}, cookie);
    expect(serveRes.status).toBe(200);
    expect(serveRes.headers.get("content-type")).toBe("image/webp");
    expect((await serveRes.arrayBuffer()).byteLength).toBeGreaterThan(0);

    const delRes = await call("me/avatar", { method: "DELETE" }, cookie);
    expect(delRes.status).toBe(200);
    const deleted = (await delRes.json()) as { user: { avatarUpdatedAt: string | null } };
    expect(deleted.user.avatarUpdatedAt).toBeNull();

    const afterDel = await call(`avatars/${userId}`, {}, cookie);
    expect(afterDel.status).toBe(404);
  });
});
