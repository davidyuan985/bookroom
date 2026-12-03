import { db, lock, writeTransaction } from "./db";

/** Archive aged non-pending AI attempt response payloads while preserving token counters. */
export async function compactAiResults(now = new Date(), days = 30) {
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  return writeTransaction(async (tx) => {
    await lock(tx, 9);
    const updated = await tx.aiAttempt.updateMany({
      where: {
        createdAt: { lt: cutoff },
        status: { not: "PENDING" },
      },
      data: { result: { archived: true } },
    });
    return updated.count;
  });
}
