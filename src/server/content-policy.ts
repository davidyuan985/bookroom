/** Fail closed: cloud parsing and member uploads require explicit legacy opt-in. */
export function contentPolicy() {
  const cloudProcessing = process.env.CONTENT_PROCESSING_MODE === "cloud";
  return {
    mode: cloudProcessing ? "cloud" : "local",
    cloudProcessing,
    memberUploads:
      cloudProcessing || process.env.ENABLE_MEMBER_UPLOADS === "1",
    lightArrange:
      cloudProcessing || process.env.ENABLE_LIGHT_ARRANGE === "1",
  } as const;
}
