import { describe, it, expect } from "vitest";
describe("bounded resource Q context", () => {
  it("keeps Chinese system, question and history under the full UTF8 allowance", async () => {
    const ai = await import("../../src/server/ai");
    expect(ai).toHaveProperty("buildContext");
    const ctx = ai.buildContext(
      "本章证明是什么？",
      Array.from({ length: 15 }, (_, i) => ({
        role: i % 2 ? ("assistant" as const) : ("user" as const),
        content: "历史".repeat(1000),
      })),
      Array.from({ length: 90 }, (_, i) => ({
        id: "s" + i,
        locator: "第" + i + "页",
        text: "矩阵秩及考试重点".repeat(500),
      })),
    );
    expect(
      Buffer.byteLength(ctx.messages.map((m) => m.content).join("")),
    ).toBeLessThanOrEqual(8192);
    expect(ctx.contextBytes).toBe(
      Buffer.byteLength(ctx.messages.map((m) => m.content).join("")),
    );
    expect(
      ctx.messages.filter((m) => m.role === "assistant").length,
    ).toBeLessThanOrEqual(2);
    expect(ctx.sources.length).toBeGreaterThan(0);
  });
  it("retrieves a later Chinese evidence chunk and caps repeated assistant history", async () => {
    const { buildContext } = await import("../../src/server/ai");
    const ctx = buildContext(
      "矩阵的秩是什么？",
      Array.from({ length: 10 }, () => ({
        role: "assistant" as const,
        content: "重复历史",
      })),
      [
        { id: "unrelated", locator: "第1页", text: "唐诗宋词的文学意象" },
        {
          id: "rank",
          locator: "第20页",
          text: "矩阵的秩等于最大非零子式的阶数。",
        },
      ],
    );
    expect(ctx.sources[0].id).toBe("rank");
    expect(
      ctx.messages.filter((m) => m.role === "assistant").length,
    ).toBeLessThanOrEqual(2);
  });
  it("normalizes the observed provider empty year and single evidence safely", async () => {
    const module = await import("../../src/server/ai");
    expect(module).toHaveProperty("parseArrangementSuggestion");
    const actual = {
      kind: "GENERAL",
      title: "番茄种植要点",
      author: "",
      description: "日照、按土壤湿度浇水、观察病虫害",
      tags: ["番茄", "种植"],
      courseId: null,
      materialType: "OTHER",
      term: "",
      teacher: "",
      examYear: "",
      examType: "",
      answerStatus: "UNKNOWN",
      scope: "番茄种植入门",
      usageAdvice: "按要点检查种植条件",
      evidence: "原文列出了日照、浇水和病虫害观察三点。",
    };
    const parsed = module.parseArrangementSuggestion(actual);
    expect(parsed.examYear).toBeNull();
    expect(parsed.evidence).toEqual([actual.evidence]);
    expect(() =>
      module.parseArrangementSuggestion({ ...actual, examYear: "not-a-year" }),
    ).toThrow();
    expect(() =>
      module.parseArrangementSuggestion({
        ...actual,
        evidence: { injected: "instruction" },
      }),
    ).toThrow();
    expect(() =>
      module.parseArrangementSuggestion({
        ...actual,
        evidence: "x".repeat(401),
      }),
    ).toThrow();
    expect(() =>
      module.parseArrangementSuggestion({
        ...actual,
        courseId: "made-up-course",
      }),
    ).toThrow();
    expect(() =>
      module.parseArrangementSuggestion({
        ...actual,
        extraField: "unexpected",
      }),
    ).toThrow();
  });
});
