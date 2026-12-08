import { z } from "zod";
import { Prisma } from "@prisma/client";
import { account } from "./account";
import { admin } from "./admin";
import { authenticate, member } from "./auth";
import { community } from "./community";
import { HttpError, missing } from "./errors";
import { appUrl, json } from "./http";
import { imports } from "./imports";
import { library } from "./library";
import { requireOrigin } from "./security";
import { serveAvatar } from "./avatar";
import { serveCheckinImage, uploadCheckinImage } from "./checkin-images";
import { serveFile } from "./storage";
import { uploads, serveAsset, assertResourceAccess } from "./uploads";
import { aiConfig, ask, askNotebook, notebookSources } from "./ai";
import {
  createNotebookNote,
  deleteNotebookNote,
  listNotebookNotes,
} from "./notebook-notes";
import { resourceText } from "./extraction";
import { downloadPack, packs } from "./packs";
import { batchDownloadResources, downloadResource } from "./downloads";
import { preparedTextSchema } from "../lib/prepared-text";
import { savePreparedText } from "./prepared-text";
import { body } from "./http";
import { fail } from "./errors";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
function errorResponse(status: number, message: string, extra?: HeadersInit) {
  const response = json({ error: message }, extra);
  return new Response(response.body, { status, headers: response.headers });
}
export async function dispatch(
  req: Request,
  segments: string[],
): Promise<Response> {
  const parts = segments.map((segment) =>
    uuid.test(segment) ? segment.toLowerCase() : segment,
  );
  try {
    const [group, action] = parts;
    const route =
      req.method +
      " /" +
      parts.map((p) => (uuid.test(p) ? ":id" : p)).join("/");
    if (group === "imports") return await imports(req, route, action);
    if (!["GET", "HEAD"].includes(req.method))
      requireOrigin(req.headers.get("origin"), appUrl());
    if (
      group === "auth" &&
      req.method === "POST" &&
      parts.length === 2 &&
      ["login", "register", "logout"].includes(action)
    ) {
      return await authenticate(req, action);
    }
    const user = await member(req);
    if (route === "PUT /admin/assets/:id/text") {
      if (user.role !== "ADMIN") fail(403, "需要管理员权限");
      return json(
        await savePreparedText(parts[2], await body(req, preparedTextSchema)),
      );
    }
    if (group === "uploads") return await uploads(req, parts, user);
    if (
      group === "assets" &&
      parts.length === 2 &&
      ["GET", "HEAD"].includes(req.method)
    )
      return await serveAsset(req, action, user);
    if (route === "GET /ai/status") return json(aiConfig());
    if (route === "GET /notebook/sources")
      return await notebookSources(req, user);
    if (route === "POST /notebook/ask")
      return await askNotebook(req, user);
    if (route === "GET /notebook/notes")
      return await listNotebookNotes(req, user);
    if (route === "POST /notebook/notes")
      return await createNotebookNote(req, user);
    if (route === "DELETE /notebook/notes/:id")
      return await deleteNotebookNote(parts[2], user);
    if (group === "courses" && parts.length === 3 && parts[2] === "packs")
      return await packs(req, action, undefined, user);
    if (group === "packs" && parts.length === 2)
      return await packs(req, undefined, action, user);
    if (route === "GET /packs/:id/download")
      return await downloadPack(req, action, user);
    if (route === "POST /resources/:id/ask")
      return await ask(req, action, user);
    if (route === "GET /resources/:id/text") {
      await assertResourceAccess(action, user);
      return json(await resourceText(action));
    }
    if (route === "GET /resources/:id/download")
      return await downloadResource(req, action, user);
    if (route === "POST /resources/batch-download") {
      const payload = await body(
        req,
        z.object({ resourceIds: z.array(z.string().uuid()).min(1).max(40) }).strict(),
      );
      return await batchDownloadResources(req, payload.resourceIds, user);
    }
    if (route === "POST /checkins/image")
      return await uploadCheckinImage(req, user);
    if (
      group === "checkins" &&
      parts.length === 4 &&
      parts[2] === "image" &&
      ["GET", "HEAD"].includes(req.method)
    )
      return await serveCheckinImage(req, parts[1], parts[3], user);
    switch (group) {
      case "admin":
        return await admin(req, route, parts[2], user);
      case "files":
        if (route === "GET /files/:id" || route === "HEAD /files/:id")
          return await serveFile(req, action, user);
        return missing();
      case "avatars":
        if (route === "GET /avatars/:id" || route === "HEAD /avatars/:id")
          return await serveAvatar(req, action);
        return missing();
      case "resources":
      case "courses":
        return await library(req, route, action, user);
      case "reports":
      case "topics":
      case "comments":
        return await community(req, route, action, user);
      default:
        return await account(req, route, user, action);
    }
  } catch (error) {
    if (error instanceof HttpError)
      return errorResponse(error.status, error.message, error.headers);
    if (error instanceof z.ZodError) {
      const fields = error.issues
        .map((i) => i.path.join("."))
        .filter(Boolean)
        .join("、");
      const firstMsg = error.issues.find((i) =>
        /[\u4e00-\u9fff]/.test(i.message),
      )?.message;
      return errorResponse(
        400,
        "输入内容无效，请检查字段 " +
          fields +
          (firstMsg ? `（${firstMsg}）` : ""),
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002")
        return errorResponse(409, "相同标识的记录已存在");
      if (error.code === "P2025") return errorResponse(404, "记录不存在");
      if (error.code === "P2003") return errorResponse(400, "关联的记录不存在");
      if (["P2024", "P2028", "P2034"].includes(error.code))
        return errorResponse(503, "数据库暂时繁忙，请重试");
    }
    if ((error as NodeJS.ErrnoException)?.code === "ENOSPC")
      return errorResponse(507, "磁盘空间不足");
    console.error(
      "API failure",
      req.method,
      parts[0],
      error instanceof Error ? error.name : "unknown",
      error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "",
    );
    return errorResponse(500, "服务暂时不可用");
  }
}
