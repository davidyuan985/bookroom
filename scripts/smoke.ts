import { existsSync } from "node:fs";
import { performance } from "node:perf_hooks";
if (existsSync(".env")) process.loadEnvFile(".env");
async function main() {
  const base = process.env.APP_URL || "http://127.0.0.1:3000";
  if (!["127.0.0.1", "localhost"].includes(new URL(base).hostname))
    throw new Error("此烟雾检查仅用于本机开发环境");
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: process.env.ADMIN_USERNAME,
      password: process.env.ADMIN_PASSWORD,
    }),
  });
  if (!login.ok) throw new Error(`登录失败：${login.status}`);
  const cookie = login.headers.get("set-cookie")!.split(";")[0],
    started = performance.now();
  const paths = ["/resources", "/topics", "/stats", "/courses", "/checkins"];
  const results = await Promise.all(
    Array.from({ length: 10 }, async (_, i) => {
      const before = performance.now(),
        r = await fetch(base + "/api" + paths[i % paths.length], {
          headers: { Cookie: cookie },
        });
      await r.arrayBuffer();
      return {
        path: paths[i % paths.length],
        status: r.status,
        ms: Math.round(performance.now() - before),
      };
    }),
  );
  console.log(
    JSON.stringify(
      {
        concurrentRequests: 10,
        totalMs: Math.round(performance.now() - started),
        results,
      },
      null,
      2,
    ),
  );
  if (results.some((r) => r.status !== 200)) process.exitCode = 1;
  await fetch(base + "/api/auth/logout", {
    method: "POST",
    headers: { Cookie: cookie, Origin: base },
  });
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
