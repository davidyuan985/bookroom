import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

async function main() {
  const databaseDir = path.resolve(".local/postgres");
  const postgres = new EmbeddedPostgres({
    databaseDir,
    user: "bookroom",
    password: process.env.LOCAL_DB_PASSWORD || "bookroom_local",
    port: 54329,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: [
      "-h",
      "127.0.0.1",
      "-c",
      "shared_buffers=64MB",
      "-c",
      "max_connections=20",
    ],
    onLog: () => {},
    onError: (m) => console.error(String(m)),
  });
  if (!existsSync(path.join(databaseDir, "PG_VERSION")))
    await postgres.initialise();
  await postgres.start();
  const client = postgres.getPgClient();
  await client.connect();
  if (
    !(
      await client.query("SELECT 1 FROM pg_database WHERE datname = 'bookroom'")
    ).rowCount
  )
    await client.query("CREATE DATABASE bookroom");
  await client.end();
  console.log(
    "Local PostgreSQL ready on 127.0.0.1:54329 (database bookroom). Ctrl+C stops it.",
  );
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await postgres.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  await new Promise(() => {});
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
