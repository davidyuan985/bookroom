import { db, lock, writeTransaction } from "../src/server/db";
import { compactAiResults } from "../src/server/retention";
import { removeOrphanFiles } from "../src/server/storage";

async function maintenance() {
  const now = new Date();
  const vacuum = process.argv.includes("--vacuum");
  const sessions = await db.session.deleteMany({
    where: { expiresAt: { lte: now } },
  });
  const leases = await writeTransaction(async (tx) => {
    await lock(tx, 5);
    return tx.importRecord.updateMany({
      where: { leaseUntil: { lte: now } },
      data: { uploadId: null, leaseUntil: null },
    });
  });
  const compactedAnswers = await compactAiResults(now);
  const files = await removeOrphanFiles(db);
  await db.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)");
  try {
    await db.$executeRawUnsafe("PRAGMA optimize");
  } catch {
    await db.$queryRawUnsafe("PRAGMA optimize");
  }
  if (vacuum) await db.$executeRawUnsafe("VACUUM");
  console.info(
    JSON.stringify({
      expiredSessions: sessions.count,
      expiredLeases: leases.count,
      compactedAnswers,
      orphanFiles: files,
      vacuumed: vacuum,
      ...(vacuum
        ? {
            vacuumNote:
              "VACUUM requires app stopped and temporary disk space roughly equal to database size",
          }
        : {}),
    }),
  );
}
maintenance()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
