import { db } from "../src/server/db";
import { runWorkerOnce } from "../src/server/ai";
import { contentPolicy } from "../src/server/content-policy";
let stopping = !contentPolicy().cloudProcessing;
if (stopping) console.log("本地维护模式：云端整理 worker 不需要启动。");
process.on("SIGTERM", () => {
  stopping = true;
});
process.on("SIGINT", () => {
  stopping = true;
});
while (!stopping) {
  try {
    if (!(await runWorkerOnce()))
      await new Promise((resolve) => setTimeout(resolve, 1500));
  } catch {
    console.error("Arrangement worker temporarily unavailable");
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
}
await db.$disconnect();
