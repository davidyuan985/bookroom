import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../src/server/db";
import { buildUserProfiles } from "../src/server/recommendations";

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMain) {
  buildUserProfiles()
    .then((summary) => {
      console.info(JSON.stringify(summary));
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
