import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { limit } from "../../src/server/http";
import { db } from "../../src/server/db";
import { admin } from "../../src/server/admin";
import { userFields, type Member } from "../../src/server/auth";

it("defaults lists to 20 and clamps legacy or larger limits to 50", () => {
  expect(limit(new URL("http://localhost"))).toBe(20);
  expect(limit(new URL("http://localhost?limit=100"))).toBe(50);
  expect(() => limit(new URL("http://localhost?limit=0"))).toThrow();
});

describe.skipIf(process.env.BOOKROOM_TEST_DATABASE !== "1")(
  "bounded SQLite admin reads",
  () => {
    let actor: Member;
    let directory = "";
    const oldData = process.env.DATA_DIR;
    const attemptIds: string[] = [];
    const inviteIds = Array.from({ length: 21 }, () => randomUUID());
    const now = new Date();
    const resources: string[] = [];
    async function read(path: string) {
      const url = new URL("http://localhost/api/admin/" + path);
      return admin(
        new Request(url),
        "GET /admin/" + path.split("?")[0],
        "",
        actor,
      );
    }
    beforeAll(async () => {
      directory = await mkdtemp(join(tmpdir(), "admin-storage-"));
      process.env.DATA_DIR = directory;
      actor = await db.user.create({
        data: {
          username: "admin" + randomUUID(),
          nickname: "Admin test",
          passwordHash: "unused",
          role: "ADMIN",
        },
        select: userFields,
      });
      for (let i = 0; i < 55; i++) {
        const resource = await db.resource.create({
          data: {
            title: "Admin page " + i,
            kind: "GENERAL",
            format: "txt",
            fileSize: 1,
            uploadedById: actor.id,
            createdAt: now,
          },
        });
        resources.push(resource.id);
      }
      await db.invite.createMany({
        data: inviteIds.map((id) => ({
          id,
          codeHash: id,
          maxUses: 5,
          expiresAt: new Date(Date.now() + 86400000),
        })),
      });
      // More than the old 200-answer cap, with large answer bodies that must stay in SQLite.
      for (let i = 0; i < 205; i++) {
        const id = randomUUID();
        attemptIds.push(id);
        await db.aiAttempt.create({
          data: {
            id,
            userId: actor.id,
            resourceId: resources[0],
            requestKey: randomUUID(),
            status: "DONE",
            leaseUntil: now,
            inputTokens: 2,
            outputTokens: 3,
            result: {
              answer: "x".repeat(10000),
              usage: { inputTokens: 2, outputTokens: 3 },
            },
          },
        });
      }
    });
    afterAll(async () => {
      if (actor) {
        await db.report.deleteMany({ where: { userId: actor.id } });
        await db.invite.deleteMany({ where: { id: { in: inviteIds } } });
        await db.aiAttempt.deleteMany({ where: { id: { in: attemptIds } } });
        await db.resource.deleteMany({ where: { uploadedById: actor.id } });
        await db.user.delete({ where: { id: actor.id } });
      }
      if (oldData === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = oldData;
      if (directory) await rm(directory, { recursive: true, force: true });
    });
    it("returns numeric overview without loading table rows", async () => {
      const rowReads = vi.spyOn(db.resource, "findMany");
      try {
        const result = await (await read("overview")).json();
        expect(result.counts.resources).toBeGreaterThanOrEqual(55);
        expect(result.resources).toBeUndefined();
        expect(rowReads).not.toHaveBeenCalled();
      } finally {
        rowReads.mockRestore();
      }
    });
    it("returns only the active tab with stable, disjoint pages and bounded limits", async () => {
      const rowReads = vi.spyOn(db.user, "findMany");
      try {
        const first = await (await read("list?tab=resources")).json();
        const second = await (await read("list?tab=resources&page=2")).json();
        expect(first.resources).toHaveLength(20);
        expect(second.resources).toHaveLength(20);
        expect(
          first.resources.some((row: { id: string }) =>
            second.resources.some(
              (other: { id: string }) => other.id === row.id,
            ),
          ),
        ).toBe(false);
        expect(first.users).toBeUndefined();
        expect(
          (await (await read("list?tab=resources&limit=100")).json()).resources,
        ).toHaveLength(50);
        expect(rowReads).not.toHaveBeenCalled();
      } finally {
        rowReads.mockRestore();
      }
    });
    it("aggregates all question tokens without fetching answer JSON into Node", async () => {
      const before = await (await read("list?tab=ai")).json();
      const rowReads = vi.spyOn(db.aiAttempt, "findMany");
      try {
        const added = await db.aiAttempt.create({
          data: {
            userId: actor.id,
            resourceId: resources[0],
            requestKey: randomUUID(),
            status: "DONE",
            leaseUntil: now,
            inputTokens: 7,
            outputTokens: 11,
            result: { usage: { inputTokens: 7, outputTokens: 11 } },
          },
        });
        attemptIds.push(added.id);
        const result = await (await read("list?tab=ai")).json();
        expect(result.ai.usage.inputTokens - before.ai.usage.inputTokens).toBe(
          7,
        );
        expect(
          result.ai.usage.outputTokens - before.ai.usage.outputTokens,
        ).toBe(11);
        expect(result.ai.usage.inputTokens).toBeGreaterThanOrEqual(417);
        expect(result.ai.usage.outputTokens).toBeGreaterThanOrEqual(626);
        expect(rowReads).not.toHaveBeenCalled();
      } finally {
        rowReads.mockRestore();
      }
    });
    it("pages invitations independently from members", async () => {
      const first = await (await read("list?tab=members")).json();
      const second = await (
        await read("list?tab=members&invitesPage=2")
      ).json();
      expect(first.invites).toHaveLength(20);
      expect(second.invites.length).toBeGreaterThanOrEqual(1);
      expect(second.pagination.page).toBe(1);
      expect(second.invitesPagination.page).toBe(2);
      expect(
        first.invites.some((invite: { id: string }) =>
          second.invites.some(
            (other: { id: string }) => other.id === invite.id,
          ),
        ),
      ).toBe(false);
      expect(second.users).toEqual(first.users);
      expect(second.resources).toBeUndefined();
    });
    it("retains comment report links on the paged reports tab", async () => {
      const comment = await db.comment.create({
        data: {
          authorId: actor.id,
          resourceId: resources[0],
          content: "Reported comment",
        },
      });
      const report = await db.report.create({
        data: {
          userId: actor.id,
          targetType: "COMMENT",
          targetId: comment.id,
          reason: "Admin pagination regression",
        },
      });
      const result = await (await read("list?tab=reports&limit=50")).json();
      expect(
        result.reports.find((row: { id: string }) => row.id === report.id)
          ?.href,
      ).toBe(`/resources/${resources[0]}#comment-${comment.id}`);
      expect(result.pagination.total).toBeGreaterThanOrEqual(1);
      expect(result.resources).toBeUndefined();
    });
  },
);
