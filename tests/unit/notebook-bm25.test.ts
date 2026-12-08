import { describe, expect, it } from "vitest";
import { buildNotebookContext } from "../../src/server/ai";

describe("notebook BM25, page-range and continuity retrieval", () => {
  const chunks = [
    {
      id: "toc",
      locator: "全书目录",
      text: "- 第一章 极限\n- 第三章 泰勒公式\n- 第五章 定积分",
      resourceId: "book-1",
      resourceTitle: "数学分析",
    },
    {
      id: "p10",
      locator: "第 10 页",
      text: "第一章介绍数列极限的定义与基本性质。",
      resourceId: "book-1",
      resourceTitle: "数学分析",
    },
    {
      id: "p124",
      locator: "第 124 页",
      text: "定理 3.2（泰勒公式）设函数 f 在点 x0 处具有 n 阶导数，则存在 Peano 余项泰勒展开式。",
      resourceId: "book-1",
      resourceTitle: "数学分析",
    },
    {
      id: "p125",
      locator: "第 125 页",
      text: "证明继续：令余项 Rn(x) = o((x-x0)^n)，利用洛必达法则递推即可完成全部证明。",
      resourceId: "book-1",
      resourceTitle: "数学分析",
    },
    {
      id: "p210",
      locator: "第 210 页",
      text: "定积分的牛顿-莱布尼茨公式及其几何应用。",
      resourceId: "book-1",
      resourceTitle: "数学分析",
    },
  ];

  it("prioritizes BM25 keyword match, pulls adjacent proof page (+-1), and keeps TOC", () => {
    const ctx = buildNotebookContext(
      "请解释泰勒公式 Peano 余项的证明",
      [],
      chunks,
      "book-1",
    );
    const ids = ctx.sources.map((s) => s.id);
    expect(ids[0]).toBe("toc");
    const contentIds = ids.filter((id) => id !== "toc");
    expect(contentIds.slice(0, 2)).toContain("p124");
    expect(contentIds.slice(0, 2)).toContain("p125");
  });

  it("prioritizes explicit requested page range and always injects TOC", () => {
    const rangeCtx = buildNotebookContext(
      "总结第 205-215 页的主要内容",
      [],
      chunks,
      "book-1",
    );
    expect(rangeCtx.sources[0].id).toBe("toc");
    const rangeContentIds = rangeCtx.sources
      .map((s) => s.id)
      .filter((id) => id !== "toc");
    expect(rangeContentIds[0]).toBe("p210");

    const tocCtx = buildNotebookContext(
      "梳理全书目录框架",
      [],
      chunks,
      "book-1",
    );
    expect(tocCtx.sources.some((s) => s.id === "toc")).toBe(true);
  });
});
