import { test, expect } from "@playwright/test";

test("members sign in, publish a topic, reply, and save a private check-in", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /把好内容，\s*留在同学之间。/ }),
  ).toBeVisible();
  await page
    .getByLabel("用户名", { exact: true })
    .fill(process.env.TEST_USERNAME || "admin");
  await page
    .getByLabel("密码", { exact: true })
    .fill(process.env.TEST_PASSWORD || "Bookroom-test-2026!");
  await page.getByRole("button", { name: "进入书房", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /，书房管理员。/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "写点什么", exact: true }).click();
  const title = `一起读书 ${Date.now()}`;
  await page.getByLabel("话题标题").fill(title);
  await page
    .getByLabel("想和大家聊什么")
    .fill("刚刚读到一个有趣的段落，想听听大家的理解。");
  await page.getByRole("button", { name: "发布话题" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByLabel("写下你的回应").fill("我也想分享一个角度。");
  await page.getByRole("button", { name: "发送回应" }).click();
  await expect(
    page.getByText("我也想分享一个角度。", { exact: true }),
  ).toBeVisible();
  await page.goto("/checkins");
  await page
    .getByLabel("今天的记录")
    .fill("今天阅读了二十页，记下一点新想法。");
  await page.getByLabel("可见范围").selectOption("PRIVATE");
  await page.getByRole("button", { name: "保存今日记录" }).click();
  await expect(page.getByText("今日记录已保存")).toBeVisible();
  await expect(
    page.getByText("今天阅读了二十页，记下一点新想法。").first(),
  ).toBeVisible();
});

test("mobile navigation fits without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /把好内容，\s*留在同学之间。/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
