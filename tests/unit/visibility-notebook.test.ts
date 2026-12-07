import { describe, expect, it } from "vitest";
import { canAccessScopedItem } from "../../src/server/visibility";
import { aiLimits, buildNotebookContext } from "../../src/server/ai";
import { coursesForMajor } from "../../src/lib/cau-catalog";

describe("scoped visibility rules", () => {
  const owner = { id: "u-owner", role: "MEMBER" as const };
  const allowed = { id: "u-allow", role: "MEMBER" as const };
  const denied = { id: "u-deny", role: "MEMBER" as const };
  const outsider = { id: "u-other", role: "MEMBER" as const };
  const admin = { id: "u-admin", role: "ADMIN" as const };

  it("allows all members for MEMBERS visibility", () => {
    const item = { authorId: owner.id, visibility: "MEMBERS", audienceIds: [] };
    expect(canAccessScopedItem(item, owner)).toBe(true);
    expect(canAccessScopedItem(item, outsider)).toBe(true);
    expect(canAccessScopedItem(item, null)).toBe(false);
  });

  it("restricts PRIVATE strictly to owner and admin", () => {
    const item = { authorId: owner.id, visibility: "PRIVATE", audienceIds: [allowed.id] };
    expect(canAccessScopedItem(item, owner)).toBe(true);
    expect(canAccessScopedItem(item, admin)).toBe(true);
    expect(canAccessScopedItem(item, allowed)).toBe(false);
    expect(canAccessScopedItem(item, outsider)).toBe(false);
  });

  it("enforces ALLOWLIST and DENYLIST accurately", () => {
    const allowItem = {
      uploadedById: owner.id,
      visibility: "ALLOWLIST",
      audienceIds: [allowed.id],
    };
    expect(canAccessScopedItem(allowItem, owner)).toBe(true);
    expect(canAccessScopedItem(allowItem, admin)).toBe(true);
    expect(canAccessScopedItem(allowItem, allowed)).toBe(true);
    expect(canAccessScopedItem(allowItem, outsider)).toBe(false);

    const denyItem = {
      uploadedById: owner.id,
      visibility: "DENYLIST",
      audienceIds: [denied.id],
    };
    expect(canAccessScopedItem(denyItem, owner)).toBe(true);
    expect(canAccessScopedItem(denyItem, admin)).toBe(true);
    expect(canAccessScopedItem(denyItem, denied)).toBe(false);
    expect(canAccessScopedItem(denyItem, outsider)).toBe(true);
  });
});

describe("buildNotebookContext", () => {
  it("caps UTF-8 context bytes, limits to 8 sources, and preserves multi-source diversity", () => {
    const bigText = "高等数学微积分核心定理与推导过程解析 ".repeat(150);
    const chunks = [
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `a-${i}`,
        locator: `第 ${i + 1} 页`,
        text: `${bigText} 微积分 ${i}`,
        resourceId: "res-a",
        resourceTitle: "微积分讲义",
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `b-${i}`,
        locator: `第 ${i + 1} 页`,
        text: `${bigText} 微积分真题 ${i}`,
        resourceId: "res-b",
        resourceTitle: "期中真题卷",
      })),
    ];

    const ctx = buildNotebookContext(
      "微积分真题的核心推导怎么理解？",
      [
        { role: "user", content: "先帮我看概念" },
        { role: "assistant", content: "好，我们结合讲义来看。" },
      ],
      chunks,
      "res-b",
      "第 3 页",
    );

    expect(ctx.contextBytes).toBeLessThanOrEqual(aiLimits.notebookContextBytes);
    expect(ctx.sources.length).toBeGreaterThan(0);
    expect(ctx.sources.length).toBeLessThanOrEqual(8);
    expect(ctx.sources[0]?.resourceId).toBe("res-b");
    expect(ctx.sources[0]?.locator).toBe("第 3 页");
    expect(ctx.sources.some((s) => s.resourceId === "res-a")).toBe(true);
    expect(ctx.sources.some((s) => s.resourceId === "res-b")).toBe(true);
  });

  it("injects sampling coverage boundaries for truncated textbooks and maps CAU majors", () => {
    const ctx = buildNotebookContext(
      "请问第 9 章反常积分怎么判定收敛？",
      [],
      [
        {
          id: "c-0",
          locator: "第 1 页",
          text: "数学分析上册目录：第一章 实数集与函数",
          resourceId: "res-math",
          resourceTitle: "数学分析 上册（第3版）",
        },
      ],
      "res-math",
      undefined,
      [{ title: "数学分析 上册（第3版）", locators: ["第 1 页", "第 25 页"] }],
    );
    expect(ctx.messages[0]?.content).toContain("抽样大部头教材边界与智能补充规则");
    expect(ctx.messages[0]?.content).toContain("《数学分析 上册（第3版）》");

    const cs = coursesForMajor("计科");
    expect(cs.matchedMajor).toBe("计算机科学与技术");
    expect(cs.coreCourses).toContain("数据结构与算法");
  });
});
