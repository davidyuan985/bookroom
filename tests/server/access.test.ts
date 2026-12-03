import { describe, expect, it } from "vitest";
import { dispatch } from "../../src/server/router";

describe("API access boundary", () => {
  it("requires a cookie session for member and admin endpoints", async () => {
    for (const path of [
      "me",
      "stats",
      "courses",
      "resources",
      "topics",
      "checkins",
      "admin/overview",
    ]) {
      const response = await dispatch(
        new Request("http://localhost/api/" + path),
        path.split("/"),
      );
      expect(response.status, path).toBe(401);
    }
  });
  it("requires a bearer token for imports even with an unrelated cookie", async () => {
    const response = await dispatch(
      new Request("http://localhost/api/imports", {
        method: "POST",
        headers: { Cookie: "bookroom_session=wrong" },
      }),
      ["imports"],
    );
    expect(response.status).toBe(401);
  });
  it("rejects a cookie mutation without an Origin including before login", async () => {
    process.env.APP_URL ??= "http://localhost";
    const response = await dispatch(
      new Request("http://localhost/api/auth/login", { method: "POST" }),
      ["auth", "login"],
    );
    expect(response.status).toBe(403);
  });
});
