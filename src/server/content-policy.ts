/** Fail closed: cloud parsing and member uploads require explicit legacy opt-in. */
export function contentPolicy() {
  const cloudProcessing = process.env.CONTENT_PROCESSING_MODE === "cloud";
  return {
    mode: cloudProcessing ? "cloud" : "local",
    cloudProcessing,
    memberUploads: cloudProcessing,
  } as const;
}
