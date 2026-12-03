-- CreateTable
CREATE TABLE "UsageEvent" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "subjectId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UsageEvent_userId_purpose_createdAt_idx" ON "UsageEvent"("userId", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "UsageEvent_purpose_createdAt_idx" ON "UsageEvent"("purpose", "createdAt");
-- Usage survives resource/job/user deletion, preserving the day-of-attempt quota history.
INSERT INTO "UsageEvent" ("id","userId","purpose","subjectId","createdAt")
 SELECT gen_random_uuid(),"uploadedById",'UPLOAD',"id","createdAt" FROM "Resource" WHERE "uploadRequestId" IS NOT NULL;
INSERT INTO "UsageEvent" ("id","userId","purpose","subjectId","createdAt")
 SELECT gen_random_uuid(),j."userId",'ARRANGE',j."id",j."createdAt" FROM "Job" j CROSS JOIN LATERAL generate_series(1,greatest(1,j."attempts"));
