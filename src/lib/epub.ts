import JSZip from "jszip";
import DOMPurify from "dompurify";
import { validateZipExpansion } from "./zip-safety";

/** Strip executable content, remote requests and CSS before giving EPUB to the iframe reader. */
export async function prepareEpub(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  validateZipExpansion(buffer, 128 * 1024 * 1024, 2000);
  const zip = await JSZip.loadAsync(buffer),
    files = Object.values(zip.files);
  let total = 0;
  const container = zip.file("META-INF/container.xml");
  if (!container) throw new Error("EPUB 缺少 container.xml");
  const containerDoc = new DOMParser().parseFromString(
    await container.async("string"),
    "application/xml",
  );
  const packagePath = containerDoc
    .querySelector("rootfile")
    ?.getAttribute("full-path");
  const packageFile = packagePath ? zip.file(packagePath) : null;
  if (!packageFile) throw new Error("EPUB 缺少有效的书籍目录");
  const packageDoc = new DOMParser().parseFromString(
    await packageFile.async("string"),
    "application/xml",
  );
  if (
    packageDoc.querySelector("parsererror") ||
    !packageDoc.querySelector("spine")
  )
    throw new Error("EPUB 书籍目录格式无效");
  const base = new URL(packagePath!, "https://epub.invalid/");
  for (const item of Array.from(
    packageDoc.querySelectorAll("manifest > item"),
  )) {
    const href = item.getAttribute("href") || "",
      resolved = new URL(href, base);
    if (
      resolved.origin !== base.origin ||
      /[?#]/.test(href) ||
      !zip.file(decodeURIComponent(resolved.pathname.slice(1)))
    )
      throw new Error("EPUB 包含外部或缺失的资源");
  }
  for (const ref of Array.from(
    packageDoc.querySelectorAll("spine > itemref"),
  )) {
    const item = Array.from(
      packageDoc.querySelectorAll("manifest > item"),
    ).find((i) => i.getAttribute("id") === ref.getAttribute("idref"));
    if (
      !item ||
      item.getAttribute("media-type") !== "application/xhtml+xml" ||
      !/\.(xhtml|html|htm)$/i.test(item.getAttribute("href") || "")
    )
      throw new Error("EPUB 章节格式不受支持");
  }
  if (files.length > 2000)
    throw new Error("这本 EPUB 的文件数量过多，请下载后阅读。");
  for (const f of files) {
    const size =
      (f as unknown as { _data?: { uncompressedSize?: number } })._data
        ?.uncompressedSize || 0;
    total += size;
    if (total > 128 * 1024 * 1024)
      throw new Error("这本 EPUB 解压后过大，请下载后阅读。");
  }
  for (const f of files) {
    if (f.dir) continue;
    if (/\.css$/i.test(f.name)) {
      zip.file(f.name, "");
      continue;
    }
    if (!/\.(xhtml|html|htm|svg)$/i.test(f.name)) continue;
    const text = await f.async("string");
    if (/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(text))
      throw new Error("此 EPUB 包含不支持的文档声明，请下载后阅读。");
    const svg = /\.svg$/i.test(f.name);
    const clean = DOMPurify.sanitize(text, {
      WHOLE_DOCUMENT: !svg,
      PARSER_MEDIA_TYPE: svg ? "application/xhtml+xml" : "text/html",
      ADD_ATTR: ["epub:type", "xmlns:epub"],
      FORBID_TAGS: [
        "script",
        "iframe",
        "object",
        "embed",
        "form",
        "input",
        "button",
        "style",
        "link",
        "base",
        "meta",
        "video",
        "audio",
        "foreignObject",
      ],
      FORBID_ATTR: ["style", "srcset", "formaction", "action"],
      ...(svg ? { USE_PROFILES: { svg: true, svgFilters: true } } : {}),
    });
    const doc = new DOMParser().parseFromString(
      clean,
      svg ? "image/svg+xml" : "text/html",
    );
    if (doc.querySelector("parsererror"))
      throw new Error("此 EPUB 的章节格式不兼容，请下载后阅读。");
    doc.querySelectorAll("*").forEach((el) => {
      for (const a of Array.from(el.attributes)) {
        if (
          /^(src|href|xlink:href|poster)$/i.test(a.name) &&
          /^(\s*(?:[a-z][\w+.-]*:|\/\/))/i.test(a.value) &&
          !/^data:image\/(png|jpeg|gif|webp);/i.test(a.value)
        )
          el.removeAttribute(a.name);
      }
    });
    if (!svg) {
      const meta = doc.createElementNS("http://www.w3.org/1999/xhtml", "meta");
      meta.setAttribute("http-equiv", "Content-Security-Policy");
      meta.setAttribute(
        "content",
        "default-src 'none'; img-src blob: data:; style-src 'unsafe-inline' blob:; font-src blob: data:; script-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'",
      );
      doc.querySelector("head")?.prepend(meta);
    }
    zip.file(f.name, new XMLSerializer().serializeToString(doc));
  }
  return zip.generateAsync({ type: "arraybuffer" });
}
