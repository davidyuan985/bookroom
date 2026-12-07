import { db } from "./db";
import { aiConfig } from "./ai";
import { getAiRouteStatus } from "./ai-route";
import { dayStart, jobSelect } from "./resource-fields";
export async function aiOverview(take = 20, skip = 0) {
  const since = dayStart();
  const [
    questions,
    questionFailures,
    arrangements,
    uploads,
    activeQuestions,
    pending,
    running,
    failed,
    jobs,
    questionTokens,
    arrangeTokens,
  ] = await Promise.all([
    db.aiAttempt.count({ where: { createdAt: { gte: since } } }),
    db.aiAttempt.count({
      where: { createdAt: { gte: since }, status: "FAILED" },
    }),
    db.usageEvent.count({
      where: { purpose: "ARRANGE", createdAt: { gte: since } },
    }),
    db.usageEvent.count({
      where: { purpose: "UPLOAD", createdAt: { gte: since } },
    }),
    db.aiAttempt.count({
      where: { status: "PENDING", leaseUntil: { gt: new Date() } },
    }),
    db.job.count({ where: { status: "PENDING" } }),
    db.job.count({ where: { status: "RUNNING" } }),
    db.job.count({ where: { status: "FAILED" } }),
    db.job.findMany({
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: Math.min(take, 50),
      skip,
      select: {
        ...jobSelect,
        userId: true,
        resource: { select: { id: true, title: true, status: true } },
      },
    }),
    db.aiAttempt.aggregate({
      where: { createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true },
    }),
    db.usageEvent.aggregate({
      where: { purpose: "ARRANGE", createdAt: { gte: since } },
      _sum: { inputTokens: true, outputTokens: true },
    }),
  ]);
  const members = jobs.length
    ? await db.user.findMany({
        where: { id: { in: [...new Set(jobs.map((j) => j.userId))] } },
        select: { id: true, nickname: true },
      })
    : [];
  const tokens = {
    inputTokens:
      (arrangeTokens._sum.inputTokens ?? 0) +
      (questionTokens._sum.inputTokens ?? 0),
    outputTokens:
      (arrangeTokens._sum.outputTokens ?? 0) +
      (questionTokens._sum.outputTokens ?? 0),
  };
  return {
    ...aiConfig(),
    route: await getAiRouteStatus(),
    dayStart: since,
    limits: {
      ...aiConfig().limits,
      globalDailyQuestions: null,
      globalConcurrency: 1,
      dailyArrangements: 20,
      globalDailyArrangements: 100,
      dailyUploads: 20,
    },
    today: { questions, questionFailures, arrangements, uploads },
    usage: { questions, arrangements, uploads, ...tokens },
    activeQuestions,
    queue: { pending, running, failed },
    jobs: jobs.map(({ userId, ...j }) => ({
      ...j,
      resourceId: j.resource.id,
      title: j.resource.title,
      user: members.find((u) => u.id === userId) ?? {
        id: userId,
        nickname: "已删除账号",
      },
      retryAllowed:
        j.resource.status === "DRAFT" &&
        j.attempts < 2 &&
        !["PENDING", "RUNNING"].includes(j.status),
    })),
  };
}
