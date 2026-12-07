"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import katex from "katex";
import {
  MessageCircle,
  Send,
  X,
  RotateCcw,
  BookOpen,
  LoaderCircle,
} from "lucide-react";
import { mutate, useApi } from "@/lib/api";
import { ErrorBox, Field } from "./ui";
export type Source = {
  id: string;
  locator: string;
  excerpt: string;
  resourceId?: string;
  resourceTitle?: string;
};
export type Answer = {
  answer: string;
  sources: Source[];
  usage: { contextBytes: number; inputTokens?: number; outputTokens?: number };
  remaining: number;
};
export type Turn = {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
};

export function splitFollowups(markdown: string): {
  body: string;
  followups: string[];
} {
  const match =
    /(?:^|\n)#{1,6}\s*还可以继续往下问[^\n]*\n([\s\S]*)$/i.exec(markdown);
  if (!match) return { body: markdown, followups: [] };
  const body = markdown.slice(0, match.index).trimEnd();
  const followups = match[1]
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^(?:[-*•]|\d+[.)])\s+/, "")
        .replace(/^\*\*(.+)\*\*$/, "$1")
        .trim(),
    )
    .filter((line) => line.length >= 2 && line.length <= 200)
    .slice(0, 4);
  return { body: body || markdown, followups };
}

function renderMathHtml(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return tex;
  }
}

export function renderInline(
  text: string,
  sourceMap: Map<string, { index: number; source: Source }>,
  onLocate: (locator: string, resourceId?: string) => void,
  keyPrefix: string,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(`[^`\n]+`|\\\([^\n]+?\\\)|\$[^$\n]+?\$|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]{1,120}\])/g;
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(pattern)) {
    const idx = m.index ?? 0;
    if (idx > last) nodes.push(text.slice(last, idx));
    const token = m[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(<code key={`${keyPrefix}-${k++}`}>{token.slice(1, -1)}</code>);
    } else if (
      (token.startsWith("$") && token.endsWith("$") && token.length > 2) ||
      (token.startsWith("\\(") && token.endsWith("\\)") && token.length > 4)
    ) {
      const expr = token.startsWith("$")
        ? token.slice(1, -1)
        : token.slice(2, -2);
      nodes.push(
        <span
          key={`${keyPrefix}-${k++}`}
          className="math-inline"
          dangerouslySetInnerHTML={{ __html: renderMathHtml(expr, false) }}
        />,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-${k++}`}>
          {renderInline(token.slice(2, -2), sourceMap, onLocate, `${keyPrefix}b${k}`)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`${keyPrefix}-${k++}`}>
          {renderInline(token.slice(1, -1), sourceMap, onLocate, `${keyPrefix}i${k}`)}
        </em>,
      );
    } else if (token.startsWith("[") && token.endsWith("]")) {
      const refId = token.slice(1, -1);
      const hit = sourceMap.get(refId);
      if (hit) {
        nodes.push(
          <button
            type="button"
            className="assistant-citation"
            key={`${keyPrefix}-${k++}`}
            title={
              hit.source.resourceTitle
                ? `${hit.source.resourceTitle} · ${hit.source.locator}`
                : hit.source.locator || "定位到资料依据"
            }
            onClick={() => onLocate(hit.source.locator, hit.source.resourceId)}
          >
            依据 {hit.index + 1}
            {hit.source.resourceTitle
              ? ` · ${hit.source.resourceTitle.slice(0, 12)}`
              : ""}
          </button>,
        );
      } else {
        nodes.push(token);
      }
    }
    last = idx + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function AssistantMarkdown({
  content,
  sources,
  onLocate,
  disableCollapse = false,
}: {
  content: string;
  sources?: Source[];
  onLocate: (locator: string, resourceId?: string) => void;
  disableCollapse?: boolean;
}) {
  if (!disableCollapse) {
    const ansMatch = /(?:^|\n)(#{1,6}\s*参考答案[^\n]*)\n([\s\S]+)$/.exec(
      content,
    );
    if (ansMatch && ansMatch.index > 0) {
      const mainPart = content.slice(0, ansMatch.index).trimEnd();
      const ansPart = ansMatch[2].trim();
      return (
        <>
          <AssistantMarkdown
            content={mainPart}
            sources={sources}
            onLocate={onLocate}
            disableCollapse
          />
          <details className="quiz-answer-details">
            <summary>点击展开参考答案与解析</summary>
            <div className="quiz-answer-body">
              <AssistantMarkdown
                content={ansPart}
                sources={sources}
                onLocate={onLocate}
                disableCollapse
              />
            </div>
          </details>
        </>
      );
    }
  }
  const sourceMap = new Map(
    (sources ?? []).map((source, index) => [source.id, { index, source }]),
  );
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let bKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (trimmed.startsWith("$$") || trimmed.startsWith("\\[")) {
      const endDelim = trimmed.startsWith("$$") ? "$$" : "\\]";
      const startDelimLen = 2;
      if (trimmed.length > 4 && trimmed.endsWith(endDelim)) {
        const expr = trimmed.slice(startDelimLen, -2);
        blocks.push(
          <div
            key={bKey++}
            className="math-block"
            dangerouslySetInnerHTML={{ __html: renderMathHtml(expr, true) }}
          />,
        );
        i++;
        continue;
      }
      const mathLines: string[] = [trimmed.slice(startDelimLen)];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith(endDelim)) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        mathLines.push(lines[i].trim().slice(0, -2));
        i++;
      }
      blocks.push(
        <div
          key={bKey++}
          className="math-block"
          dangerouslySetInnerHTML={{
            __html: renderMathHtml(mathLines.join("\n"), true),
          }}
        />,
      );
      continue;
    }
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre key={bKey++}>
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      const children = renderInline(text, sourceMap, onLocate, `h${bKey}`);
      blocks.push(
        level <= 3 ? (
          <h4 key={bKey++}>{children}</h4>
        ) : (
          <h5 key={bKey++}>{children}</h5>
        ),
      );
      i++;
      continue;
    }
    if (/^(?:-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={bKey++} />);
      i++;
      continue;
    }
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={bKey++}>
          {renderInline(
            quoteLines.join(" "),
            sourceMap,
            onLocate,
            `q${bKey}`,
          )}
        </blockquote>,
      );
      continue;
    }
    if (/^(?:[-*•])\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^(?:[-*•])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-*•])\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={bKey++}>
          {items.map((item, idx) => (
            <li key={idx}>
              {renderInline(item, sourceMap, onLocate, `ul${bKey}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={bKey++}>
          {items.map((item, idx) => (
            <li key={idx}>
              {renderInline(item, sourceMap, onLocate, `ol${bKey}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith("$$") &&
      !lines[i].trim().startsWith("\\[") &&
      !/^#{1,6}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !/^(?:[-*•])\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^(?:-{3,}|\*{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={bKey++}>
        {paraLines.map((p, idx) => (
          <span key={idx}>
            {idx > 0 && <br />}
            {renderInline(p, sourceMap, onLocate, `p${bKey}-${idx}`)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="assistant-markdown">{blocks}</div>;
}
export function ResourceAssistant({
  id,
  children,
  locator,
}: {
  id: string;
  children: ReactNode;
  locator?: string;
}) {
  const [open, setOpen] = useState(false),
    [question, setQuestion] = useState(""),
    [turns, setTurns] = useState<Turn[]>([]),
    [busy, setBusy] = useState(false),
    [elapsedSec, setElapsedSec] = useState(0),
    [error, setError] = useState(""),
    [remaining, setRemaining] = useState<number | null>(null),
    [contextBytes, setContextBytes] = useState(0);
  const status = useApi<{
    configured: boolean;
    cloudProcessing?: boolean;
    model: string;
    limits: {
      contextBytes: number;
      historyPairs: number;
      maxOutputTokens: number | null;
      dailyQuestions: number;
    };
  }>("/ai/status");
  const attempt = useRef<{ question: string; key: string } | null>(null),
    generation = useRef(0),
    scroll = useRef<HTMLDivElement>(null),
    inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    generation.current++;
    attempt.current = null;
    setTurns([]);
    setQuestion("");
    setError("");
    setRemaining(null);
    setBusy(false);
  }, [id]);
  useEffect(() => {
    scroll.current?.scrollTo({
      top: scroll.current.scrollHeight,
      behavior: "smooth",
    });
  }, [turns, busy]);
  useEffect(() => {
    if (!busy) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  async function ask() {
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    const current = generation.current;
    if (attempt.current?.question !== text)
      attempt.current = { question: text, key: crypto.randomUUID() };
    try {
      const result = await mutate<Answer>(`/resources/${id}/ask`, {
        question: text,
        history: turns
          .slice(-4)
          .map((t) => ({ role: t.role, content: t.content.slice(0, 12000) })),
        requestKey: attempt.current!.key,
        ...(locator ? { locator: locator.slice(0, 200) } : {}),
      });
      if (current !== generation.current) return;
      setTurns((prev) => [
        ...prev.slice(-2),
        { role: "user", content: text },
        { role: "assistant", content: result.answer, sources: result.sources },
      ]);
      setRemaining(result.remaining);
      setContextBytes(result.usage.contextBytes);
      setQuestion("");
      attempt.current = null;
    } catch (e) {
      if (current === generation.current) setError((e as Error).message);
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  return (
    <div className={`resource-workspace ${open ? "assistant-open" : ""}`}>
      <div className="resource-workspace-main">{children}</div>
      <button
        className="button assistant-toggle"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="resource-assistant"
      >
        <MessageCircle size={17} />
        {open ? "收起问答" : "问这份资料"}
      </button>
      {open && (
        <aside
          id="resource-assistant"
          className="resource-assistant"
          aria-label="资料智能问答"
        >
          <header>
            <span>
              <MessageCircle size={18} />
              边读边问
            </span>
            <button
              className="icon-button"
              aria-label="关闭问答"
              onClick={() => setOpen(false)}
            >
              <X size={18} />
            </button>
          </header>
          <p className="assistant-scope">
            只围绕当前资料回答，引用片段会列在答案下方。
            {status.data?.cloudProcessing === false &&
              " 使用管理员预先准备的正文，不在服务器解析原文件。"}
          </p>
          <div className="assistant-limit">
            最近 2 轮 ·{" "}
            {status.data?.limits.maxOutputTokens
              ? "回答限长"
              : "教学引导"}{" "}
            · 每日 {status.data?.limits.dailyQuestions || 50} 次
            {remaining !== null && <strong>今日剩余 {remaining} 次</strong>}
          </div>
          <div className="assistant-turns" ref={scroll}>
            {!turns.length && (
              <div className="assistant-empty">
                <BookOpen size={27} />
                <p>试着问一个具体问题</p>
                {[
                  "这份资料的重点是什么？",
                  "帮我解释其中的关键概念",
                  "哪些部分适合考前复习？",
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => {
                      setQuestion(q);
                      attempt.current = null;
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => {
              const locate = (loc: string) => {
                window.dispatchEvent(
                  new CustomEvent("bookroom:locate", {
                    detail: { locator: loc },
                  }),
                );
                if (innerWidth < 900) setOpen(false);
              };
              const parsed =
                t.role === "assistant"
                  ? splitFollowups(t.content)
                  : { body: t.content, followups: [] };
              return (
                <article key={i} className={`assistant-turn ${t.role}`}>
                  <small>{t.role === "user" ? "我的问题" : "资料解答"}</small>
                  {t.role === "user" ? (
                    <p>{t.content}</p>
                  ) : (
                    <AssistantMarkdown
                      content={parsed.body}
                      sources={t.sources}
                      onLocate={locate}
                    />
                  )}
                  {!!parsed.followups.length && (
                    <div className="assistant-followups">
                      <span>还可以继续往下问</span>
                      {parsed.followups.map((q, fi) => (
                        <button
                          type="button"
                          key={fi}
                          disabled={busy}
                          onClick={() => {
                            setQuestion(q);
                            attempt.current = null;
                            inputRef.current?.focus();
                          }}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                  {!!t.sources?.length && (
                    <details>
                      <summary>查看资料依据（{t.sources.length}）</summary>
                      {t.sources.map((s) => (
                        <button
                          className="assistant-source"
                          key={s.id}
                          onClick={() => locate(s.locator)}
                        >
                          <strong>{s.locator || s.id}</strong>
                          <span>{s.excerpt}</span>
                        </button>
                      ))}
                    </details>
                  )}
                </article>
              );
            })}
            {busy && (
              <p className="assistant-wait" role="status">
                <LoaderCircle size={15} className="spin" />
                {elapsedSec < 4
                  ? "正在查找资料中的依据…"
                  : `正在结合资料组织教学讲解（已等待 ${elapsedSec}s）…`}
              </p>
            )}
          </div>
          <ErrorBox message={error || status.error} />
          {status.data && !status.data.configured && (
            <p className="assistant-not-configured">
              管理员尚未启用智能问答，你仍可正常阅读和下载。
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask();
            }}
          >
            <Field label="向这份资料提问">
              <textarea
                ref={inputRef}
                rows={3}
                maxLength={500}
                value={question}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  attempt.current = null;
                }}
                placeholder="例如：第 3 页中的概念如何理解？"
                required
                disabled={busy}
              />
            </Field>
            <div className="assistant-send">
              <small>{question.length}/500</small>
              <button
                className="button small"
                disabled={
                  busy ||
                  !question.trim() ||
                  !status.data?.configured ||
                  remaining === 0
                }
              >
                <Send size={14} />
                提问
              </button>
            </div>
          </form>
          <footer>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setTurns([]);
                setError("");
                attempt.current = null;
                setContextBytes(0);
              }}
            >
              <RotateCcw size={12} />
              开始新对话
            </button>
            <span>
              {contextBytes
                ? `本次上下文 ${contextBytes}/8192 字节`
                : "不自动发送整份资料"}
            </span>
          </footer>
        </aside>
      )}
    </div>
  );
}
