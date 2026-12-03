# Stage 2 backend completion report

Verified 2026-11-29 on Windows/Node 24 and local PostgreSQL. No deployment or Linux memory claim is made here. This backend work did not call a real provider; all model integration tests used a loopback fake provider and a separate database. The parent separately manages the user's newly configured real provider and preview worker.

## Delivered

- Additive Prisma migrations preserve existing resource IDs, original private file keys, bookmarks/comments/progress and bearer import routes. Legacy files receive Asset descriptors. New metadata, course aliases, assets, jobs, packs, source request links, persistent AI attempts and durable usage ledger are in place.
- Member upload batch creation, SHA/actual-byte checked streaming, completed-file idempotent retries, image signature/dimension validation, owner/admin draft editing, explicit publish and safe draft removal. Batch `uploadKey` reuses an identical batch; `requestId` references an open MATERIAL_REQUEST and publishes an attached reply/notification. PATCH `assetOrder` supplies every asset ID exactly once.
- Private GET/HEAD/Range asset serving, published-only legacy files and streamed ordered ZIP albums. Upload workspaces/job/suggestion details remain owner/admin only even after publication. Public member detail never exposes internal storage identifiers.
- Paginated metadata search (`page`, `pageSize`, legacy `limit`), original filenames, partial course aliases, course detail, material requests, pack ownership and published-only comment attachments.
- Text extraction for UTF-8 TXT, DOCX, EPUB, PPTX, XLSX and PDF. XLSX shared strings are resolved into row/cell coordinates. No external relationships/content are fetched. Text cache version 2 replaces previously cached extraction.
- Resource-only Q&A: full text-message UTF-8 budget 8192 bytes including system/history, at most two history pairs, Chinese bigram retrieval, source identifier whitelist, 800 max output tokens and disabled thinking on every provider request. Daily per-user 50/global 200 attempts, global two concurrent questions, persistent idempotency (stored success/failure; pending409), provider timeout and invalid response handling.
- Arrangement queue with DB atomic leases, one active worker, maximum two execution attempts, crash lease recovery, validated suggestions and known course IDs. Suggestions never overwrite user metadata or auto-publish. Upload daily20 and arrangement per-user20/global100 reservations survive draft/job deletion; retries and crash recovery reserve on the current Beijing day.
- Image analysis uses private auto-oriented resized JPEG copies without changing originals: arrangement first six images <=1300px; Q&A current image <=1024px (code ceiling two). Each copy <=512KB. Scanned PDFs use at most three initial preview pages for arrangement and the selected current page for Q&A. Server-authored sampling counts/scope accompany suggestions.
- Admin overview `ai` includes configured/model, limits, Beijing dayStart, `usage:{questions,arrangements,uploads,inputTokens,outputTokens}`, `today`, active questions, queue totals and recent jobs. Jobs include flat resourceId/title, status/error/attempts/updatedAt, resource/user and retryAllowed. Secrets and question prompts are excluded.

## Reviewer fixes

- Replaced untrusted ZIP `JSZip.async()` extraction with yauzl lazy enumeration and streamed actual output limits: 2000 entries, 100 selected parts, 2MiB per part and 8MiB total. Forged uncompressed-size archives terminate before unbounded inflation; rejected/partial extraction is disclosed.
- Added durable UsageEvent accounting independent of resource/job deletion; current-day retry/recovery reservation and token totals.
- Unified member/bearer capacity reservation under advisory namespace5; tested concurrently at the 10GiB boundary.
- Normalized `.jpeg` to stored jpg and mapped XLSX shared-string indices to real cell values.

## Database and verification

Applied to the preview database and isolated integration database:

1. 20261129010000_stage2
2. 20261129020000_source_topic
3. 20261129030000_usage_ledger
4. 20261129040000_usage_tokens

No reset/drop was used. Generated Prisma client is current. Restart any preview/worker process still holding the previous client after these migrations.

Latest completed verification:

- `pnpm typecheck`: passed.
- `pnpm test`: 7 files, 26 tests passed.
- `pnpm exec tsx tests/server/run-integration.ts`: 4 files, 36 tests passed in isolated `bookroom_integration_tests`.

The isolated runner only creates/migrates a separate localhost database; it never resets or drops the preview database. It includes the original member/import regression suite and tests private assets, SHA/retry, album ordering/ZIP, request replies/notifications, aliases/pagination, pack ownership, quota deletion bypass, fake model image payloads, Chinese context bounds, stored duplicate failures, timeout, concurrency/daily limits, crash recovery accounting, admin stats and concurrent member/import storage reservations. Existing pg adapter emits a non-failing deprecation warning concerning concurrent queries in a transaction.

## Explicit limits

- Extraction skips source files above32MiB and oversized/unsupported archive parts. At most120000 characters, 2000 per chunk; PDFs at most40 text pages. `truncated` and sampling metadata disclose incomplete coverage. EPUB chapter locations follow deterministic archive filename ordering rather than full reader CFI mapping; spreadsheets expose cached cell values and do not calculate formulas.
- Image/PDF preview model requests were structurally verified against the fake provider. Real model vision availability and answer quality require the parent/user's configured provider verification. Provider failures still count against attempt quotas.
- The worker process must be running for queued arrangement jobs. Launch with `pnpm exec tsx scripts/worker.ts` after migrations/client generation. Text/manual publishing works independently of provider configuration.

## Real-provider shape regression follow-up

The parent supplied a minimal real-provider response with `examYear:""` and a single string `evidence`. The system prompt now specifies exact field types with a full JSON example (`examYear:null` when unknown and `evidence:string[]`). The server normalizes only these observed equivalent empty/singleton representations, then applies the same strict field whitelist, bounds, enums and UUID checks. Arbitrary year strings, evidence objects/oversized strings and additional keys remain invalid. No real model call was made by the backend agent for this fix.

Follow-up verification: all27 unit tests passed;9 fake-provider worker/Q&A integration tests passed in the isolated database; typecheck passed. This change requires no migration.
