import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const execute = promisify(execFile);
const bash =
  process.env.BOOKROOM_TEST_SH ||
  (process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash");
const mock = `
docker() {
  printf '%s\\n' "$*" >> docker.log
  case "$*" in
    'compose ps --services --status running')
      if [ "$TEST_RUNNING" = 1 ]; then printf 'app\\n'; fi ;;
    *'deploy/sqlite-backup.mjs export')
      printf 'mock-binary-archive'
      return "$TEST_FAILURE" ;;
  esac
}
export -f docker
bash deploy/export-backup.sh
`;

for (const running of [0, 1])
  for (const failure of [0, 1]) {
    test(`offline export preserves app state (running=${running}, failure=${failure})`, async (t) => {
      const dir = await mkdtemp(path.join(tmpdir(), "bookroom-offline-test-"));
      t.after(() => rm(dir, { recursive: true, force: true }));
      await mkdir(path.join(dir, "deploy"));
      for (const script of ["offline-common.sh", "export-backup.sh"])
        await copyFile(
          new URL(script, import.meta.url),
          path.join(dir, "deploy", script),
        );
      let result;
      try {
        result = await execute(bash, ["-c", mock], {
          cwd: dir,
          env: {
            ...process.env,
            TEST_RUNNING: String(running),
            TEST_FAILURE: String(failure),
          },
        });
      } catch (error) {
        result = error;
      }
      assert.equal(result.code || 0, failure);
      assert.equal(result.stdout, "mock-binary-archive");
      const calls = await readFile(path.join(dir, "docker.log"), "utf8");
      assert.equal(
        calls.includes("compose stop --timeout 30 app"),
        running === 1,
      );
      assert.equal(calls.includes("compose start app"), running === 1);
      assert.ok(
        calls.includes(
          "compose run --rm -T --no-deps --entrypoint node tools deploy/sqlite-backup.mjs export",
        ),
      );
      await assert.rejects(
        stat(path.join(dir, ".backups/sqlite-maintenance.lock")),
        { code: "ENOENT" },
      );
    });
  }
