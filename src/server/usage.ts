import { type Tx } from "./db";
import { fail } from "./errors";
import { dayStart } from "./resource-fields";
/** Caller holds storage lock 5 (UPLOAD) or AI reservation lock 10 (ARRANGE). */
export async function reserveUsage(
  tx: Tx,
  userId: string,
  purpose: "UPLOAD" | "ARRANGE",
  count = 1,
  subjectId?: string,
) {
  const today = { purpose, createdAt: { gte: dayStart() } };
  if (
    (await tx.usageEvent.count({ where: { ...today, userId } })) + count > 20 ||
    (purpose === "ARRANGE" &&
      (await tx.usageEvent.count({ where: today })) + count > 100)
  )
    fail(
      429,
      purpose === "UPLOAD" ? "每天最多上传20份资料" : "今日整理额度已用完",
    );
  await tx.usageEvent.createMany({
    data: Array.from({ length: count }, () => ({ userId, purpose, subjectId })),
  });
}
