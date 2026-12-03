import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import JSZip from "jszip";
import { validateEndpoint } from "./import-lib";
if (existsSync(".env")) process.loadEnvFile(".env");
export function samplePDF() {
  const stream =
    "BT /F1 24 Tf 65 740 Td (Calculus: a shared study guide) Tj 0 -45 Td /F1 12 Tf (1. Understand limits before memorizing rules.) Tj 0 -28 Td (2. Connect derivatives to rates of change.) Tj 0 -28 Td (3. Bring one question to your study group.) Tj 0 -70 Td (Bookroom original demo - replace with your own materials.) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let result = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(result));
    result += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(result);
  result += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(result);
}
export async function sampleEPUB(unsafe = false) {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  );
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">bookroom-demo</dc:identifier><dc:title>关于读书的三封信</dc:title><dc:language>zh-CN</dc:language><dc:creator>书房示例</dc:creator><meta property="dcterms:modified">2026-11-28T00:00:00Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${[1, 2, 3].map((n) => `<item id="c${n}" href="chapter${n}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${[1, 2, 3].map((n) => `<itemref idref="c${n}"/>`).join("")}</spine></package>`,
  );
  zip.file(
    "OEBPS/nav.xhtml",
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>目录</title></head><body><nav epub:type="toc"><ol>' +
      [1, 2, 3]
        .map((n) => `<li><a href="chapter${n}.xhtml">第 ${n} 封信</a></li>`)
        .join("") +
      "</ol></nav></body></html>",
  );
  for (const n of [1, 2, 3])
    zip.file(
      `OEBPS/chapter${n}.xhtml`,
      `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第 ${n} 封信</title></head><body><h1>第 ${n} 封信：从一页开始</h1>${unsafe ? '<script>window.parent.__epubExecuted=true</script><img src="https://example.invalid/tracker.png" onerror="window.parent.__epubExecuted=true" />' : ""}${Array.from({ length: 8 }, () => "<p>阅读可以慢一点。给一个问题留出时间，也给不同的理解留出空间。与同学一起读书时，一段文字会因为彼此的经历而有不同的回声。记下你的想法，让下一次交流从这里开始。</p>").join("")}</body></html>`,
    );
  return zip.generateAsync({ type: "nodebuffer" });
}
async function main() {
  const base = validateEndpoint(process.env.APP_URL || "http://127.0.0.1:3000");
  if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname))
    throw new Error("示例数据只能导入本机开发环境");
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({
      username: process.env.ADMIN_USERNAME,
      password: process.env.ADMIN_PASSWORD,
    }),
  });
  if (!login.ok) throw new Error(`登录失败 ${login.status}`);
  const cookie = login.headers.get("set-cookie")?.split(";")[0] || "";
  async function admin(route: string, data: unknown) {
    const r = await fetch(`${base}/api/admin${route}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: base,
        Cookie: cookie,
      },
      body: JSON.stringify(data),
    });
    if (!r.ok && r.status !== 409) throw new Error(await r.text());
    return r.json();
  }
  await admin("/courses", {
    slug: "calculus",
    name: "高等数学",
    description: "从极限、导数到积分，共享笔记和复习思路。",
  });
  await admin("/courses", {
    slug: "probability",
    name: "概率论与数理统计",
    description: "一起理解随机性，以及数据背后的规律。",
  });
  await admin("/courses", {
    slug: "college-english",
    name: "大学英语",
    description: "阅读、表达与日常积累。",
  });
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  await admin("/quotes", {
    text: "阅读，是在别人的文字里，慢慢认出自己的问题。",
    author: "书房示例",
    source: "原创演示赠语",
    date,
  });
  const dir = path.resolve(".local/demo");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "calculus.pdf"), samplePDF());
  await writeFile(path.join(dir, "letters.epub"), await sampleEPUB());
  await writeFile(
    path.join(dir, "notes.txt"),
    "共读手记：从一页开始\n\n" +
      Array.from(
        { length: 45 },
        (_, i) =>
          `第 ${i + 1} 则\n一本书可以从任何一天开始读。先翻开一页，读完一个段落。遇到不懂的地方，把它记下来；当你把问题分享给同学，一次阅读就有了新的方向。\n`,
      ).join("\n"),
  );
  const items = [
    {
      key: "demo-calculus",
      title: "高等数学：期末复习提纲",
      kind: "COURSE",
      file: "calculus.pdf",
      courseSlug: "calculus",
      author: "书房示例",
      description: "原创演示资料，串起极限、导数与积分的学习路线。",
      tags: ["复习", "学习方法"],
    },
    {
      key: "demo-letters",
      title: "关于读书的三封信",
      kind: "LITERATURE",
      file: "letters.epub",
      author: "书房示例",
      description:
        "三篇原创演示短文。给阅读留一点时间，也给不同的理解留一点空间。",
      tags: ["散文", "共读"],
    },
    {
      key: "demo-notes",
      title: "从一页开始：共读手记",
      kind: "LITERATURE",
      file: "notes.txt",
      author: "书房示例",
      description: "用文字记录阅读中的问题，和同学交换新的角度。",
      tags: ["阅读", "手记"],
    },
  ];
  await writeFile(
    path.join(dir, "manifest.json"),
    JSON.stringify({ version: 1, items }, null, 2),
  );
  const credential = await admin("/tokens", { label: "一次性本地示例导入" });
  try {
    await new Promise<void>((resolve, reject) => {
      const p = spawn(
        process.execPath,
        [
          "node_modules/tsx/dist/cli.mjs",
          "scripts/import.ts",
          "--manifest",
          path.join(dir, "manifest.json"),
          "--apply",
          "--publish",
        ],
        {
          stdio: "inherit",
          env: {
            ...process.env,
            BOOKROOM_IMPORT_TOKEN: credential.token,
            IMPORT_BASE_URL: base,
          },
        },
      );
      p.on("error", reject);
      p.on("exit", (c) =>
        c === 0 ? resolve() : reject(new Error("导入失败")),
      );
    });
  } finally {
    await fetch(`${base}/api/admin/tokens/${credential.id}`, {
      method: "DELETE",
      headers: { Origin: base, Cookie: cookie },
    });
  }
  console.log("三份原创示例已导入；一次性令牌已撤销。");
}
if (process.argv[1]?.replaceAll("\\", "/").endsWith("/scripts/demo.ts"))
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
