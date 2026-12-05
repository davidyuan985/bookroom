ALTER TABLE "Course" ADD COLUMN "iconKey" TEXT NOT NULL DEFAULT 'book';
ALTER TABLE "Course" ADD COLUMN "parentId" TEXT REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Course_parentId_idx" ON "Course"("parentId");
