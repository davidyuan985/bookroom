"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Minus,
  Plus,
  Moon,
  Sun,
  Sparkles,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useApi, mutate } from "@/lib/api";
import { Resource, Progress } from "@/lib/models";
import { ErrorBox, Loading } from "./ui";
import { DOCXReader, ImageReader } from "./document-readers";

export function DocumentPreview({
  resource: r,
  initial,
  onProgress,
  font = 18,
  dark = false,
  jumpTrigger,
}: {
  resource: Resource;
  initial: Progress | null;
  onProgress: (p: Progress) => void;
  font?: number;
  dark?: boolean;
  jumpTrigger?: { page: number; seq: number } | null;
}) {
  if (r.format === "pdf" || r.format === "ppt" || r.format === "pptx") {
    return (
      <PDFReader
        id={r.id}
        pdfUrl={r.format === "pdf" ? undefined : `/api/files/${r.id}?preview=pdf`}
        progressFormat={r.format}
        initial={initial}
        onProgress={onProgress}
        jumpTrigger={jumpTrigger}
      />
    );
  }
  if (r.format === "epub") {
    return (
      <EPUBReader
        id={r.id}
        initial={initial}
        onProgress={onProgress}
        font={font}
        dark={dark}
      />
    );
  }
  if (r.format === "txt") {
    return (
      <TXTReader
        id={r.id}
        initial={initial}
        onProgress={onProgress}
        font={font}
      />
    );
  }
  if (r.format === "docx") {
    return (
      <DOCXReader
        resource={r}
        initial={initial}
        onProgress={onProgress}
        font={font}
      />
    );
  }
  if (["jpg", "png", "webp"].includes(r.format)) {
    return (
      <ImageReader resource={r} initial={initial} onProgress={onProgress} />
    );
  }
  return (
    <div className="download-only-card">
      <p className="muted">
        {r.format === "mp3"
          ? "为节省服务器带宽与流量，听力音频仅提供原文件下载，不提供在线播放。"
          : "此格式暂不支持在线预览，请下载原文件后使用本地应用打开。"}
      </p>
      <a className="button" href={`/api/files/${r.id}?download=1`}>
        <Download size={16} />
        下载原文件（{r.format.toUpperCase()}）
      </a>
    </div>
  );
}

export function ReaderPage({ id }: { id: string }) {
  const resource = useApi<Resource>(`/resources/${id}`),
    progress = useApi<{ progress: Progress | null }>(
      `/resources/${id}/progress`,
    ),
    [font, setFont] = useState(18),
    [dark, setDark] = useState(false),
    [saveStatus, setSaveStatus] = useState(""),
    [saveError, setSaveError] = useState("");
  const [, setActiveLocator] = useState("");
  const pending = useRef<Progress | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(async () => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    try {
      await mutate(`/resources/${id}/progress`, p, "PUT");
      setSaveStatus("阅读位置已保存");
      setSaveError("");
    } catch (e) {
      if (!pending.current) pending.current = p;
      setSaveError(`进度保存失败：${(e as Error).message}`);
    }
  }, [id]);
  const save = useCallback(
    (p: Progress) => {
      setActiveLocator(
        ["pdf", "ppt", "pptx"].includes(p.format)
          ? `第 ${p.position} 页`
          : ["jpg", "png", "webp"].includes(p.format)
            ? `图片 ${Number(p.position) + 1}`
            : p.format === "epub"
              ? p.position
              : `文本位置 ${p.position}`,
      );
      pending.current = p;
      setSaveStatus("正在保存位置…");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 600);
    },
    [flush],
  );
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && pending.current) {
        const p = pending.current;
        fetch(`/api/resources/${id}/progress`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(p),
          keepalive: true,
        }).catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      if (timer.current) clearTimeout(timer.current);
      void flush();
    };
  }, [flush, id]);
  if (resource.loading || progress.loading) return <Loading />;
  if (!resource.data) return <ErrorBox message={resource.error} />;
  if (progress.error) return <ErrorBox message={progress.error} />;
  const r = resource.data;
  return (
    <div className={`reader ${dark ? "dark-reader" : ""}`}>
      <div className="reader-toolbar">
        <Link href={`/resources/${id}`} className="text-button">
          <ChevronLeft size={17} />
          返回详情
        </Link>
        <span className="reader-title">{r.title}</span>
        <div>
          <Link
            href={`/notebook?${new URLSearchParams({
              ...(r.courseId ? { courseId: r.courseId } : {}),
              resourceId: r.id,
            }).toString()}`}
            className="button secondary small"
          >
            <Sparkles size={15} />
            Notebook 伴读
          </Link>
          <button
            className="icon-button"
            aria-label="减小字号"
            onClick={() => setFont(Math.max(14, font - 2))}
          >
            <Minus size={17} />
          </button>
          <span className="font-size">{font}</span>
          <button
            className="icon-button"
            aria-label="增大字号"
            onClick={() => setFont(Math.min(30, font + 2))}
          >
            <Plus size={17} />
          </button>
          <button
            className="icon-button"
            aria-label={dark ? "切换日间阅读" : "切换夜间阅读"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <a
            className="icon-button"
            aria-label="下载文件"
            href={`/api/files/${id}?download=1`}
          >
            <Download size={17} />
          </a>
        </div>
      </div>
      <div className="reader-save-state">
        <BookOpen size={12} />
        {saveStatus || "安静读一会儿。"}
        {saveError && (
          <button className="text-button" onClick={() => flush()}>
            重试保存
          </button>
        )}
      </div>
      <ErrorBox message={saveError} />
      <DocumentPreview
        resource={r}
        initial={progress.data?.progress || null}
        onProgress={save}
        font={font}
        dark={dark}
      />
    </div>
  );
}
type ReaderProps = {
  id: string;
  initial: Progress | null;
  onProgress: (p: Progress) => void;
  jumpTrigger?: { page: number; seq: number } | null;
  pdfUrl?: string;
  progressFormat?: Progress["format"];
};

function PDFReader({
  id,
  initial,
  onProgress,
  jumpTrigger,
  pdfUrl,
  progressFormat = "pdf",
}: ReaderProps) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null),
    [page, setPage] = useState(Number(initial?.position) || 1),
    [pageDraft, setPageDraft] = useState(String(Number(initial?.position) || 1)),
    [error, setError] = useState(""),
    [width, setWidth] = useState(760),
    [rendering, setRendering] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setPageDraft(String(page));
  }, [page]);
  function commitPageDraft(raw = pageDraft) {
    if (!doc) {
      setPageDraft(String(page));
      return;
    }
    const parsed = Number.parseInt(raw.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setPageDraft(String(page));
      return;
    }
    const clamped = Math.min(Math.max(parsed, 1), doc.numPages);
    setPage(clamped);
    setPageDraft(String(clamped));
  }
  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        setPage((p) => Math.max(1, p - 1));
      } else if (e.key === "ArrowRight") {
        setPage((p) => Math.min(doc.numPages, p + 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [doc]);
  useEffect(() => {
    if (
      doc &&
      jumpTrigger &&
      jumpTrigger.page >= 1 &&
      jumpTrigger.page <= doc.numPages
    ) {
      setPage(jumpTrigger.page);
    }
  }, [doc, jumpTrigger]);
  useEffect(() => {
    const jump = (e: Event) => {
      const n = Number(/\d+/.exec((e as CustomEvent).detail.locator)?.[0]);
      if (doc && n >= 1 && n <= doc.numPages) setPage(n);
    };
    window.addEventListener("bookroom:locate", jump);
    return () => window.removeEventListener("bookroom:locate", jump);
  }, [doc]);
  useEffect(() => {
    let alive = true;
    let loading: { destroy: () => Promise<void> } | undefined;
    import("pdfjs-dist")
      .then((pdf) => {
        pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const task = pdf.getDocument({
          url: pdfUrl || `/api/files/${id}`,
          withCredentials: true,
          disableAutoFetch: true,
          disableStream: true,
          rangeChunkSize: 65536,
          enableXfa: false,
          cMapUrl: "/pdf-assets/cmaps/",
          standardFontDataUrl: "/pdf-assets/standard_fonts/",
          wasmUrl: "/pdf-assets/wasm/",
        });
        loading = task;
        return task.promise;
      })
      .then((d) => {
        if (alive) {
          setDoc(d);
          setPage((p) => Math.min(Math.max(p, 1), d.numPages));
        } else void loading?.destroy();
      })
      .catch((e) => {
        if (alive) setError(`PDF 无法打开：${e.message}`);
      });
    return () => {
      alive = false;
      void loading?.destroy();
    };
  }, [id, pdfUrl]);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let resizeTimer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver((entries) => {
      const next = Math.round(
        Math.min(850, Math.max(240, entries[0].contentRect.width - 24)),
      );
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(
        () => setWidth((old) => (Math.abs(old - next) > 1 ? next : old)),
        120,
      );
    });
    observer.observe(el);
    return () => {
      clearTimeout(resizeTimer);
      observer.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!doc || !canvas.current) return;
    let cancelled = false;
    let task: { cancel: () => void } | undefined;
    setRendering(true);
    doc
      .getPage(page)
      .then((p) => {
        if (cancelled || !canvas.current) return;
        const view = p.getViewport({ scale: 1 }),
          ratio = Math.min(window.devicePixelRatio || 1, 2),
          viewport = p.getViewport({ scale: (width / view.width) * ratio }),
          el = canvas.current;
        el.width = viewport.width;
        el.height = viewport.height;
        el.style.width = `${width}px`;
        el.style.height = `${viewport.height / ratio}px`;
        task = p.render({
          canvas: el,
          canvasContext: el.getContext("2d")!,
          viewport,
        });
        return (task as unknown as { promise: Promise<void> }).promise;
      })
      .then(() => {
        if (!cancelled) {
          setRendering(false);
          onProgress({
            format: progressFormat,
            position: String(page),
            percentage: Math.round((page / doc.numPages) * 100),
          });
        }
      })
      .catch((e) => {
        if (!cancelled && e.name !== "RenderingCancelledException") {
          setRendering(false);
          setError(e.message);
        }
      });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, width, onProgress, progressFormat]);
  return (
    <div className="pdf-reader" ref={container}>
      <ErrorBox message={error} />
      {!doc && !error && <Loading />}
      {doc && (
        <div className="reader-pagination reader-pagination-top">
          <button
            className="button secondary small"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={16} />
            上一页
          </button>
          <label className="reader-page-jump">
            第{" "}
            <input
              type="text"
              inputMode="numeric"
              aria-label="顶部 PDF 页码"
              value={pageDraft}
              onChange={(e) => setPageDraft(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={() => commitPageDraft()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitPageDraft();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setPageDraft(String(page));
                }
              }}
            />{" "}
            / {doc.numPages} 页
            <button
              type="button"
              className="button secondary small"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commitPageDraft()}
            >
              跳转
            </button>
          </label>
          <button
            className="button secondary small"
            disabled={page >= doc.numPages}
            onClick={() => setPage(page + 1)}
          >
            下一页
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      <div className="pdf-canvas-wrap" aria-busy={rendering}>
        <canvas ref={canvas} aria-label={`PDF 第 ${page} 页`} />
      </div>
      {doc && (
        <div className="reader-pagination">
          <button
            className="button secondary small"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={16} />
            上一页
          </button>
          <label className="reader-page-jump">
            第{" "}
            <input
              type="text"
              inputMode="numeric"
              aria-label="PDF 页码"
              value={pageDraft}
              onChange={(e) => setPageDraft(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={() => commitPageDraft()}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitPageDraft();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setPageDraft(String(page));
                }
              }}
            />{" "}
            / {doc.numPages} 页
            <button
              type="button"
              className="button secondary small"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commitPageDraft()}
            >
              跳转
            </button>
          </label>
          <button
            className="button secondary small"
            disabled={page >= doc.numPages}
            onClick={() => setPage(page + 1)}
          >
            下一页
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function TXTReader({
  id,
  initial,
  onProgress,
  font,
}: ReaderProps & { font: number }) {
  const [text, setText] = useState(""),
    [error, setError] = useState(""),
    [page, setPage] = useState(
      Math.floor((Number(initial?.position) || 0) / 4000),
    );
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/files/${id}`, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error("文件暂时无法访问");
        return r.text();
      })
      .then((t) => {
        setText(t);
        setPage((p) =>
          Math.min(p, Math.max(0, Math.ceil(t.length / 4000) - 1)),
        );
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => controller.abort();
  }, [id]);
  const total = Math.max(1, Math.ceil(text.length / 4000));
  useEffect(() => {
    if (text)
      onProgress({
        format: "txt",
        position: String(page * 4000),
        percentage: Math.round(((page + 1) / total) * 100),
      });
  }, [text, page, total, onProgress]);
  return (
    <>
      <ErrorBox message={error} />
      {!text && !error ? (
        <Loading />
      ) : (
        <>
          <article className="txt-reader" style={{ fontSize: font }}>
            {text.slice(page * 4000, (page + 1) * 4000)}
          </article>
          <div className="reader-pagination">
            <button
              className="button secondary small"
              disabled={page <= 0}
              onClick={() => {
                setPage(page - 1);
                window.scrollTo(0, 0);
              }}
            >
              <ChevronLeft size={16} />
              上一段
            </button>
            <span>
              第 {page + 1} / {total} 段
            </span>
            <button
              className="button secondary small"
              disabled={page >= total - 1}
              onClick={() => {
                setPage(page + 1);
                window.scrollTo(0, 0);
              }}
            >
              下一段
              <ChevronRight size={16} />
            </button>
          </div>
        </>
      )}
    </>
  );
}

function EPUBReader({
  id,
  initial,
  onProgress,
  font,
  dark,
}: ReaderProps & { font: number; dark: boolean }) {
  const view = useRef<HTMLDivElement>(null),
    rendition = useRef<import("epubjs").Rendition | null>(null),
    [chapters, setChapters] = useState<{ label: string; href: string }[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [chapter, setChapter] = useState("");
  useEffect(() => {
    let alive = true;
    let book: import("epubjs").Book | undefined;
    const controller = new AbortController();
    (async () => {
      const [epub, { prepareEpub }] = await Promise.all([
        import("epubjs"),
        import("@/lib/epub"),
      ]);
      const response = await fetch(`/api/files/${id}`, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("文件暂时无法访问");
      const safe = await prepareEpub(await response.arrayBuffer());
      if (!alive || !view.current) return;
      book = epub.default(safe);
      const r = book.renderTo(view.current, {
        width: "100%",
        height: 600,
        flow: "paginated",
        spread: "none",
        allowScriptedContent: false,
      });
      rendition.current = r;
      r.themes.default({
        body: {
          "font-family": 'Georgia, "Noto Serif SC", "Songti SC", serif',
          "line-height": "1.9",
          padding: "8px 16px !important",
        },
        p: { "margin-bottom": "1em" },
      });
      r.on(
        "relocated",
        (location: {
          start: {
            cfi: string;
            href: string;
            displayed: { page: number; total: number };
          };
          atEnd: boolean;
        }) => {
          if (!alive) return;
          setChapter(location.start.href);
          const sections = book?.spine as unknown as {
            spineItems: { href: string }[];
          };
          const index = sections.spineItems.findIndex(
            (s) => s.href === location.start.href,
          );
          const fraction =
            (index +
              (location.start.displayed.page - 1) /
                Math.max(1, location.start.displayed.total)) /
            Math.max(1, sections.spineItems.length);
          onProgress({
            format: "epub",
            position: location.start.cfi,
            percentage: location.atEnd ? 100 : Math.round(fraction * 100),
          });
        },
      );
      await Promise.race([
        book.ready,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("书籍加载超时，请尝试下载阅读")),
            15000,
          ),
        ),
      ]);
      const nav = await book.loaded.navigation;
      if (alive)
        setChapters(
          nav.toc
            .flatMap((c) => [c, ...(c.subitems || [])])
            .map((c) => ({ label: c.label, href: c.href })),
        );
      try {
        await r.display(initial?.position || undefined);
      } catch {
        await r.display();
      }
      if (alive) setLoading(false);
    })().catch((e) => {
      if (alive && e.name !== "AbortError") {
        setError(`EPUB 无法打开：${e.message}`);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
      controller.abort();
      rendition.current?.destroy();
      rendition.current = null;
      book?.destroy();
    };
  }, [id, initial?.position, onProgress]);
  useEffect(() => {
    rendition.current?.themes.fontSize(`${font}px`);
    rendition.current?.themes.override(
      "color",
      dark ? "#e5e5dc" : "#303b31",
      true,
    );
    rendition.current?.themes.override(
      "background",
      dark ? "#232b25" : "#fcfbf7",
      true,
    );
  }, [font, dark, loading]);
  return (
    <div className="epub-reader">
      <div className="epub-controls">
        <select
          aria-label="书籍目录"
          value={chapter}
          onChange={(e) => {
            setChapter(e.target.value);
            rendition.current
              ?.display(e.target.value)
              .catch((err) => setError(String(err)));
          }}
        >
          <option value="">选择章节</option>
          {chapters.map((c, i) => (
            <option key={`${c.href}-${i}`} value={c.href}>
              {c.label.trim()}
            </option>
          ))}
        </select>
      </div>
      <ErrorBox message={error} />
      {loading && <Loading />}
      <div ref={view} className="epub-viewport" />
      <div className="reader-pagination">
        <button
          className="button secondary small"
          disabled={loading || !!error}
          onClick={() =>
            rendition.current?.prev().catch((e) => setError(String(e)))
          }
        >
          <ChevronLeft size={16} />
          上一页
        </button>
        <span>EPUB 阅读</span>
        <button
          className="button secondary small"
          disabled={loading || !!error}
          onClick={() =>
            rendition.current?.next().catch((e) => setError(String(e)))
          }
        >
          下一页
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
