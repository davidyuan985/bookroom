"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const MAX_CACHE_ENTRIES = 64;
const apiCache = new Map<string, unknown>();

function setCached(path: string, value: unknown) {
  apiCache.delete(path);
  apiCache.set(path, value);
  if (apiCache.size > MAX_CACHE_ENTRIES) {
    const oldest = apiCache.keys().next().value;
    if (oldest !== undefined) apiCache.delete(oldest);
  }
}

export function clearApiCache(preserveMe = false) {
  if (!preserveMe) {
    apiCache.clear();
    return;
  }
  const me = apiCache.get("/me");
  apiCache.clear();
  if (me !== undefined) apiCache.set("/me", me);
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 401) clearApiCache();
    const data = await response
      .json()
      .catch(() => ({ error: `请求失败 (${response.status})` }));
    throw new Error(data.error || "请求失败，请稍后重试");
  }
  return response.json();
}

export async function mutate<T>(path: string, body?: unknown, method = "POST") {
  const result = await api<T>(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  clearApiCache(path !== "/auth/logout");
  return result;
}

export function refresh() {
  window.dispatchEvent(new Event("bookroom:refresh"));
}

export function useApi<T>(path: string | null) {
  const cached = path ? (apiCache.get(path) as T | undefined) : undefined;
  const [data, setData] = useState<T | null>(cached ?? null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(Boolean(path && cached === undefined)),
    requestId = useRef(0);

  const reload = useCallback(() => {
    if (!path) return;
    const current = ++requestId.current;
    const hasCached = apiCache.has(path);
    if (!hasCached) setLoading(true);
    api<T>(path)
      .then((d) => {
        setCached(path, d);
        if (current === requestId.current) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (current === requestId.current) {
          setError(e.message);
          if (!apiCache.has(path)) setData(null);
        }
      })
      .finally(() => {
        if (current === requestId.current) setLoading(false);
      });
  }, [path]);

  useEffect(() => {
    const entry = path ? (apiCache.get(path) as T | undefined) : undefined;
    setData(entry ?? null);
    setError("");
    setLoading(Boolean(path && entry === undefined));
    reload();
    return () => {
      requestId.current++;
    };
  }, [path, reload]);

  useEffect(() => {
    const handler = () => {
      reload();
    };
    window.addEventListener("bookroom:refresh", handler);
    return () => window.removeEventListener("bookroom:refresh", handler);
  }, [reload]);

  return { data, error, loading, reload };
}
