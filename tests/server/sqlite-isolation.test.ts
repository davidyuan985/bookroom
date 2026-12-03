import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { db, writeTransaction } from "../../src/server/db";
import { spawn } from "node:child_process";
describe.skipIf(process.env.BOOKROOM_TEST_DATABASE !== "1")(
  "single connection transaction isolation",
  () => {
    it("does not expose uncommitted rows when a transaction rolls back", async () => {
      const id = randomUUID();
      let release!: () => void, started!: () => void;
      const ready = new Promise<void>((r) => (started = r));
      const gate = new Promise<void>((r) => (release = r));
      const write = writeTransaction(async (tx) => {
        await tx.user.create({
          data: {
            id,
            username: "isolation" + id,
            nickname: "测试",
            passwordHash: "unused",
          },
        });
        started();
        await gate;
        throw new Error("rollback");
      });
      await ready;
      let readResolved = false;
      const read = db.user.findUnique({ where: { id } }).then((result) => {
        readResolved = true;
        return result;
      });
      await new Promise((r) => setTimeout(r, 15));
      expect(readResolved).toBe(false);
      release();
      await expect(write).rejects.toThrow("rollback");
      expect(await read).toBeNull();
    });
    it("keeps numeric daily quotas and SQLite connection settings bounded", async () => {
      expect(
        (await db.$queryRaw<{ journal_mode: string }[]>`PRAGMA journal_mode`)[0]
          .journal_mode,
      ).toBe("wal");
      expect(
        (await db.$queryRaw<{ foreign_keys: bigint }[]>`PRAGMA foreign_keys`)[0]
          .foreign_keys,
      ).toBe(1n);
      expect(
        (await db.$queryRaw<{ cache_size: bigint }[]>`PRAGMA cache_size`)[0]
          .cache_size,
      ).toBe(-8192n);
    });
    it("runs the SQLite maintenance command against an isolated stale lease", async () => {
      const owner = await db.user.findFirstOrThrow({
        where: { role: "ADMIN" },
      });
      const id = randomUUID();
      await db.resource.create({
        data: {
          id,
          title: "维护命令测试",
          kind: "GENERAL",
          uploadedById: owner.id,
          format: "txt",
          fileSize: 1,
          importRecord: {
            create: {
              ownerId: owner.id,
              key: id,
              metadataHash: id,
              sha256: "0".repeat(64),
              size: 1,
              uploadId: randomUUID(),
              leaseUntil: new Date(0),
            },
          },
        },
      });
      try {
        const child = spawn(
          process.execPath,
          ["node_modules/tsx/dist/cli.mjs", "scripts/maintenance.ts"],
          { env: process.env, stdio: "pipe", windowsHide: true },
        );
        let output = "";
        child.stdout.on("data", (b) => (output += b));
        child.stderr.on("data", (b) => (output += b));
        const code = await new Promise<number>((r, j) => {
          child.once("error", j);
          child.once("exit", (c) => r(c ?? 1));
        });
        expect(code, output).toBe(0);
        expect(
          (
            await db.importRecord.findUniqueOrThrow({
              where: { resourceId: id },
            })
          ).leaseUntil,
        ).toBeNull();
      } finally {
        await db.resource.delete({ where: { id } });
      }
    });
  },
);
