import type { Prisma } from "@prisma/client";
import { stringArray } from "../lib/normalization";
import { coursesForMajor } from "../lib/cau-catalog";
import type { Member } from "./auth";
import { db } from "./db";
import { resourceDto, resourceSelect, excludedResourceIdsForUser } from "./library";

export interface UserProfileCache {
  version: 1;
  updatedAt: string;
  major: string | null;
  year: string | null;
  courseScores: Record<string, number>;
  materialTypes: Record<string, number>;
  tags: Record<string, number>;
  formats: Record<string, number>;
  signals: {
    follows: number;
    bookmarks: number;
    progress: number;
    checkIns: number;
    topics: number;
  };
}

function addWeight(target: Record<string, number>, key: string | null | undefined, delta: number) {
  if (!key || delta === 0) return;
  target[key] = Number(((target[key] ?? 0) + delta).toFixed(2));
}

function topWeights(map: Record<string, number>, limit: number): Record<string, number> {
  return Object.fromEntries(
    Object.entries(map)
      .filter(([, score]) => score > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit),
  );
}

export async function computeProfileForUser(userId: string): Promise<UserProfileCache | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      major: true,
      year: true,
      disabled: true,
      follows: {
        select: {
          courseId: true,
          course: {
            select: {
              id: true,
              parentId: true,
              children: { select: { id: true } },
            },
          },
        },
      },
      bookmarks: {
        select: {
          resource: {
            select: {
              courseId: true,
              materialType: true,
              tags: true,
              format: true,
            },
          },
        },
      },
      progress: {
        select: {
          percentage: true,
          resource: {
            select: {
              courseId: true,
              materialType: true,
              tags: true,
              format: true,
            },
          },
        },
      },
      topics: {
        where: { hidden: false },
        take: 40,
        orderBy: { createdAt: "desc" },
        select: { courseId: true },
      },
      _count: { select: { checkins: true } },
    },
  });
  if (!user || user.disabled) return null;

  const courseScores: Record<string, number> = {};
  const materialTypes: Record<string, number> = {};
  const tags: Record<string, number> = {};
  const formats: Record<string, number> = {};

  for (const f of user.follows) {
    addWeight(courseScores, f.courseId, 5);
    addWeight(courseScores, f.course.parentId, 2);
    for (const child of f.course.children) {
      addWeight(courseScores, child.id, 2.5);
    }
  }

  for (const b of user.bookmarks) {
    addWeight(courseScores, b.resource.courseId, 4);
    addWeight(materialTypes, b.resource.materialType, 2);
    addWeight(formats, b.resource.format, 1);
    for (const tag of stringArray(b.resource.tags)) addWeight(tags, tag, 1.5);
  }

  for (const p of user.progress) {
    const weight = p.percentage >= 25 ? 4 : 2.5;
    addWeight(courseScores, p.resource.courseId, weight);
    addWeight(materialTypes, p.resource.materialType, 1.5);
    addWeight(formats, p.resource.format, 0.8);
    for (const tag of stringArray(p.resource.tags)) addWeight(tags, tag, 1);
  }

  for (const t of user.topics) {
    addWeight(courseScores, t.courseId, 2.5);
  }

  // Cold-start & major-curriculum boost: map selected CAU major to core & foundation courses
  const rawMajor = user.major?.trim() ?? "";
  const majorToken = rawMajor.toLowerCase();
  if (majorToken.length >= 2) {
    const majorSpec = coursesForMajor(rawMajor);
    const coreSet = new Set(majorSpec.coreCourses.map((n) => n.toLowerCase()));
    const foundationSet = new Set(
      majorSpec.foundationCourses.map((n) => n.toLowerCase()),
    );
    const courses = await db.course.findMany({
      select: { id: true, name: true, description: true, aliases: true },
    });
    for (const c of courses) {
      const cname = c.name.toLowerCase();
      if (coreSet.has(cname)) addWeight(courseScores, c.id, 4.5);
      else if (foundationSet.has(cname)) addWeight(courseScores, c.id, 2.5);
      const hay = [c.name, c.description, ...stringArray(c.aliases)]
        .join(" ")
        .toLowerCase();
      if (hay.includes(majorToken) || majorToken.includes(cname)) {
        addWeight(courseScores, c.id, 3);
      }
    }
  }

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    major: user.major,
    year: user.year,
    courseScores: topWeights(courseScores, 24),
    materialTypes: topWeights(materialTypes, 8),
    tags: topWeights(tags, 32),
    formats: topWeights(formats, 10),
    signals: {
      follows: user.follows.length,
      bookmarks: user.bookmarks.length,
      progress: user.progress.length,
      checkIns: user._count.checkins,
      topics: user.topics.length,
    },
  };
}

export async function buildUserProfiles(userIds?: string[]) {
  const users = await db.user.findMany({
    where: {
      disabled: false,
      ...(userIds?.length ? { id: { in: userIds } } : {}),
    },
    select: { id: true },
  });
  let updated = 0;
  for (const u of users) {
    const profile = await computeProfileForUser(u.id);
    if (!profile) continue;
    await db.user.update({
      where: { id: u.id },
      data: { profileCache: profile as unknown as Prisma.InputJsonValue },
    });
    updated++;
  }
  return { scanned: users.length, updated };
}

function parseProfileCache(raw: unknown): UserProfileCache | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Partial<UserProfileCache>;
  if (obj.version !== 1 || !obj.courseScores || !obj.materialTypes) return null;
  return obj as UserProfileCache;
}

export async function recommendedResourcesForUser(user: Member, count = 6) {
  const [userRow, progressRows, excludedIds] = await Promise.all([
    db.user.findUnique({
      where: { id: user.id },
      select: { major: true, year: true, profileCache: true },
    }),
    db.progress.findMany({
      where: { userId: user.id },
      select: { resourceId: true, percentage: true },
    }),
    excludedResourceIdsForUser(user),
  ]);

  const profile =
    parseProfileCache(userRow?.profileCache) ??
    (await computeProfileForUser(user.id));

  const candidates = await db.resource.findMany({
    where: {
      status: "PUBLISHED",
      ...(excludedIds.length ? { id: { notIn: excludedIds } } : {}),
    },
    select: resourceSelect(user.id),
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: 140,
  });

  const progressMap = new Map(
    progressRows.map((p) => [p.resourceId, p.percentage]),
  );
  const majorRaw = (profile?.major ?? userRow?.major ?? "").trim();
  const majorToken = majorRaw.toLowerCase();
  const majorSpec = coursesForMajor(majorRaw);
  const coreCourseNames = new Set(
    majorSpec.coreCourses.map((n) => n.toLowerCase()),
  );
  const foundationCourseNames = new Set(
    majorSpec.foundationCourses.map((n) => n.toLowerCase()),
  );

  const scored = candidates.map((r, index) => {
    const courseScore = r.courseId ? (profile?.courseScores[r.courseId] ?? 0) : 0;
    const typeScore = profile?.materialTypes[r.materialType] ?? 0;
    const tagList = stringArray(r.tags);
    const tagScore = tagList.reduce(
      (sum, t) => sum + (profile?.tags[t] ?? 0),
      0,
    );
    const formatScore = profile?.formats[r.format] ?? 0;
    const courseNameLower = (r.course?.name ?? "").toLowerCase();
    const isMajorCore = coreCourseNames.has(courseNameLower);
    const isMajorFoundation = foundationCourseNames.has(courseNameLower);
    const majorHit = isMajorCore
      ? 12
      : isMajorFoundation
        ? 6
        : majorToken.length >= 2 &&
            `${r.title} ${r.course?.name ?? ""} ${tagList.join(" ")}`
              .toLowerCase()
              .includes(majorToken)
          ? 3.5
          : 0;
    const pct = progressMap.get(r.id);
    const novelty =
      pct === undefined && !r.bookmarks.length
        ? 4
        : pct !== undefined && pct >= 90
          ? -6
          : 0;
    const recency = Math.max(0, 1 - index * 0.005);

    const totalScore =
      courseScore * 3 +
      typeScore * 1.4 +
      tagScore * 1.2 +
      formatScore * 0.8 +
      majorHit +
      novelty +
      recency;

    let reason = "近期新上架资料";
    if (isMajorCore && majorSpec.matchedMajor)
      reason = `${majorSpec.matchedMajor} · 专业核心课资料`;
    else if (courseScore >= 3) reason = "与你关注的课程高度相关";
    else if (isMajorFoundation && majorSpec.matchedMajor)
      reason = `${majorSpec.matchedMajor} · 学科基础课资料`;
    else if (majorHit > 0) reason = "契合你的专业方向";
    else if (tagScore >= 1.5) reason = "匹配你关注的主题标签";
    else if (typeScore >= 2) reason = "符合你偏好的资料类型";

    return { resource: r, totalScore, reason };
  });

  scored.sort((a, b) => b.totalScore - a.totalScore);

  return {
    items: scored.slice(0, count).map((entry) => ({
      ...resourceDto(entry.resource),
      recommendReason: entry.reason,
    })),
    profileUpdatedAt: profile?.updatedAt ?? null,
    signals: profile?.signals ?? null,
  };
}

export async function recommendedCoursesForUser(user: Member, count = 8) {
  const userRow = await db.user.findUnique({
    where: { id: user.id },
    select: { major: true, profileCache: true },
  });
  const profile =
    parseProfileCache(userRow?.profileCache) ??
    (await computeProfileForUser(user.id));

  const majorRaw = (profile?.major ?? userRow?.major ?? "").trim();
  const majorSpec = coursesForMajor(majorRaw);
  const coreNames = new Set(majorSpec.coreCourses.map((n) => n.toLowerCase()));
  const foundationNames = new Set(
    majorSpec.foundationCourses.map((n) => n.toLowerCase()),
  );

  const subcourses = await db.course.findMany({
    where: { parentId: { not: null } },
    select: {
      id: true,
      slug: true,
      name: true,
      iconKey: true,
      description: true,
      parentId: true,
      parent: { select: { id: true, name: true } },
      follows: { where: { userId: user.id }, select: { userId: true }, take: 1 },
      _count: {
        select: {
          resources: { where: { status: "PUBLISHED" } },
        },
      },
    },
  });

  const unfollowed = subcourses.filter((c) => c.follows.length === 0);
  const scored = unfollowed.map((c) => {
    const lower = c.name.toLowerCase();
    const isCore = coreNames.has(lower);
    const isFoundation = foundationNames.has(lower);
    const profileScore = profile?.courseScores[c.id] ?? 0;
    const resCount = c._count.resources;
    const score =
      (isCore ? 20 : isFoundation ? 10 : 0) +
      profileScore * 2 +
      Math.min(resCount, 20) * 0.25;

    let recommendReason = "校内热门课程";
    if (isCore && majorSpec.matchedMajor)
      recommendReason = `${majorSpec.matchedMajor} · 专业核心课`;
    else if (isFoundation && majorSpec.matchedMajor)
      recommendReason = `${majorSpec.matchedMajor} · 专业基础课`;
    else if (resCount > 0) recommendReason = `已有 ${resCount} 份沉淀资料`;

    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      iconKey: c.iconKey,
      description: c.description,
      parentId: c.parentId,
      parent: c.parent,
      resourceCount: resCount,
      followed: false,
      recommendReason,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score || b.resourceCount - a.resourceCount);

  return {
    major: majorSpec.matchedMajor ?? (majorRaw || null),
    college: majorSpec.college,
    items: scored.slice(0, count).map(({ score: _score, ...rest }) => rest),
  };
}
