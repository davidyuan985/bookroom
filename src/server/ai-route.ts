import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "./storage";

export type AiRouteMode = "PROXY_FIRST" | "DIRECT_API";

const PROXY_COOLDOWN_MS = 60_000;
let cachedMode: AiRouteMode | null = null;
let proxyCooldownUntil = 0;

function routeFilePath() {
  return join(/*turbopackIgnore: true*/ dataDir(), "ai-route.json");
}

export function proxyConfig() {
  const baseUrl = (process.env.PROXY_AI_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.PROXY_AI_API_KEY || "").trim();
  const model = (process.env.PROXY_AI_MODEL || "trae/deepseek-v4.1-flash").trim();
  return {
    configured: Boolean(baseUrl && apiKey),
    baseUrl,
    apiKey,
    model,
  };
}

export async function getAiRouteMode(): Promise<AiRouteMode> {
  if (cachedMode) return cachedMode;
  try {
    const raw = await readFile(routeFilePath(), "utf8");
    const parsed = JSON.parse(raw) as { mode?: unknown };
    if (parsed.mode === "DIRECT_API" || parsed.mode === "PROXY_FIRST") {
      cachedMode = parsed.mode;
      return cachedMode;
    }
  } catch {
    // Default to PROXY_FIRST when file does not exist yet.
  }
  cachedMode = "PROXY_FIRST";
  return cachedMode;
}

export async function setAiRouteMode(mode: AiRouteMode) {
  cachedMode = mode;
  if (mode === "PROXY_FIRST") {
    proxyCooldownUntil = 0;
  }
  const dir = dataDir();
  await mkdir(dir, { mode: 0o700, recursive: true });
  const target = routeFilePath();
  const tmp = `${target}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify({ mode, updatedAt: new Date().toISOString() }), "utf8");
  await rename(tmp, target);
}

export function isProxyInCooldown() {
  return Date.now() < proxyCooldownUntil;
}

export function markProxyFailure() {
  proxyCooldownUntil = Date.now() + PROXY_COOLDOWN_MS;
}

export function clearProxyCooldown() {
  proxyCooldownUntil = 0;
}

export async function getAiRouteStatus() {
  const mode = await getAiRouteMode();
  const proxy = proxyConfig();
  const cooldownRemainingSec = Math.max(
    0,
    Math.ceil((proxyCooldownUntil - Date.now()) / 1000),
  );
  return {
    mode,
    proxyConfigured: proxy.configured,
    proxyModel: proxy.configured ? proxy.model : null,
    cooldownRemainingSec,
  };
}
