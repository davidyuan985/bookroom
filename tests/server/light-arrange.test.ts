import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { hashPassword } from "../../src/server/security";

const ORIGIN = "http://localhost";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

describe("Member uploads and OOM-safe light arrange", () => {
  const prevMode = process.env.CONTENT_PROCESSING_MODE;
  const prevMember = process.env.ENABLE_MEMBER_UPLOADS;
  const prevLight = process.env.ENABLE_LIGHT_ARRANGE;
  const prevBase = process.env.DEEPSEEK_BASE_URL;
  const prevKey = process.env.DEEPSEEK_API_KEY;
  let server: ReturnType<typeof createServer>;
  let memberId = "";
  let cookie = "";

  async function call(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (init.method && !["GET", "HEAD"].includes(init.method)) {
      headers.set("Origin", ORIGIN);
    }
    if (cookie) headers.set("Cookie", cookie);
    return dispatch(new Request(`${ORIGIN}/api/${path}`, { ...init, headers }), path.split("/"));
  }

  beforeAll(async () => {
    process.env.APP_URL = ORIGIN;
    process.env.CONTENT_PROCESSING_MODE = "local";
    process.env.ENABLE_MEMBER_UPLOADS = "1";
    process.env.ENABLE_LIGHT_ARRANGE = "1";
    process.env.DEEPSEEK_API_KEY = "test-light-key";

    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    kind: "GENERAL",
                    title: "线性代数复习笔记",
                    author: "",
                    description: "涵盖矩阵秩与特征值核心要点。",
                    tags: ["线性代数", "复习笔记"],
                    courseId: null,
                    materialType: "NOTES",
                    term: "",
                    teacher: "",
                    examYear: null,
                    examType: "",
                    answerStatus: "UNKNOWN",
                    scope: "第一章至第三章",
                    usageAdvice: "适合考前快速回顾",
                    evidence: ["矩阵的秩等于行秩与列秩。"],
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 120, completion_tokens: 60 },
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as { port: number }).port;
    process.env.DEEPSEEK_BASE_URL = `http://127.0.0.1:${port}`;

    const username = `light_${Date.now().toString(36)}`;
    const password = "member-password-123";
    const user = await db.user.create({
      data: {
        username,
        nickname: "普通同学",
        role: "MEMBER",
        passwordHash: await hashPassword(password),
      },
    });
    memberId = user.id;
    const login = await call("auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
  });

  afterAll(async () => {
    server.close();
    if (memberId) {
      await db.resource.deleteMany({ where: { uploadedById: memberId } });
      await db.user.deleteMany({ where: { id: memberId } });
    }
    if (prevMode === undefined) delete process.env.CONTENT_PROCESSING_MODE;
    else process.env.CONTENT_PROCESSING_MODE = prevMode;
    if (prevMember === undefined) delete process.env.ENABLE_MEMBER_UPLOADS;
    else process.env.ENABLE_MEMBER_UPLOADS = prevMember;
    if (prevLight === undefined) delete process.env.ENABLE_LIGHT_ARRANGE;
    else process.env.ENABLE_LIGHT_ARRANGE = prevLight;
    if (prevBase === undefined) delete process.env.DEEPSEEK_BASE_URL;
    else process.env.DEEPSEEK_BASE_URL = prevBase;
    if (prevKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = prevKey;
  });

  it("allows member upload and runs in-process light arrange without cloudProcessing", async () => {
    const content = "矩阵的秩等于行秩与列秩，特征值满足特征方程 det(A - λI) = 0。";
    const createRes = await call("uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        files: [
          {
            fileName: "linalg-notes.txt",
            size: Buffer.byteLength(content),
            sha256: sha256(content),
          },
        ],
        groupImages: false,
      }),
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as {
      items: { id: string; assets: { id: string }[] }[];
    };
    const resourceId = created.items[0].id;
    const assetId = created.items[0].assets[0].id;

    const putRes = await call(`uploads/${resourceId}/assets/${assetId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: content,
    });
    expect(putRes.status).toBe(200);

    const arrRes = await call(`uploads/${resourceId}/arrange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(arrRes.status).toBe(200);

    let detail: { job?: { status: string }; suggestion?: { materialType?: string; tags?: string[] } } = {};
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const dRes = await call(`uploads/${resourceId}`);
      detail = (await dRes.json()) as typeof detail;
      if (detail.job?.status === "DONE" || detail.job?.status === "FAILED") break;
    }
    expect(detail.job?.status).toBe("DONE");
    expect(detail.suggestion?.materialType).toBe("NOTES");
    expect(detail.suggestion?.tags).toEqual(["线性代数", "复习笔记"]);

    const assetRow = await db.asset.findUniqueOrThrow({
      where: { id: assetId },
      select: { textCache: true },
    });
    expect(assetRow.textCache).toBeTruthy();
  });
});
