"use client";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Resource, Progress } from "@/lib/models";
import { useApi } from "@/lib/api";
import { ErrorBox, Loading } from "./ui";
import JSZip from "jszip";
import { validateZipExpansion } from "@/lib/zip-safety";

/** Keep external relationships out before the DOCX renderer sees the archive. */
async function safeDocx(buffer: ArrayBuffer) {
  validateZipExpansion(buffer);
  const zip = await JSZip.loadAsync(buffer);
  let total = 0;
  const files = Object.values(zip.files);
  if (files.length > 3000) throw new Error("文档包含过多内容");
  for (const f of files) {
    total +=
      (f as unknown as { _data?: { uncompressedSize?: number } })._data
        ?.uncompressedSize || 0;
    if (total > 128 * 1024 * 1024) throw new Error("文档展开后过大");
    if (!f.dir && /\.(xml|rels)$/i.test(f.name)) {
      const text = await f.async("string");
      if (/<!DOCTYPE|<!ENTITY/i.test(text))
        throw new Error("文档包含不支持的 XML 声明");
      if (/\.rels$/i.test(f.name)) {
        const doc = new DOMParser().parseFromString(text, "application/xml");
        if (doc.querySelector("parsererror"))
          throw new Error("文档关系格式错误");
        doc.querySelectorAll("Relationship").forEach((el) => {
          const target = el.getAttribute("Target") || "";
          if (
            el.getAttribute("TargetMode") === "External" ||
            /^(?:[a-z][\w+.-]*:|\/\/)/i.test(target)
          )
            el.remove();
        });
        zip.file(f.name, new XMLSerializer().serializeToString(doc));
      }
    }
  }
  return zip.generateAsync({ type: "arraybuffer" });
}

export function DOCXReader({
  resource,
  initial,
  onProgress,
  font,
}: {
  resource: Resource;
  initial: Progress | null;
  onProgress: (p: Progress) => void;
  font: number;
}) {
  const iframe = useRef<HTMLIFrameElement>(null),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [fallback, setFallback] = useState(false);
  const text = useApi<{
    chunks: { id: string; locator: string; text: string }[];
    truncated: boolean;
  }>(fallback ? `/resources/${resource.id}/text` : null);
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    const controller = new AbortController();
    let unlisten = () => {};
    (async () => {
      if (resource.fileSize > 30 * 1024 * 1024)
        throw new Error("文档较大，已切换简化正文");
      const response = await fetch(
        resource.status === "DRAFT" && resource.assets?.[0]
          ? `/api/assets/${resource.assets[0].id}`
          : `/api/files/${resource.id}`,
        { signal: controller.signal },
      );
      if (!response.ok) throw new Error("文档无法访问");
      const data = await safeDocx(await response.arrayBuffer());
      const { renderAsync } = await import("docx-preview");
      const doc = iframe.current?.contentDocument;
      if (!doc || !alive) return;
      await renderAsync(data, doc.body, doc.head, {
        inWrapper: true,
        breakPages: true,
        useBase64URL: true,
        renderHeaders: true,
        renderFooters: true,
        renderAltChunks: false,
      });
      if (!alive) return;
      const { default: purify } = await import("dompurify");
      doc.body.innerHTML = purify.sanitize(doc.body.innerHTML, {
        FORBID_TAGS: [
          "script",
          "iframe",
          "object",
          "embed",
          "form",
          "input",
          "button",
          "video",
          "audio",
        ],
        FORBID_ATTR: ["srcset"],
      });
      const top = Math.max(0, Math.min(1, Number(initial?.position) || 0));
      doc.scrollingElement!.scrollTop =
        top *
        Math.max(
          0,
          doc.documentElement.scrollHeight - doc.documentElement.clientHeight,
        );
      const save = () => {
        const el = doc.scrollingElement || doc.documentElement;
        const position =
          el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);
        onProgress({
          format: "docx",
          position: String(position),
          percentage: Math.round(position * 100),
        });
      };
      doc.addEventListener("scroll", save, { passive: true });
      unlisten = () => doc.removeEventListener("scroll", save);
      setBusy(false);
    })().catch((e) => {
      if (alive && e.name !== "AbortError") {
        setError(`${e.message}，可阅读简化正文或下载原文件。`);
        setFallback(true);
        setBusy(false);
      }
    });
    return () => {
      alive = false;
      controller.abort();
      unlisten();
    };
  }, [loaded, resource.id, resource.fileSize, initial?.position, onProgress]);
  return (
    <div className="docx-reader">
      <div className="docx-reading-note">
        DOCX 排版预览 · 复杂公式和分页可能与 Word 不同
        <a
          href={
            resource.status === "DRAFT" && resource.assets?.[0]
              ? `/api/assets/${resource.assets[0].id}?download=1`
              : `/api/files/${resource.id}?download=1`
          }
        >
          下载原文件
        </a>
      </div>
      <ErrorBox message={error} />
      {busy && <Loading />}
      <iframe
        ref={iframe}
        title="DOCX 文档预览"
        className="docx-preview-frame"
        hidden={fallback}
        sandbox="allow-same-origin"
        onLoad={() => setLoaded(true)}
        srcDoc={
          "<!doctype html><html><head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'; script-src 'none'; connect-src 'none';\"><style>body{margin:0;background:#f1f3ed;color:#29382d} .docx-wrapper{padding:16px!important} section.docx{max-width:100%;box-sizing:border-box} img{max-width:100%;height:auto} @media(max-width:600px){section.docx{padding:24px!important;width:100%!important;min-height:0!important}}</style></head><body></body></html>"
        }
      />
      {fallback && (
        <>
          <ErrorBox message={text.error} />
          {text.loading ? (
            <Loading />
          ) : (
            <article className="txt-reader" style={{ fontSize: font }}>
              {text.data?.chunks.map((c) => (
                <section key={c.id}>
                  <small>{c.locator}</small>
                  <p>{c.text}</p>
                </section>
              ))}
              {text.data && !text.data.chunks.length && (
                <p className="muted">
                  尚未准备简化正文，请联系管理员在本地补齐，或下载原文件阅读。
                </p>
              )}
              {text.data?.truncated && (
                <p className="muted">仅展示部分正文，完整内容请下载原文件。</p>
              )}
            </article>
          )}
        </>
      )}
    </div>
  );
}

export function ImageReader({
  resource,
  initial,
  onProgress,
}: {
  resource: Resource;
  initial: Progress | null;
  onProgress: (p: Progress) => void;
}) {
  const assets = resource.assets?.length
    ? [...resource.assets].sort((a, b) => a.order - b.order)
    : [];
  const count = assets.length || 1,
    [index, setIndex] = useState(
      Math.max(0, Math.min(count - 1, Number(initial?.position) || 0)),
    ),
    [zoom, setZoom] = useState(100),
    [error, setError] = useState("");
  const asset = assets[index],
    src = asset ? `/api/assets/${asset.id}` : `/api/files/${resource.id}`;
  useEffect(() => {
    setZoom(100);
    setError("");
    onProgress({
      format: resource.format as Progress["format"],
      position: String(index),
      percentage: Math.round(((index + 1) / count) * 100),
    });
  }, [index, count, resource.format, onProgress]);
  useEffect(() => {
    const jump = (e: Event) => {
      const n = Number(/\d+/.exec((e as CustomEvent).detail.locator)?.[0]);
      if (n >= 1 && n <= count) setIndex(n - 1);
    };
    window.addEventListener("bookroom:locate", jump);
    return () => window.removeEventListener("bookroom:locate", jump);
  }, [count]);
  return (
    <div className="image-reader">
      <div className="image-reader-tools">
        <button
          className="button secondary small"
          aria-label="缩小图片"
          disabled={zoom <= 50}
          onClick={() => setZoom(Math.max(50, zoom - 25))}
        >
          <ZoomOut size={16} />
        </button>
        <span>{zoom}%</span>
        <button
          className="button secondary small"
          aria-label="放大图片"
          disabled={zoom >= 300}
          onClick={() => setZoom(Math.min(300, zoom + 25))}
        >
          <ZoomIn size={16} />
        </button>
        <a className="text-button" href={`${src}?download=1`}>
          <Download size={14} />
          下载这张原图
        </a>
        {count > 1 && (
          <a
            className="text-button"
            href={`/api/resources/${resource.id}/download`}
          >
            下载整组
          </a>
        )}
      </div>
      <ErrorBox message={error} />
      <div className="image-stage">
        <img
          key={src}
          src={src}
          alt={`${resource.title}，第 ${index + 1} 张`}
          style={{ width: `${zoom}%`, maxWidth: "none", objectFit: "contain" }}
          onError={() => setError("这张图片暂时无法显示，可以尝试下载原图。")}
        />
      </div>
      <div className="reader-pagination">
        <button
          className="button secondary small"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          <ChevronLeft size={16} />
          上一张
        </button>
        <span>
          第 {index + 1} / {count} 张
        </span>
        <button
          className="button secondary small"
          disabled={index >= count - 1}
          onClick={() => setIndex(index + 1)}
        >
          下一张
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
