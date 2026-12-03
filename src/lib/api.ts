"use client";
import { useCallback, useEffect, useRef, useState } from "react";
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
    const data = await response
      .json()
      .catch(() => ({ error: `请求失败 (${response.status})` }));
    throw new Error(data.error || "请求失败，请稍后重试");
  }
  return response.json();
}
export function mutate<T>(path: string, body?: unknown, method = "POST") {
  return api<T>(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
export function refresh() {
  window.dispatchEvent(new Event("bookroom:refresh"));
}
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(!!path),
    requestId = useRef(0);
  const reload = useCallback(() => {
    if (!path) return;
    const current = ++requestId.current;
    setLoading(true);
    api<T>(path)
      .then((d) => {
        if (current === requestId.current) {
          setData(d);
          setError("");
        }
      })
      .catch((e) => {
        if (current === requestId.current) {
          setError(e.message);
          setData(null);
        }
      })
      .finally(() => {
        if (current === requestId.current) setLoading(false);
      });
  }, [path]);
  useEffect(() => {
    setData(null);
    setError("");
    reload();
    return () => {
      requestId.current++;
    };
  }, [reload]);
  useEffect(() => {
    const handler = () => {
      reload();
    };
    window.addEventListener("bookroom:refresh", handler);
    return () => window.removeEventListener("bookroom:refresh", handler);
  }, [reload]);
  return { data, error, loading, reload };
}
