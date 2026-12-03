# 书房社区 v1

## Confirmed plan

Invite-only community for cross-major classmates; shared courses; reading/discussion/check-ins/daily quotes. Resources are existing articles, books, and learning files imported by an external agent. No creative-writing editor, no built-in AI. PDF/EPUB/TXT browser readers with per-user saved progress. Office download-only. Linux 2 CPU/2GB RAM/40GB SSD. Next.js/TypeScript/PostgreSQL/Prisma, Docker Compose, Caddy. Private filesystem assets, 200MiB file maximum (TXT 10MiB), 10GiB global quota, reject imports below 5GiB free disk.

## Tasks

- [x] 1. Accounts, invitation registration, roles, shell.
- [x] 2. Resources, course directory, private files, idempotent import API and CLI.
- [x] 3. Library, details, readers, bookmarks, reading progress.
- [x] 4. Topics, threaded replies, mentions, notifications, reports, course follows.
- [x] 5. Beijing-date check-ins, quote scheduling, profile, feed, administration.
- [ ] 6. Docker deployment, backup/restore, maintenance, integration/browser verification.

## Integration contract

Browser uses a single JSON API `GET/POST/PATCH/DELETE /api/[...path]`, success returns the entity or `{items: [...]}`, errors `{error: string}` with appropriate status. Credentials are HTTP-only sessions; same-origin mutations required. GET /api/me returns `{user}` or 401. API implementation in src/server; UI uses fetch and does not access DB. Backend owns prisma/, src/server/, src/app/api/, tests/server/ and tests/unit/security.test.ts. Root owns frontend, CLI, deployment and docs. Exact DTOs in docs/api-contract.md.

## Decisions and progress

- Empty non-git directory initialized on feat/bookroom-v1; no pre-existing code to isolate or preserve.
- Self-hosted deployment is explicit user preference; no Sites registration or publication.
- Initial plan is this conversation plus this file; deployment requires the user's SSH/domain details, which have not been supplied. Prepare deployable artifacts and verify locally.

- Stage 6: deployment artifacts and local tests complete; actual Linux deployment and full backup restore await server access. See docs/verification.md.
