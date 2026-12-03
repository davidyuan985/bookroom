-- CreateEnum
CREATE TYPE "MaterialType" AS ENUM ('SLIDES', 'NOTES', 'SUMMARY', 'EXAM', 'EXERCISE', 'LAB', 'OTHER');

-- CreateEnum
CREATE TYPE "AnswerStatus" AS ENUM ('INCLUDED', 'NONE', 'UNKNOWN');

-- AlterEnum
ALTER TYPE "Category" ADD VALUE 'MATERIAL_REQUEST';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FileFormat" ADD VALUE 'jpg';
ALTER TYPE "FileFormat" ADD VALUE 'png';
ALTER TYPE "FileFormat" ADD VALUE 'webp';

-- AlterTable
ALTER TABLE "Comment" ADD COLUMN     "attachedResourceId" UUID;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'OTHER';

-- AlterTable
ALTER TABLE "Resource" ADD COLUMN     "answerStatus" "AnswerStatus" NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN     "examType" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "examYear" INTEGER,
ADD COLUMN     "fileName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "materialType" "MaterialType" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "scope" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "suggestion" JSONB,
ADD COLUMN     "teacher" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "term" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "uploadRequestId" TEXT,
ADD COLUMN     "usageAdvice" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Topic" ADD COLUMN     "requestedType" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "term" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "Asset" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "format" "FileFormat" NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "storageKey" UUID,
    "sha256" TEXT NOT NULL DEFAULT '',
    "complete" BOOLEAN NOT NULL DEFAULT false,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "textCache" JSONB,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Job" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "error" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiAttempt" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "result" JSONB,
    "httpStatus" INTEGER NOT NULL DEFAULT 200,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pack" (
    "id" UUID NOT NULL,
    "courseId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "term" TEXT NOT NULL DEFAULT '',
    "missing" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackItem" (
    "packId" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PackItem_pkey" PRIMARY KEY ("packId","resourceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Asset_storageKey_key" ON "Asset"("storageKey");

-- CreateIndex
CREATE INDEX "Asset_resourceId_order_idx" ON "Asset"("resourceId", "order");

-- CreateIndex
CREATE INDEX "Job_status_leaseUntil_idx" ON "Job"("status", "leaseUntil");

-- CreateIndex
CREATE INDEX "Job_userId_createdAt_idx" ON "Job"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AiAttempt_createdAt_status_idx" ON "AiAttempt"("createdAt", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AiAttempt_userId_requestKey_key" ON "AiAttempt"("userId", "requestKey");

-- CreateIndex
CREATE INDEX "Resource_uploadedById_createdAt_idx" ON "Resource"("uploadedById", "createdAt");

-- AddForeignKey
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_attachedResourceId_fkey" FOREIGN KEY ("attachedResourceId") REFERENCES "Resource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pack" ADD CONSTRAINT "Pack_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pack" ADD CONSTRAINT "Pack_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackItem" ADD CONSTRAINT "PackItem_packId_fkey" FOREIGN KEY ("packId") REFERENCES "Pack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackItem" ADD CONSTRAINT "PackItem_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Backfill immutable legacy file descriptors without changing original resource IDs or keys.
INSERT INTO "Asset" ("id","resourceId","fileName","format","fileSize","order","storageKey","complete")
SELECT gen_random_uuid(), "id", "title" || '.' || "format"::text, "format", "fileSize",0,"assetKey",true FROM "Resource" WHERE "assetKey" IS NOT NULL;
UPDATE "Resource" SET "fileName"="title" || '.' || "format"::text WHERE "fileName"='';
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_size_positive" CHECK ("fileSize">0);
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_order_positive" CHECK ("order">=0);
