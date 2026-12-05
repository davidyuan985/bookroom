import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { stringArray } from "../lib/normalization";
import type { ScopedVisibility } from "../lib/models";
import type { Member } from "./auth";

export const SCOPED_VISIBILITIES = [
  "MEMBERS",
  "PRIVATE",
  "ALLOWLIST",
  "DENYLIST",
] as const satisfies readonly ScopedVisibility[];

export const visibilitySchema = z.enum(SCOPED_VISIBILITIES);

export const audienceIdsSchema = z.array(z.string().uuid()).max(200);

export interface ScopedAccessItem {
  visibility?: string | null;
  audienceIds?: Prisma.JsonValue | string[] | null;
  authorId?: string | null;
  uploadedById?: string | null;
  uploaderId?: string | null;
}

export function normalizeVisibility(value: string | null | undefined): ScopedVisibility {
  if (
    value === "PRIVATE" ||
    value === "ALLOWLIST" ||
    value === "DENYLIST" ||
    value === "MEMBERS"
  ) {
    return value;
  }
  return "MEMBERS";
}

export function parseAudienceIds(value: Prisma.JsonValue | string[] | null | undefined): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return Array.from(
      new Set(
        (value as unknown[]).filter(
          (item): item is string => typeof item === "string" && item.length > 0,
        ),
      ),
    );
  }
  return Array.from(new Set(stringArray(value)));
}

export function scopedOwnerId(item: ScopedAccessItem): string | null {
  return item.authorId ?? item.uploadedById ?? item.uploaderId ?? null;
}

export function canAccessScopedItem(
  item: ScopedAccessItem,
  user: Pick<Member, "id" | "role"> | null | undefined,
): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  const ownerId = scopedOwnerId(item);
  if (ownerId && ownerId === user.id) return true;

  const visibility = normalizeVisibility(item.visibility);
  if (visibility === "MEMBERS") return true;
  if (visibility === "PRIVATE") return false;

  const audience = parseAudienceIds(item.audienceIds);
  if (visibility === "ALLOWLIST") return audience.includes(user.id);
  if (visibility === "DENYLIST") return !audience.includes(user.id);
  return true;
}

export function canManageScopedItem(
  item: ScopedAccessItem,
  user: Pick<Member, "id" | "role"> | null | undefined,
): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  const ownerId = scopedOwnerId(item);
  return Boolean(ownerId && ownerId === user.id);
}

export function visibilityToDto(item: ScopedAccessItem) {
  return {
    visibility: normalizeVisibility(item.visibility),
    audienceIds: parseAudienceIds(item.audienceIds),
  };
}
