import "dotenv/config";
import { db } from "../src/server/db";
import { CAU_CATEGORY_SPECS, CAU_COURSE_SEEDS } from "../src/lib/cau-catalog";

async function main() {
  const existing = await db.course.findMany({
    select: { id: true, name: true, nameKey: true, slug: true, parentId: true },
  });
  const byNameKey = new Map(existing.map((c) => [c.nameKey, c]));
  const bySlug = new Set(existing.map((c) => c.slug));

  let createdCategories = 0;
  let createdCourses = 0;

  for (const cat of CAU_CATEGORY_SPECS) {
    const key = cat.name.toLowerCase();
    if (byNameKey.has(key)) continue;
    const slug = bySlug.has(cat.slug) ? `${cat.slug}-${Date.now()}` : cat.slug;
    const created = await db.course.create({
      data: {
        name: cat.name,
        nameKey: key,
        slug,
        iconKey: cat.iconKey,
        aliases: cat.aliases,
        description: cat.description,
        parentId: null,
      },
      select: { id: true, name: true, nameKey: true, slug: true, parentId: true },
    });
    byNameKey.set(key, created);
    bySlug.add(slug);
    createdCategories++;
  }

  for (const course of CAU_COURSE_SEEDS) {
    const key = course.name.toLowerCase();
    if (byNameKey.has(key)) continue;
    const parent = byNameKey.get(course.parent.toLowerCase());
    if (!parent) continue;
    const slug = bySlug.has(course.slug)
      ? `${course.slug}-${Math.random().toString(36).slice(2, 6)}`
      : course.slug;
    const created = await db.course.create({
      data: {
        name: course.name,
        nameKey: key,
        slug,
        iconKey: course.iconKey,
        aliases: course.aliases,
        description: course.description,
        parentId: parent.id,
      },
      select: { id: true, name: true, nameKey: true, slug: true, parentId: true },
    });
    byNameKey.set(key, created);
    bySlug.add(slug);
    createdCourses++;
  }

  console.log(
    JSON.stringify({
      createdCategories,
      createdCourses,
      totalCourses: byNameKey.size,
    }),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
