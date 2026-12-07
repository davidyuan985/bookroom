import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "../../src/server/db";
import { dispatch } from "../../src/server/router";
import { digest, token } from "../../src/server/security";

const run = process.env.BOOKROOM_TEST_DATABASE === "1";

describe.skipIf(!run)("notebook cloud notes CRUD and isolation", () => {
  const origin = process.env.APP_URL || "http://localhost";
  let userAId = "";
  let userBId = "";
  let userACookie = "";
  let userBCookie = "";
  let courseId = "";

  async function callAs(
    cookie: string,
    path: string,
    method = "GET",
    body?: unknown,
  ) {
    return dispatch(
      new Request(`${origin}/api/${path}`, {
        method,
        headers: {
          origin,
          cookie,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      path.split("?")[0].split("/"),
    );
  }

  beforeAll(async () => {
    const createUser = async (prefix: string) => {
      const uid = randomUUID();
      const raw = token();
      await db.user.create({
        data: {
          id: uid,
          username: `${prefix}_${uid.slice(0, 8)}`,
          passwordHash: "hash",
          nickname: prefix,
          role: "MEMBER",
        },
      });
      await db.session.create({
        data: {
          hash: digest(raw),
          userId: uid,
          expiresAt: new Date(Date.now() + 3600_000),
        },
      });
      return { id: uid, cookie: `bookroom_session=${raw}` };
    };

    const a = await createUser("nb_user_a");
    const b = await createUser("nb_user_b");
    userAId = a.id;
    userACookie = a.cookie;
    userBId = b.id;
    userBCookie = b.cookie;

    const cid = randomUUID();
    await db.course.create({
      data: {
        id: cid,
        slug: `nb-course-${cid.slice(0, 8)}`,
        name: `伴读测试课程_${cid.slice(0, 6)}`,
        nameKey: `nb-course-${cid.slice(0, 8)}`,
      },
    });
    courseId = cid;
  });

  afterAll(async () => {
    await db.notebookNote.deleteMany({
      where: { userId: { in: [userAId, userBId] } },
    });
    if (courseId) {
      await db.course.deleteMany({ where: { id: courseId } });
    }
    await db.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
  });

  it("creates, lists, blocks cross-user delete, and deletes own note", async () => {
    const createRes = await callAs(userACookie, "notebook/notes", "POST", {
      courseId,
      title: "泰勒公式随堂小测",
      kind: "QUIZ",
      content: "1. 写出 Peano 余项。",
      sourceIds: [],
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      note: { id: string; title: string; kind: string };
    };
    expect(created.note.title).toBe("泰勒公式随堂小测");
    expect(created.note.kind).toBe("QUIZ");

    const listARes = await callAs(
      userACookie,
      `notebook/notes?courseId=${courseId}`,
    );
    expect(listARes.status).toBe(200);
    const listA = (await listARes.json()) as { items: { id: string }[] };
    expect(listA.items.some((n) => n.id === created.note.id)).toBe(true);

    const listBRes = await callAs(
      userBCookie,
      `notebook/notes?courseId=${courseId}`,
    );
    const listB = (await listBRes.json()) as { items: { id: string }[] };
    expect(listB.items.some((n) => n.id === created.note.id)).toBe(false);

    const forbidDel = await callAs(
      userBCookie,
      `notebook/notes/${created.note.id}`,
      "DELETE",
    );
    expect(forbidDel.status).toBe(403);

    const okDel = await callAs(
      userACookie,
      `notebook/notes/${created.note.id}`,
      "DELETE",
    );
    expect(okDel.status).toBe(200);
  });
});
