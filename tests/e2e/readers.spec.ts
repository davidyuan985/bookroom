import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";
import { sampleEPUB, samplePDF } from "../../scripts/demo";
import JSZip from "jszip";

let cachedCookies: Awaited<ReturnType<BrowserContext["cookies"]>> = [];
async function login(page: Page) {
  if (cachedCookies.length) {
    await page.context().addCookies(cachedCookies);
    return process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
  }
  const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
  const response = await page.request.post("/api/auth/login", {
    headers: { Origin: base },
    data: {
      username: process.env.TEST_USERNAME || "admin",
      password: process.env.TEST_PASSWORD || "Bookroom-test-2026!",
    },
  });
  expect(response.ok()).toBeTruthy();
  cachedCookies = await page.context().cookies(base);
  return base;
}
async function upload(page: Page, format: string, data: Buffer) {
  const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
  const tokenResponse = await page.request.post("/api/admin/tokens", {
    headers: { Origin: base },
    data: { label: "浏览器验证" },
  });
  const credential = await tokenResponse.json();
  expect(tokenResponse.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${credential.token}` };
  try {
    const create = await page.request.post("/api/imports", {
      headers,
      data: {
        key: `browser-${randomUUID()}`,
        title: `阅读验证 ${format.toUpperCase()}`,
        kind: "LITERATURE",
        fileName: `sample.${format}`,
        size: data.length,
        sha256: createHash("sha256").update(data).digest("hex"),
      },
    });
    expect(create.ok()).toBeTruthy();
    const record = await create.json();
    const uploaded = await page.request.put(`/api/imports/${record.id}/file`, {
      headers: { ...headers, "Content-Type": "application/octet-stream" },
      data,
    });
    expect(uploaded.ok()).toBeTruthy();
    expect(
      (
        await page.request.post(`/api/imports/${record.id}/publish`, {
          headers,
          data: {},
        })
      ).ok(),
    ).toBeTruthy();
    return record.resourceId as string;
  } finally {
    await page.request.delete(`/api/admin/tokens/${credential.id}`, {
      headers: { Origin: base },
    });
  }
}
async function hide(page: Page, id: string, base: string) {
  await page.request.patch(`/api/admin/resources/${id}`, {
    headers: { Origin: base },
    data: { status: "HIDDEN" },
  });
}

test("TXT reader paginates, escapes text and restores saved position", async ({
  page,
}) => {
  const base = await login(page);
  const content = Buffer.from(
    "读书记录\n" +
      "文字里的问题，值得和同学一起讨论。\n".repeat(550) +
      "<script>window.__txtExecuted=true</script>",
  );
  const id = await upload(page, "txt", content);
  try {
    await page.goto(`/resources/${id}/read`);
    await expect(page.locator(".txt-reader")).toContainText("读书记录");
    await page.getByRole("button", { name: "下一段" }).click();
    await expect(page.getByText(/第 2 \/ /)).toBeVisible();
    await expect
      .poll(async () => {
        const r = await page.request.get(`/api/resources/${id}/progress`);
        return (await r.json()).progress?.position;
      })
      .toBe("4000");
    await page.reload();
    await expect(page.getByText(/第 2 \/ /)).toBeVisible();
    expect(await page.evaluate(() => "__txtExecuted" in window)).toBeFalsy();
  } finally {
    await hide(page, id, base);
  }
});

test("PDF renders locally and saves its page", async ({ page }) => {
  const base = await login(page),
    id = await upload(page, "pdf", samplePDF());
  try {
    await page.goto(`/resources/${id}/read`);
    await expect(page.getByLabel("PDF 页码")).toHaveValue("1");
    await expect
      .poll(() =>
        page.locator("canvas").evaluate((el: HTMLCanvasElement) => el.width),
      )
      .toBeGreaterThan(200);
    await expect
      .poll(async () => {
        const r = await page.request.get(`/api/resources/${id}/progress`);
        return (await r.json()).progress?.format;
      })
      .toBe("pdf");
  } finally {
    await hide(page, id, base);
  }
});

test("EPUB displays chapters while stripping scripts and remote trackers", async ({
  page,
}) => {
  const base = await login(page),
    id = await upload(page, "epub", await sampleEPUB(true));
  const remote: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("example.invalid")) remote.push(r.url());
  });
  try {
    await page.goto(`/resources/${id}/read`);
    await expect(
      page
        .frameLocator(".epub-viewport iframe")
        .getByRole("heading", { name: "第 1 封信：从一页开始" }),
    ).toBeVisible({ timeout: 20000 });
    expect(await page.evaluate(() => "__epubExecuted" in window)).toBeFalsy();
    expect(remote).toHaveLength(0);
    await page.getByLabel("书籍目录").selectOption("chapter2.xhtml");
    await expect(
      page
        .frameLocator(".epub-viewport iframe")
        .getByRole("heading", { name: "第 2 封信：从一页开始" }),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const r = await page.request.get(`/api/resources/${id}/progress`);
        return (await r.json()).progress?.position;
      })
      .toMatch(/^epubcfi/);
  } finally {
    await hide(page, id, base);
  }
});

test("legacy HTML EPUB preserves readable content instead of XML error pages", async ({
  page,
}) => {
  const base = await login(page);
  const zip = await JSZip.loadAsync(await sampleEPUB());
  zip.file(
    "OEBPS/chapter1.xhtml",
    '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd"><html xmlns="http://www.w3.org/1999/xhtml"><head><title>旧版</title></head><body><font size="4"><p>旧版&nbsp;书籍正常显示<p>第二段</font></body></html>',
  );
  const id = await upload(
    page,
    "epub",
    await zip.generateAsync({ type: "nodebuffer" }),
  );
  try {
    await page.goto(`/resources/${id}/read`);
    await expect(
      page.frameLocator(".epub-viewport iframe").locator("body"),
    ).toContainText("书籍正常显示");
    await expect(
      page.frameLocator(".epub-viewport iframe").locator("body"),
    ).not.toContainText("This page contains");
  } finally {
    await hide(page, id, base);
  }
});

test("malformed EPUB fails clearly instead of loading forever", async ({
  page,
}) => {
  const base = await login(page);
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  const id = await upload(
    page,
    "epub",
    await zip.generateAsync({ type: "nodebuffer" }),
  );
  try {
    await page.goto(`/resources/${id}/read`);
    await expect(page.locator(".epub-reader .error-box")).toContainText(
      "EPUB 无法打开",
    );
    await expect(page.getByRole("link", { name: "下载文件" })).toBeVisible();
  } finally {
    await hide(page, id, base);
  }
});

test("ordinary members create a subject and download a published PDF", async ({
  page,
}) => {
  const base = await login(page),
    bytes = samplePDF(),
    id = await upload(page, "pdf", bytes);
  const inviteResponse = await page.request.post("/api/admin/invites", {
    headers: { Origin: base },
    data: { maxUses: 1, expiresInDays: 1 },
  });
  const invite = await inviteResponse.json();
  const context = await page.context().browser()!.newContext({ baseURL: base });
  const member = await context.newPage();
  try {
    const registered = await member.request.post("/api/auth/register", {
      headers: { Origin: base },
      data: {
        username: "m" + randomUUID().slice(0, 8),
        nickname: "验证同学",
        password: "Member-test-2026!",
        inviteCode: invite.code,
      },
    });
    expect(registered.ok()).toBeTruthy();
    await member.goto("/uploads");
    await expect(
      member.getByText("资料由管理员统一维护", { exact: true }),
    ).toBeVisible();
    await expect(
      member.getByRole("link", { name: "维护资料", exact: true }),
    ).toHaveCount(0);
    expect(
      (
        await member.request.post("/api/uploads", {
          headers: { Origin: base },
          data: {},
        })
      ).status(),
    ).toBe(403);
    await member.goto("/courses");
    await member.getByRole("button", { name: "创建科目", exact: true }).click();
    const name = "同学科目 " + Date.now();
    await member.getByLabel("科目名称").fill(name);
    await member.getByLabel("课程简介（选填）").fill("普通成员创建的验证科目");
    await member.getByRole("button", { name: "确认创建", exact: true }).click();
    await expect(
      member.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    const response = await member.request.get(`/api/files/${id}?download=1`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain("attachment");
    expect(Buffer.compare(await response.body(), bytes)).toBe(0);
    await member.goto(`/resources/${id}`);
    const downloadEvent = member.waitForEvent("download");
    await member.getByRole("link", { name: "下载文件", exact: true }).click();
    const download = await downloadEvent;
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  } finally {
    await context.close();
    await hide(page, id, base);
  }
});

test("PDF width settles on mobile without repeated redraws", async ({
  page,
}) => {
  const base = await login(page),
    id = await upload(page, "pdf", samplePDF());
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/resources/${id}/read`);
    await expect(page.getByLabel("PDF 页码")).toHaveValue("1");
    const changes = await page.locator("canvas").evaluate(async (canvas) => {
      await new Promise((r) => setTimeout(r, 500));
      let count = 0;
      const observer = new MutationObserver(
        (list) =>
          (count += list.filter((m) => m.attributeName === "width").length),
      );
      observer.observe(canvas, { attributes: true });
      await new Promise((r) => setTimeout(r, 1400));
      observer.disconnect();
      return count;
    });
    expect(changes).toBeLessThanOrEqual(1);
  } finally {
    await hide(page, id, base);
  }
});

test("authenticated mobile pages remain inside the viewport", async ({
  page,
}) => {
  await login(page);
  await page.goto("/");
  await expect(page.locator(".resource-card").first()).toBeVisible();
  await page.screenshot({ path: ".local/home.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of [
    "/",
    "/library",
    "/courses",
    "/topics",
    "/publish",
    "/checkins",
    "/me",
    "/admin",
  ]) {
    await page.goto(route);
    await expect(page.locator("main h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      route,
    ).toBeTruthy();
  }
  await page.screenshot({ path: ".local/mobile.png", fullPage: true });
});
