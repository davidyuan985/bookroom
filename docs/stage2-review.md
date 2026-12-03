# Stage 2 review

Read-only snapshot, 2026-11-29. No real provider requests or real-data mutations. Findings were sent to the implementing agents before this report; line numbers refer to the reviewed snapshot and may move.

## Findings

1. **P1 — Enforce the archive bound against actual decompressed bytes.** `src/server/extraction.ts:76-84` checks attacker-controlled ZIP `uncompressedSize`, then calls `file.async("string")`. JSZip detects a forged size only after inflating the complete entry. An in-memory 12,468-byte forged DOCX declaring one byte emitted 12,582,923 bytes before JSZip rejected it. A small uploaded archive can therefore exhaust the 2 GiB server through text extraction, ask, or arrangement. The same trust pattern is present in `src/components/document-readers.tsx:22-27`. Abort decompression as soon as actual output crosses the limit, and bound archive entry count before broad processing; add a forged-size regression fixture.

2. **P2 — Keep quota accounting after draft deletion and charge arrangement retries on the execution day.** `src/server/ai.ts:477-488` counts `Job.createdAt`, but retries reuse the job and worker claims at `525-530` make no daily reservation. More seriously, draft deletion at `src/server/uploads.ts:352` cascades the Job relation (`prisma/schema.prisma:355-356`), erasing both global and per-user quota history. A member can arrange drafts, delete them, and repeat without a daily ceiling. Upload/day counting at `src/server/uploads.ts:180-188` is erased in the same way. Use durable daily attempt/counter records independent of resource/job deletion, and atomically reserve before each provider attempt.

3. **P2 — Share one storage-capacity reservation lock with imports.** Member batch creation locks namespace 8 at `src/server/uploads.ts:132`; bearer import PUT locks namespace 5 at `src/server/imports.ts:190-211`. Both calculate capacity and add reservations, so simultaneous operations can each consume the same remaining quota/free-space margin. Use the same global capacity lock for every reservation writer; exercise one member reservation concurrently with one import reservation near the quota.

4. **P2 — Normalize `.jpeg` to the stored `jpg` format.** `src/server/storage-rules.ts:19-21` accepts only the exact `jpg` extension, while the upload UI explicitly permits `.jpeg`. Common camera files fail at upload creation. The existing `tests/unit/stage2-storage.test.ts:6` already fails on this case.

5. **P2 — Resolve XLSX shared-string references before creating source chunks.** `src/server/extraction.ts:86-103` flattens sharedStrings and worksheets independently. A valid sheet with A1 shared-string index 1 / score 95 and A2 index 0 / score 60 becomes separate chunks `张三 李四` and `1 95 0 60`, marked `truncated:false`; names are no longer linked to scores and the indices become apparent data. Resolve `t="s"` cells against sharedStrings and preserve row/cell coordinates in the extracted evidence. Verify a sheet whose shared-string order differs from its row order.

6. **P2 — Display deterministic analysis sampling disclosures.** `src/components/uploads.tsx:707-723` filters suggestion fields to a list that omits `pdfSampling`, `extractionTruncated`, and `imageAnalysis`. The worker supplies reliable sampled/total counts, but users reviewing a 7–20-image album or sampled scanned PDF never see them. Render these server-authored counts/scopes explicitly rather than relying on the model's optional `scope` wording.

## Checks

- Reviewed upload/draft/asset authorization, streaming/Range handling, AI reservation/idempotency/context/citations, worker leases, extraction, assistant, and DOCX/image readers against `docs/stage2-contract.md`.
- Ran four existing Stage 2 unit files: 3 passed, 1 failed; 8 tests passed, `.jpeg` normalization test failed.
- Confirmed forged ZIP metadata bypass and XLSX shared-string corruption using small in-memory reproductions only.
- Ask context includes system/history in its byte budget; provider requests set `max_tokens:800` and disabled thinking. Draft assets/text require owner/admin; legacy file serving remains published-only. No additional authorization defect confirmed in those paths.
- No Docker/Linux deployment claim or live DeepSeek validation was made.
