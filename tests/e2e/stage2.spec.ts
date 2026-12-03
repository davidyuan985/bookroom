import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
let credentials={username:process.env.TEST_USERNAME||"admin",password:process.env.TEST_PASSWORD||"Bookroom-test-2026!"};
let fixtureUser="";
test.beforeAll(async()=>{
  if(!["127.0.0.1","localhost"].includes(new URL(base).hostname))return;
  const {db}=await import("../../src/server/db"),{hashPassword}=await import("../../src/server/security");
  credentials={username:"e2e_"+crypto.randomUUID().slice(0,8),password:"E2E-fixture-2026!"};
  fixtureUser=(await db.user.create({data:{username:credentials.username,nickname:"浏览器测试管理员",passwordHash:await hashPassword(credentials.password),role:"ADMIN"}})).id;
});
test.afterAll(async()=>{
  if(!fixtureUser)return;
  const {db}=await import("../../src/server/db");
  await db.comment.deleteMany({where:{authorId:fixtureUser}});await db.topic.deleteMany({where:{authorId:fixtureUser}});await db.resource.deleteMany({where:{uploadedById:fixtureUser}});await db.usageEvent.deleteMany({where:{userId:fixtureUser}});await db.aiAttempt.deleteMany({where:{userId:fixtureUser}});await db.user.delete({where:{id:fixtureUser}});
});
let cachedCookies: Awaited<ReturnType<BrowserContext["cookies"]>> = [];
// Browser fixtures must not queue paid arrangement work against a configured provider.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/ai/status", (route) =>
    route.fulfill({
      json: {
        configured: false,
        model: "test",
        limits: {
          contextBytes: 8192,
          historyPairs: 2,
          maxOutputTokens: 800,
          dailyQuestions: 50,
        },
      },
    }),
  );
});
async function login(page: Page) {
  if (cachedCookies.length) {
    await page.context().addCookies(cachedCookies);
    return process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
  }
  const r = await page.request.post("/api/auth/login", {
    headers: { Origin: base },
    data: credentials,
  });
  expect(r.ok()).toBeTruthy();
  cachedCookies = await page.context().cookies(base);
}
async function docx() {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/_rels/document.xml.rels",
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.invalid/tracker.png" TargetMode="External"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>现代农业概论复习内容</w:t></w:r></w:p><w:tbl><w:tblPr><w:tblW w:w="5000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>知识点</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>农业技术</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>',
  );
  return zip.generateAsync({ type: "nodebuffer" });
}
async function upload(
  page: Page,
  files: { name: string; mimeType: string; buffer: Buffer }[],
) {
  await page.goto("/uploads");
  await page.getByLabel("选择上传文件").setInputFiles(files);
  await page.getByRole("button", { name: "上传并整理", exact: true }).click();
  await expect(page).toHaveURL(/\/uploads\/[a-f0-9-]+$/, { timeout: 15000 });
  await expect(page.getByLabel("资料标题")).toBeVisible();
  return page.url().split("/").pop()!;
}

test("members upload, confirm, publish and preview DOCX without external requests", async ({
  page,
}) => {
  await login(page);
  const id = await upload(page, [
    {
      name: `study-${Date.now()}.docx`,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: await docx(),
    },
  ]);
  await page.getByLabel("上架区域").selectOption("GENERAL");
  await page.getByRole("button", { name: "确认发布", exact: true }).click();
  await expect(
    page.getByText("资料已发布，同学们现在可以查看。"),
  ).toBeVisible();
  await page.getByRole("link", { name: "查看已发布资料" }).click();
  await page.getByRole("link", { name: "开始阅读" }).click();
  const remote: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("example.invalid")) remote.push(r.url());
  });
  await expect(
    page.frameLocator('iframe[title="DOCX 文档预览"]').locator("body"),
  ).toContainText("现代农业概论复习内容", { timeout: 15000 });
  await expect(
    page.frameLocator('iframe[title="DOCX 文档预览"]').locator("table"),
  ).toContainText("农业技术");
  expect(remote).toHaveLength(0);
  await page.request.patch(`/api/admin/resources/${id}`, {
    headers: { Origin: base },
    data: { status: "HIDDEN" },
  });
});

test("an image album keeps its order and downloads as a complete ZIP", async ({
  page,
}) => {
  await login(page);
  const buffer = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK0cAAAAASUVORK5CYII=",
    "base64",
  );
  const id = await upload(page, [
    { name: "note-1.png", mimeType: "image/png", buffer },
    { name: "note-2.png", mimeType: "image/png", buffer },
  ]);
  await page.getByRole("button", { name: "下移第 1 个附件" }).click();
  await page.getByLabel("资料标题").fill("两页实验笔记");
  await page.getByRole("button", { name: "确认发布", exact: true }).click();
  await expect(
    page.getByText("资料已发布，同学们现在可以查看。"),
  ).toBeVisible();
  const details = await (await page.request.get(`/api/resources/${id}`)).json();
  expect(details.assets[0].fileName).toBe("note-2.png");
  await page.goto(`/resources/${id}/read`);
  await expect(page.getByText("第 1 / 2 张")).toBeVisible();
  await page.getByRole("button", { name: "下一张" }).click();
  await expect(page.getByText("第 2 / 2 张")).toBeVisible();
  const response = await page.request.get(`/api/resources/${id}/download`);
  expect(response.ok()).toBeTruthy();
  const zip = await JSZip.loadAsync(await response.body());
  expect(Object.values(zip.files).filter((f) => !f.dir)).toHaveLength(2);
  await page.request.patch(`/api/admin/resources/${id}`, {
    headers: { Origin: base },
    data: { status: "HIDDEN" },
  });
});

test("resource Q&A is explicit, bounded in history, and clears across resources", async ({
  page,
}) => {
  await login(page);
  const resources = (
    await (await page.request.get("/api/resources?limit=10")).json()
  ).items;
  expect(resources.length).toBeGreaterThan(1);
  const requests: {
    url: string;
    body: { question: string; history: unknown[]; requestKey: string };
  }[] = [];
  await page.route("**/api/ai/status", (route) =>
    route.fulfill({
      json: {
        configured: true,
        model: "test",
        limits: {
          contextBytes: 8192,
          historyPairs: 2,
          maxOutputTokens: 800,
          dailyQuestions: 50,
        },
      },
    }),
  );
  await page.route("**/api/resources/*/ask", (route) => {
    requests.push({
      url: route.request().url(),
      body: route.request().postDataJSON(),
    });
    return route.fulfill({
      json: {
        answer: "根据当前资料，这是一段有依据的回答。[p1]",
        sources: [
          { id: "p1", locator: "第 1 页", excerpt: "知识点来自当前资料" },
        ],
        usage: { contextBytes: 1024 },
        remaining: 49 - requests.length,
      },
    });
  });
  await page.goto(`/resources/${resources[0].id}`);
  await page.getByRole("button", { name: "问这份资料" }).click();
  expect(requests).toHaveLength(0);
  for (let i = 0; i < 4; i++) {
    await page.getByLabel("向这份资料提问").fill(`解释第 ${i + 1} 个概念`);
    await page.getByRole("button", { name: "提问", exact: true }).click();
    await expect(page.getByLabel("向这份资料提问")).toHaveValue("");
  }
  expect(requests.every((r) => r.body.history.length <= 4)).toBeTruthy();
  expect(new Set(requests.map((r) => r.body.requestKey)).size).toBe(4);
  await expect(page.getByText("本次上下文 1024/8192 字节")).toBeVisible();
  await page.getByRole("button", { name: "开始新对话" }).click();
  await expect(page.getByText("试着问一个具体问题")).toBeVisible();
  await page.goto(`/resources/${resources[1].id}`);
  await page.getByRole("button", { name: "问这份资料" }).click();
  await expect(page.getByText("试着问一个具体问题")).toBeVisible();
});

test("shelves stay separate and course requests link to useful material", async ({
  page,
}) => {
  await login(page);
  for (const [route, kind] of [
    ["/books", "LITERATURE"],
    ["/materials", "COURSE"],
    ["/general", "GENERAL"],
  ]) {
    await page.goto(route);
    await expect(page.locator("main h1")).toBeVisible();
    const responses = await page.request.get(`/api/resources?kind=${kind}`);
    expect(responses.ok()).toBeTruthy();
    expect(
      (await responses.json()).items.every(
        (r: { kind: string }) => r.kind === kind,
      ),
    ).toBeTruthy();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
  const courses = (await (await page.request.get("/api/courses")).json()).items;
  await page.goto(`/courses/${courses[0].id}`);
  await expect(
    page.getByRole("heading", { name: "同学整理的复习资料包" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "求一份资料" }).click();
  await expect(page.getByLabel("话题类型")).toHaveValue("MATERIAL_REQUEST");
  await page.getByLabel("话题标题").fill("求本学期期末复习题 " + Date.now());
  await page.getByLabel("想和大家聊什么").fill("希望找到附答案的复习练习。");
  await page.getByRole("button", { name: "发布话题" }).click();
  await expect(page.getByRole("link", { name: "上传资料回应" })).toBeVisible();
});

test("admin switches bounded tabs and navigates resource pages", async ({
  page,
}) => {
  await login(page);
  const paths: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/admin/list")) paths.push(r.url());
  });
  await page.goto("/admin");
  await expect(page.locator("main table tbody tr").first()).toBeVisible();
  expect(await page.locator("main table tbody tr").count()).toBeLessThanOrEqual(
    20,
  );
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await expect
    .poll(() =>
      paths.some((p) => p.includes("tab=resources") && p.includes("page=2")),
    )
    .toBe(true);
  await page.getByRole("button", { name: "智能功能", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "智能功能与今日用量" }),
  ).toBeVisible();
  expect(paths.some((p) => p.includes("tab=ai"))).toBe(true);
});

test("an interrupted upload can resume from its retained draft", async ({
  page,
}) => {
  await login(page);
  const content = Buffer.from("可恢复上传的课程资料 " + Date.now());
  const created = await page.request.post("/api/uploads", {
    headers: { Origin: base },
    data: {
      files: [
        {
          fileName: "resume-note.txt",
          size: content.length,
          sha256: createHash("sha256").update(content).digest("hex"),
        },
      ],
      groupImages: true,
      uploadKey: crypto.randomUUID(),
    },
  });
  expect(created.ok()).toBeTruthy();
  const id = (await created.json()).items[0].id;
  try {
    await page.goto(`/uploads/${id}`);
    await expect(page.getByText("上传未完成", { exact: false })).toBeVisible();
    await page
      .getByLabel("补传 resume-note.txt")
      .setInputFiles(
        { name: "resume-note.txt", mimeType: "text/plain", buffer: content },
        { timeout: 5000 },
      );
    await expect(
      page.getByText("文件补传完成，请核对资料后发布。"),
    ).toBeVisible();
    const detail = await (await page.request.get(`/api/uploads/${id}`)).json();
    expect(detail.assets[0].complete).toBe(true);
  } finally {
    await page.request.delete(`/api/uploads/${id}`, {
      headers: { Origin: base },
    });
  }
});
