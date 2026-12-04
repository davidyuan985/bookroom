import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { hashPassword } from "../../src/server/security";

const ORIGIN = "http://localhost";

async function loginAs(username: string, password: string) {
  const res = await dispatch(
    new Request(`${ORIGIN}/api/auth/login`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    }),
    ["auth", "login"],
  );
  return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function call(path: string, cookie: string, method = "GET") {
  const headers = new Headers({ Cookie: cookie });
  if (method !== "GET") {
    headers.set("Origin", ORIGIN);
    headers.set("Content-Type", "application/json");
  }
  return dispatch(
    new Request(`${ORIGIN}/api/${path}`, {
      method,
      headers,
      ...(method === "GET" ? {} : { body: "{}" }),
    }),
    path.split("/"),
  );
}

describe("Daily fortune check-in and gated quote draw", () => {
  const userIds: string[] = [];
  let cookie1 = "";
  let cookie2 = "";

  beforeAll(async () => {
    process.env.APP_URL = ORIGIN;
    await db.quote.createMany({
      data: Array.from({ length: 12 }, (_, i) => ({
        date: `test-pool-${Date.now()}-${i}`,
        text: `测试赠语第 ${i + 1} 句`,
        author: "测试作者",
        source: "",
      })),
    });
    const pw = "fortune-password-123";
    const hash = await hashPassword(pw);
    const u1 = await db.user.create({
      data: { username: `f1_${Date.now().toString(36)}`, nickname: "同学甲", passwordHash: hash },
    });
    const u2 = await db.user.create({
      data: { username: `f2_${Date.now().toString(36)}`, nickname: "同学乙", passwordHash: hash },
    });
    userIds.push(u1.id, u2.id);
    cookie1 = await loginAs(u1.username, pw);
    cookie2 = await loginAs(u2.username, pw);
  });

  afterAll(async () => {
    if (userIds.length) {
      await db.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await db.quote.deleteMany({ where: { date: { startsWith: "test-pool-" } } });
  });

  it("gates quote and fortune until daily check-in, then returns deterministic per-user results", async () => {
    const before = await call("quotes/today", cookie1);
    expect(before.status).toBe(200);
    const beforeJson = (await before.json()) as {
      checkedIn: boolean;
      fortune: unknown;
      quote: unknown;
    };
    expect(beforeJson.checkedIn).toBe(false);
    expect(beforeJson.fortune).toBeNull();
    expect(beforeJson.quote).toBeNull();

    const checkin1 = await call("quotes/checkin", cookie1, "POST");
    expect(checkin1.status).toBe(200);
    const c1Json = (await checkin1.json()) as {
      checkedIn: boolean;
      fortune: { level: string; good: unknown[]; bad: unknown[]; streak: number };
      quote: { id: string; text: string } | null;
    };
    expect(c1Json.checkedIn).toBe(true);
    expect(c1Json.fortune.good).toHaveLength(2);
    expect(c1Json.fortune.bad).toHaveLength(2);
    expect(c1Json.fortune.streak).toBeGreaterThanOrEqual(1);
    expect(c1Json.quote?.text).toBeTruthy();

    const after = await call("quotes/today", cookie1);
    const afterJson = (await after.json()) as typeof c1Json;
    expect(afterJson.checkedIn).toBe(true);
    expect(afterJson.quote?.id).toBe(c1Json.quote?.id);

    const checkin2 = await call("quotes/checkin", cookie2, "POST");
    expect(checkin2.status).toBe(200);
  });
});
