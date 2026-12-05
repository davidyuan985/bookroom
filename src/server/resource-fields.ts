import { MaterialType, AnswerStatus, ResourceKind } from "@prisma/client";
import { z } from "zod";
import { id, optionalText, tags, textField } from "./http";
import { audienceIdsSchema, visibilitySchema } from "./visibility";
export const resourceMetadata = z.object({
  title: textField(240).optional(),
  kind: z.enum(ResourceKind).optional(),
  courseId: id.nullish(),
  author: optionalText(240).optional(),
  source: optionalText(2000).optional(),
  description: optionalText(10000).optional(),
  tags: tags.optional(),
  materialType: z.enum(MaterialType).optional(),
  term: optionalText(100).optional(),
  teacher: optionalText(160).optional(),
  examYear: z.number().int().min(1900).max(2200).nullable().optional(),
  examType: optionalText(160).optional(),
  answerStatus: z.enum(AnswerStatus).optional(),
  scope: optionalText(4000).optional(),
  usageAdvice: optionalText(4000).optional(),
  visibility: visibilitySchema.optional(),
  audienceIds: audienceIdsSchema.optional(),
});
export const assetSelect = {
  id: true,
  resourceId: true,
  format: true,
  fileSize: true,
  order: true,
  fileName: true,
  complete: true,
} as const;
export const jobSelect = {
  id: true,
  status: true,
  attempts: true,
  error: true,
  createdAt: true,
  updatedAt: true,
} as const;
export const isImage = (format: string) =>
  ["jpg", "png", "webp"].includes(format);
export function dayStart() {
  const now = new Date(Date.now() + 8 * 3600000);
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      8 * 3600000,
  );
}
