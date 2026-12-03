import { z } from "zod";
export const textCacheVersion = 2;
export const preparedTextSchema = z
  .object({
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .transform((s) => s.toLowerCase()),
    chunks: z
      .array(
        z
          .object({
            locator: z.string().trim().min(1).max(200),
            text: z.string().min(1).max(2000),
          })
          .strict(),
      )
      .max(60),
    truncated: z.boolean(),
  })
  .strict();
export type PreparedText = z.infer<typeof preparedTextSchema>;
