# 1GB SQLite implementation ledger

Approved scope: <=10 simultaneous classmates, retain Next.js single process, migrate PostgreSQL to SQLite with Prisma, no new screenshot feature. Browser/local machine owns document processing; local maintenance mode remains default. Preserve all real data and file IDs. Keep original PostgreSQL untouched for rollback before new writes.

## Work and ownership

- Root: dependencies, Prisma schema/new SQLite migration directory, db/transaction queue, PostgreSQL export + SQLite import/verification, server compatibility/search/DTOs, auth/question/ZIP bounds, integration/unit tests and local preview cutover.
- Admin task: src/server/admin.ts, src/server/ai-overview.ts, src/server/http.ts list bounds only, src/components/admin.tsx, targeted admin tests. Fetch active tab only, page20/max50, numeric token aggregates without loading answer JSON. Coordinate DTO additions with root.
- Deploy task: compose.yaml, Dockerfile, deploy/, scripts/backup.ts, .env.example, docs/deployment.md, README.md. SQLite database path /database/bookroom.sqlite in sqlite_database volume; resources remain /data in original resources volume. App448MiB heap224MiB, Caddy48MiB, no running PG/worker. Backup SQLite offline checkpoint/close + attachments; do not delete old volumes. Root provides minimal GET /healthz ->204/503.

## Database interface

Prisma remains @prisma/client using SQLite better-sqlite3 adapter. JSON arrays for Course.aliases, Resource.tags, Pack.missing; API DTO string[] unchanged. Name uniqueness via Course.nameKey. PostgreSQL histories retained, new prisma/sqlite-migrations directory for SQLite. Mutations use `writeTransaction(work)`; `lock` asserts the transaction belongs to that queue. Readonly stats use Promise.all. A separate bounded SQL queue prevents outside reads from observing uncommitted changes on the adapter's single connection. No network/file transfer/password work held in transactions. Queue20 writers/128 SQL operations, busy ->503 Retry-After2. Default lists20/max50; uploads and packs have page controls too.

## Checklist

- [x] Preserve source/env snapshot + read-only source DB export, establish additive SQLite schema/migrations and bounded single writer.
- [x] Migrate DTO/search/locks and run SQLite regressions; preserve auth/quota/idempotency.
- [x] Admin tab pagination + aggregate-only usage reads.
- [x] Deployment/backup + health and concurrency limits.
- [x] Migrate local real data, verify all fields/relations/counts and asset hashes before changing .env. Keep original PG data/credentials privately.
- [x] Full type/unit/integration/browser/build checks; Linux1GB RSS/OOM test only if available, otherwise explicitly pending.

Ruling: work in the existing task feature checkout. The repository has no commits and all current source is staged/unstaged initial work, so a linked worktree cannot preserve this state without committing it. Preserve an ignored local source snapshot instead; do not stage or commit unrelated initial work.

Verification: source PG untouched; read-only export/import verified22tables566rows102file hashes, local config now SQLite, source PG stopped. Unit36/integration49/backup8 pass; standalone SQLite+sharp probes pass. Final production browser run follows last course pagination change. Actual Linux/Docker1GB RSS/OOM and SSH roundtrip remain pending, no claim of capacity acceptance.
