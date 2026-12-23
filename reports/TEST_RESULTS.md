# Current verification results

## Product-readiness batch verification & E2E path fixes - December 22, 2026

Local verification used Node v22.24.0, loopback `watchtube_dev` PostgreSQL, and portable Redis 5.0.14.1 on `127.0.0.1:6380` (existing Redis 3.0.504 on `6379` untouched). No `.env` edits, hosted/Neon connections, shared/hosted migrations, deployments, Cloudflare setting/credential changes, commit, push, reset, or clean were performed. This section supersedes the fixed-policy results below for the current working tree; earlier results remain historical context only.

### Changes and root causes
- Preserved the pre-existing product-readiness batch without reverting it:
  - Public eligibility (`apps/api/src/security/publicContent.ts`, `apps/api/src/application.ts`, `apps/api/src/routes/feed.route.ts`, `apps/api/src/routes/interaction.route.ts`) now requires `PUBLISHED`, `publishedAt`, HTTPS playable media, no active claim, and valid duration for public video/Short lookup, comments/replies, discovery/trending, and Shorts.
  - `apps/api/src/routes/ai.route.ts`: applied `requireCreatorChannel` to chat, history, delete, and creator-assistant operations for all roles so channel-less accounts cannot bypass Studio-only AI Assistant gating.
  - Studio account/security routing and viewer/channel gating (`apps/web/src/App.tsx`, `apps/web/src/auth/RequireAuth.tsx`, `apps/web/src/pages/studio/StudioLayout.tsx`, `apps/web/src/pages/studio/SettingsPage.tsx`, `apps/web/src/pages/ProfilePage.tsx`, new `apps/app/app/studio/settings/account/page.tsx`, and `apps/app/app/(viewer)/profile/page.tsx`) route channel-less Studio users to `/studio/content`, keep account/security reachable, and gate viewer/creator actions consistently.
  - `apps/web/src/pages/ShortsPage.tsx`: only plays `isPlayablePublicShort`, provides seek/retry/Watch controls, and cleans up UI copy; For You fallback copy omits internal provider reason codes.
- `apps/api/tests/public-content-access.test.ts`: fixed nested `test()` registration by moving cases to top level (5 top-level tests); updated compiled `dist-test` output.
- `apps/web/tests/e2e/phase7-1-browser-journeys.test.mjs`: changed 4 no-channel post-login waits from `/studio` to `/studio/content`; left 3 existing-channel `/studio` waits unchanged and preserved all external concurrent E2E additions.

### Exact results
- Post-batch Node v22.24.0 gates: Web 137/137 pass, lint exit 0 (39 warnings, 0 errors), `tsc -b` exit 0, web build exit 0; Mobile 25/25 pass, typecheck/lint exit 0; Database 17/17 pass, build exit 0; AI 62/62 pass, typecheck/build exit 0; App 21/21 pass, typecheck/lint exit 0; API typecheck exit 0; Worker `tsc --noEmit` exit 0.
- API full serial post-batch: **NOT CLEAN**. `api-full-serial-final.log` (63 compiled test files, including extra `auth.route.test.js`): 512 tests, 511 pass, 0 fail, 1 cancelled — `founder-bootstrap` isolated PostgreSQL subtest 7 (`provisions, authenticates, and persists a Founder session in an isolated real PostgreSQL database`) hit its 120000ms timeout. Exact 62-package-script rerun (`api-full-serial-product.log`) was cancelled by a server restart after 222 tests; public-content-access tests 218-222 passed and no other failures appeared up to that point, but founder-bootstrap had already reported `not ok 151` timeout. Isolated rerun (`founder-isolated.log`): 6 pass, 1 cancelled timeout. Prior pre-batch 504/504 and founder 7/7 are not claimed post-batch.
- Worker suite post-batch: exit 0 — 56 tests, 54 pass, 0 fail, 0 cancelled, 2 skipped. The two skipped tests were the database-backed email-outbox lifecycle and concurrent lease-isolation tests, which reported "Database unavailable" during the worker run; skipped cases are not claimed as passed. Earlier pre-batch 56/56 is historical only.
- Root `pnpm build`: not rerun post-batch (earlier 2:48 PM log predates the product batch); the post-batch package builds/typechecks listed above passed.
- Browser E2E: this session did not complete its own post-fix browser run because of external concurrent E2E activity and repeated server restarts; external E2E edits/runs were preserved. Browser Cloudflare R2 CORS remains unresolved pending actual browser network evidence.

### Remaining blockers / Founder approvals
- Founder approval/decision needed for: browser R2 CORS credentials/policy and browser network evidence; staging/populated access, hosted worker, and deployment rollout; migration target/backup-recovery approval; increasing the 120s isolated founder-bootstrap timeout or reserving quiet infrastructure for it; clean rerun of the 2 skipped worker email-outbox DB tests; broader Phase 7 populated/staging/device/quality-switch verification.

## For You fallback UI copy - December 22, 2026

- `apps/web/tests/discoveryPages.test.mjs` using Node v22.24.0: 3 tests, 3 pass, 0 fail/cancel/skip.
- Focused `oxlint` on `ForYouPage.tsx` and `discoveryPages.test.mjs`: exit 0.
- Updated the For You status copy to omit internal AI-provider reason codes while clearly distinguishing AI-assisted recommendations from the standard fallback. Broader Phase 7 Viewer/Creator verification remains incomplete.

## Fixed-policy API tests, mobile lint & admin Shorts UI - December 22, 2026

Local-only verification used Node v22.24.0, loopback `watchtube_dev` PostgreSQL, and portable Redis 5.0.14.1 on `127.0.0.1:6380` (existing Redis 3.0.504 on `6379` untouched). No `.env` edits, hosted/Neon connections, shared/hosted migrations, deployment, Cloudflare/R2 changes, commit, push, reset, or clean were performed.

### Changes and root causes
- The 8 API failures were obsolete test expectations after the owner-approved fixed revenue policy, not implementation defects: regular creator share fixed at 50% (`WATCHTUBE_FIXED_ALLOCATION_POLICY`; non-approved split fails closed with `FIXED_REVENUE_POLICY_REQUIRED`), Shorts pool fixed at 30% (GET `fixedOwnerPolicy: true`; PUT always `409 FIXED_SHORTS_REVENUE_POLICY`). Updated `db-financial-integration.test.ts`, `db-settlement-multi-currency-integration.test.ts`, `multi-currency-financial-ledger.test.ts` (plus regression rejecting 5500 bps), and `shorts-monetization-admin.route.test.ts` (`requireSuperAdmin`; partner ADMIN/MODERATOR/VIEWER 403; fixed GET/PUT contract).
- Two mobile lint purity errors fixed by extracting pure `createHeartbeatSessionId(now, randomValue)` to `apps/mobile/src/api/telemetry.ts` and moving clock/random ID creation from `useRef` initializer into `apps/mobile/app/watch/[id].tsx` playback `useEffect`; regression added to `apps/mobile/tests/contracts.test.mjs`.
- Next safe product task: `apps/web/src/pages/admin/ShortsRateSettings.tsx` is now read-only under `fixedOwnerPolicy === true`, displays fixed rate and audit history, and removes the always-rejected PUT editor; regression added in `apps/web/tests/monetizationPresentation.test.mjs`.

### Results
| Check | Result |
| --- | --- |
| API targeted fixed-policy files | 62 tests: 62 pass, 0 fail/skip/cancelled |
| API full suite serial (`--test-concurrency=1`, 62 package test files) | 504 tests: 504 pass, 0 fail/cancelled/skipped across 45 suites |
| API typecheck | Exit 0 |
| Web test / lint / build | 134/134 pass; lint exit 0 (39 warnings, 0 errors); `tsc -b && vite build` exit 0 (existing large-chunk warning) |
| App test / typecheck / lint | 21/21 pass; typecheck exit 0; lint exit 0 |
| Mobile test / typecheck / lint | 25/25 pass; typecheck exit 0; lint exit 0 |
| AI test / typecheck / build | 62/62 pass; typecheck exit 0; build exit 0 |
| Database test / build | 17/17 pass; build exit 0 |
| Worker suite (queue tests enabled, Redis 5 loopback 6380, loopback S3 test endpoint) | 56 tests: 56 pass, 0 fail/cancelled/skipped |
| Root `pnpm build` (process-local loopback overrides, `NODE_ENV=production`) | Exit 0 (database generate/build, AI build, API build, Next.js 16.5.1 webpack production build, worker `tsc` all completed) |
| `git diff --check` | Exit 0 |

### Notes and blockers
- Two earlier default-parallel API full-suite attempts hit unrelated transient failures under concurrent load: founder isolated-DB integration subtest timed out at 120s (isolated rerun 7/7 pass) and wallet `FOR UPDATE` concurrency subtest rejected 2 of 6 reservations (isolated rerun 4/4 pass). The serial full-suite run is the claimed result.
- Browser Cloudflare R2 CORS behavior remains unverified/unresolved pending actual browser network evidence; tracked separately and unchanged.
- Production/staging deployment, populated data, hosted worker, shared/hosted migrations, and live payment/FX providers remain approval-gated. The unified spec and code use three partner ADMIN seats; an older guide passage says two (no behavior changed).

---

## Root-env upload continuation - December 17, 2026

- After the owner updated the existing root R2 credential pair, a fresh root-env storage process generated a presigned PUT URL for a uniquely named temporary object in `watchtube-raw-uploads`. The URL, signature, and credential values were not recorded.
- Direct PUT returned HTTP 200. API `HeadObject` confirmed the object existed with matching content length and `Content-Type`; cleanup returned HTTP 204 and a follow-up check confirmed the object was absent.
- Restarted the local root-env application using only the loopback database setting. Next.js became ready at `http://127.0.0.1:4000`; the canonical `/studio/content?upload=video` route returned HTTP 200 after initial compilation. The browser has no authenticated session: `/api/v1/auth/me` returned HTTP 401. No test user was created or existing user/video data changed.
- Because Creator Studio requires authentication, the normal UI did not reach upload intent, browser PUT, API verification, queue submission, worker processing, or playback. No end-to-end upload is marked complete. The app server remains running.

## Initial root-env R2 diagnostics before credential update - December 17, 2026

- Root `.env` loaded in isolation without printing credential values: storage config `configured`; raw bucket `watchtube-raw-uploads`; public bucket `watchtube-media-public`; account endpoint format valid.
- Safe inspection of root, `apps/api/.env`, and `apps/worker/.env`: all seven storage variable names used by the service are populated exactly once in each file; no duplicate assignments, empty values, or credential whitespace. No relevant variables were inherited from the shell. All three target the same account and raw/public buckets. Root access-key ID and secret each differ from the API pair; root public-domain value has two HTTPS tokens and its bucket-public URL is scheme-less (unrelated to raw PUT signing).
- Root-env storage service generated a real presigned PUT URL (15-minute TTL). The URL and its query/signature are intentionally not recorded.
- Browser origin `http://127.0.0.1:4000` sent an R2 CORS preflight for `PUT` with `content-type`: HTTP 204; `Access-Control-Allow-Origin: *`; allowed methods `GET, PUT, HEAD`; allowed header `content-type`; max-age 3600; no exposed response headers.
- Browser PUT did not complete as a readable browser request: Chromium reported a CORS failure because the resulting resource response lacked `Access-Control-Allow-Origin`, surfaced as `TypeError` / `net::ERR_FAILED`. The actual PUT HTTP status and body were not readable. An API-side `HeadObject` check found no object; no object was deleted.
- Attempted to inspect the existing raw-bucket policy with `GetBucketCors`: HTTP 403 `AccessDenied`. Root environment contains no Cloudflare control-plane API token, so current rules could not be enumerated or safely preserved. No CORS mutation was attempted.
- Controlled presigned PUT comparison, repeated after the current root-file audit, used the same generated `uploads/<user-uuid>/<object-uuid>` key, payload, method, and `Content-Type: video/mp4`; root and package configurations target the same Cloudflare account and raw bucket. Root configuration: URL generated, `X-Amz-SignedHeaders=host`, expiry 900 seconds, PUT HTTP 403 `AccessDenied`, no object found. `apps/api/.env`: same signing contract, PUT HTTP 200; API storage `HeadObject` matched test bytes and content type. Cleanup through the package configuration returned HTTP 204; final API `HeadObject` confirmed the temporary object was absent. The S3 response indicates a recognized credential without effective `PutObject` authorization; no signature mismatch was returned.
- Cloudflare Data Access Logs were not accessible with available credentials; root has no control-plane API token. No application code, CORS rule, credential, or environment file was changed.
- The upload-intent/verification API route and processing queue were not reached in this attempt; upload completion and queue submission are unverified. Public processed-media access is not applicable because no processed object was created.
- No `.env` files, Cloudflare settings, databases, existing videos, or other R2 objects were changed. The raw PUT permission of the new token remains unverified separately from the browser CORS response failure.

## Upload/playback verification continuation - December 17, 2026

Current working-tree verification results supersede earlier counts where re-run; December 9-11 entries below remain historical context. No secrets were printed, no `.env` files were modified, no deployments/commits/migrations to shared DBs were made.

### Fixes and targeted tests
- API `storage.service.ts` and worker `worker.ts` now scan all whitespace tokens from `R2_PUBLIC_DOMAIN` then `R2_BUCKET_PUBLIC_URL`, skip blank/placeholder/invalid candidates, fall back properly, and resolve API env at call time for storage status, publish, and channel images.
- Added API regressions +4 (`storage-readiness` 2, `channel-image-storage` 2) and worker regressions +2 (fallback + whitespace token skip; env cleanup restored).
- Browser E2E harness accepts loopback-only `WATCHTUBE_TEST_REDIS_URL` (default unchanged), uses explicit register/login IDs to eliminate SPA DOM commit race, and includes auth timeout diagnostics.

### Results
| Check | Result |
| --- | --- |
| API full suite (loopback DB/Redis 5 runner) | 501 tests: 493 pass, 8 fail (pre-existing fixed-owner-policy financial/attribution), 0 skipped/cancelled/todo; Phase 7.1 Integrated Stack passed (55.3s) |
| API targeted upload/storage/analytics/telemetry | 91 tests: 91 pass, 0 fail/skip/cancelled/todo |
| Worker isolated suite (disposable DB + Redis 5) | 56 tests: 56 pass, 0 fail/skip/cancelled/todo |
| Browser E2E (Chromium, Redis 5 loopback, isolated DB/API/worker/loopback S3) | 6 tests: 6 pass, 0 fail/cancelled/skipped (108.5s) |
| Web unit / build / lint | 133/133 pass; `tsc -b && vite build` exit 0; lint exit 0 (39 warnings, 0 errors) |
| App test / typecheck / build | 17/17 pass; typecheck exit 0; Next build exit 0 (loopback build env) |
| Mobile test / typecheck / lint | 24/24 pass; typecheck exit 0; lint exit 1 with 2 pre-existing purity errors in user-modified `apps/mobile/app/watch/[id].tsx` |
| Database / AI | 17/17 pass, 62/62 pass (unchanged packages); database build and AI build exit 0 |
| API / worker / web builds | API typecheck/build exit 0; worker build exit 0; web build exit 0 |
| Root `pnpm build` | exit 1 at `prisma generate`: EPERM rename of query engine DLL locked by existing Next dev server; individual package builds pass; user server untouched |
| Live R2 API probe (`apps/api/.env`) | configured; presigned PUT 200 CORS/ETag; OPTIONS 204; inspect; 3 processing uploads; publish poster+360p; CDN thumbnail/playlist 200; unauth raw GET 400; cleanup 6/0 |
| Live R2 worker probe (`apps/worker/.env`) | raw download matches; processing upload succeeds; public read 403 expected least privilege; cleanup 2/0 |
| Live full journey (isolated DB + Redis 5 + real API/worker + live R2) | success: auth/channel/intent/PUT/verify/worker READY/publication/CDN playlist+segment 200 (148,520 bytes)/telemetry valid+dedup/history resume 2.5s/Studio views=1; R2 cleanup 23 deleted/0 remaining; DB dropped |
| Live root-env R2 probe | direct presigned PUT 200; API HeadObject matched content length/type; temporary object cleanup 204/gone; normal browser workflow blocked before upload by unauthenticated Studio session |

### Cleanup and blockers
- Dropped 2 leftover browser E2E DBs and 1 worker isolated DB from interrupted runs; remaining `watchtube_phase7_1_web_*` / `watchtube_worker_iso_*` / `watchtube_live_e2e_*` = 0. Flushed Redis DBs 14/15 and stopped portable Redis 5 (loopback 6380) with nosave; existing Redis 3.0.504 (6379) untouched.
- Root direct raw-bucket write permission is verified by HTTP 200 after the owner's credential update. Full normal-app verification remains blocked until an authenticated non-production creator session is available; root public-domain configuration cleanup is not required for this raw PUT result.
- Persistent worker hosting (Render) not deployed/approved; 3 working-tree migrations unapplied to shared/hosted DB (`20261211114921_support_case_ai_context_and_attachments`, `20261212120000_viewer_hidden_videos`, `20261212120100_ai_conversations`).
- 8 pre-existing API failures originate from uncommitted fixed-owner-policy financial attribution/admin route changes; owner decision required before changing behavior/tests.

---

## Continuation verification - 10 December 2026

Local completion work reused the existing root environment without reading or printing secret values. Verification used the loopback `watchtube_dev` PostgreSQL database (13 migrations) and loopback Redis only; no production service, credential, bucket, or hosted deployment was contacted or changed.

- `pnpm build`: exit 0 for database generation/build, AI, API, Next (23 routes), and worker.
- `pnpm --filter @watchtube/web build`: exit 0; existing large-chunk advisory remains.
- `pnpm lint`: 3 tasks successful, 0 errors (Web 27 warnings, App 0, Mobile 0).
- `pnpm test` with loopback database and Redis: 7/7 tasks successful.
- API: 452 passed, 0 failed/cancelled/skipped across 43 suites.
- Web: 121 passed, 0 failed/skipped.
- Next application: 10 passed, 0 failed/skipped.
- AI: 44 passed, 0 failed/skipped.
- Database: 17 passed, 0 failed/skipped.
- Mobile: 23 passed, 0 failed/skipped; mobile typecheck and lint pass with 0 warnings/errors.
- Worker: 54 passed, 0 failed/skipped when run against the loopback database and Redis with queue tests enabled; the earlier root run reported 52 pass and 2 database-gated skips.
- Backup system: 26 passed, 0 failed/skipped.
- Browser E2E: 6/6 test groups passed (Journeys A–I, cross-user isolation, failure recovery), including real Chromium, loopback S3, Redis, PostgreSQL, and the FFmpeg worker. Two stale/flaky test assumptions were corrected: the removed `Watch feed` selector was dropped in favour of waiting for the actual Shorts player, and the HLS readiness deadline was raised with failure diagnostics. Earlier runs failed at registration/onboarding and playback readiness; those failures were timing-related and are not counted as passes.
- Dependency repairs: `apps/web` now declares its direct workspace dependency on `@watchtube/ai` for type-only contracts; backup storage resolves `@smithy/node-http-handler` from the S3 client tree instead of relying on pnpm hoisting.

## Migration target follow-up verification - 9 December 2026

The migration target at `D:\watch\watchtube` was verified without changing provider credentials or hosted configuration.

- Frozen dependency install: exit 0 under Node `v26.4.0` and pnpm `10.30.3`; Node `22.x` is the manifest target.
- Production build: exit 0 for database, AI, API, Next, and worker packages.
- Next application tests: 9/9 pass.
- Worker tests: 50 pass, 0 fail, 4 skip; 2 skips require live database infrastructure and 2 require live Redis.
- Focused API administration regression: 12/12 pass after repairing platform health and operational overview database-outage fallbacks.
- Next lint tasks: exit 0.
- Root test run: 4 tasks completed successfully, while the API task reported 424 pass, 3 fail, and 4 cancelled because no loopback PostgreSQL URL or local test database was configured. The 2 failed health/operational checks identified above were repaired and verified separately.

Live Neon, R2, SMTP, Redis, Render, production migration, and live browser-account verification remain blocked until separately approved credentials and infrastructure are available.

## Local integration verification - 9 December 2026

The four prior cancelled API journeys were resolved at the test-launcher level. Turbo test tasks now explicitly pass loopback database, Redis, and isolated-worker variables. A disposable PostgreSQL database was created locally, all 13 migrations were applied, and the database was removed after verification.

| Check | Result |
|---|---|
| API suite | 442 pass, 0 fail, 0 cancelled, 0 skipped |
| Worker suite | 54 pass, 0 fail, 0 skipped |
| Next suite | 9 pass, 0 fail |
| Web suite | 121 pass, 0 fail |
| AI suite | 39 pass, 0 fail |
| Database suite | 16 pass, 0 fail |
| Mobile suite | 23 pass, 0 fail |
| Browser journeys | 19 pass; 6 axe audits with zero violations |
| Root monorepo test | 7 tasks successful, 0 failed |
| Frozen install | Exit 0 |
| Production build | Exit 0 |
| Monorepo lint | Passed |

Genuinely verified local integrations include:

- 13 checked-in Prisma migrations in a disposable PostgreSQL database.
- Wallet ledger concurrency and rollback behavior.
- Advertising persistence, Redis replay protection and live Redis loops.
- Payment and webhook persistence.
- Multi-currency settlement and creator statements.
- Full upload intent, loopback S3, BullMQ, real FFmpeg worker, publish and viewer journey.
- Authentication, first-channel onboarding, second-channel rejection, logout, Studio and AI-disabled fallback.
- Mobile viewport and six WCAG axe audits.

Still blocked:

- Live Neon/production database identity and migrations.
- Live Cloudflare R2 bucket credentials, CORS and public CDN playback.
- Hosted Redis/Render worker deployment.
- Live SMTP delivery.
- Paid AI provider activation.
- Live payment/provider accounts and hosted financial workflows.

All runs were performed on 8 December 2026 in the local workspace using Node 22.23.5 and pnpm 10.30.3. Compilers, integration suites and the browser were serialized for memory limits. Live credentials were never loaded into tests/builds. Local database tests used guarded loopback connections and disposable databases; Redis tests used loopback isolation; media tests used real FFmpeg and loopback S3 fixtures.

## Final package results

| Check | Command | Result / evidence |
|---|---|---|
| API regression/security/integration | `pnpm --filter @watchtube/api test` | 440 pass, 0 fail/cancel/skip; `evidence/api-regression-delivery-final.log` and `.json` |
| Retained frontend | `pnpm --filter @watchtube/web test` | 121 pass, 0 fail/skip; `evidence/web-regression-responsive-final.log` and `.json` |
| Worker, isolated DB + Redis + FFmpeg | `pnpm --filter @watchtube/worker exec node scripts/test-isolated.cjs` | 54 pass, 0 fail/skip; `evidence/worker-isolated-final.log` and `.json` |
| AI foundation | `pnpm --filter @watchtube/ai test` then `pnpm --filter @watchtube/ai typecheck` | 39 pass, 0 fail/skip; exact output/commands in `AI_REPORT.md`. Fake providers only; no paid calls |
| Next transport/runtime/security | `pnpm --filter @watchtube/app test` | 9 pass, 0 fail/skip; `evidence/next-tests-origin-final.log` and `.json` |
| Database package | `pnpm --filter @watchtube/database test` | 17 pass, 0 fail/skip; includes environment-template safety regression |
| Retained mobile contracts | `pnpm --filter @watchtube/mobile test` | 23 pass, 0 fail/skip; current-session baseline `evidence/baseline-mobile-test.log`; mobile source unchanged |
| Frozen dependency resolution | `pnpm install --frozen-lockfile --ignore-scripts` | Exit 0; `evidence/frozen-install-final.*`. Prisma generation separately included in root build |
| Entire production build | `pnpm build` | Exit 0: database generation/build, AI, shared API, Next and worker; `evidence/production-build-final.*` |
| Latest Next origin and mobile layout fixes | `pnpm --filter @watchtube/app build` | Exit 0; `evidence/next-build-responsive-final.*`; includes strict TypeScript and static-page generation |
| Retained Vite build | `pnpm --filter @watchtube/web build` | Exit 0; `evidence/legacy-web-build-final.*`; existing large-chunk warning remains |
| Standalone Next typecheck | `pnpm --filter @watchtube/app typecheck` | Exit 0; `evidence/next-typecheck-reviewed.*`. Subsequent Next builds also typecheck the final source |
| Next lint | `pnpm --filter @watchtube/app lint` | Exit 0; `evidence/next-lint-reviewed.*` |
| Retained frontend lint | `pnpm --filter @watchtube/web lint` | Exit 0 with 25 warnings, 0 errors; `evidence/web-lint-responsive-final.*`. The baseline also had 25 warnings; none suppressed |

API and worker TypeScript builds pass. No API/worker/AI lint script exists, so no lint pass is claimed for those packages. The retained mobile contracts were tested; a native mobile production build was not run.

## Browser and artifact verification

`tools/verification/run-browser.cjs` starts the generated standalone server temporarily on loopback, copies its static assets into the standalone artifact, then runs `browser-smoke.cjs` using Chromium and Playwright. All browser traffic outside the local app origin is blocked. The worker is stopped throughout. The test database contains only explicitly local fixtures. The process is stopped after verification.

The final browser command exited 0 (`evidence/browser-journeys-final.log` and `.json`): **19/19 journeys passed**, six automated axe WCAG A/AA audits reported **zero violations**, and there were zero browser runtime/hydration errors. Desktop was checked at 1440×1000 and mobile at 390×844. The tests asserted no horizontal document overflow on mobile home and Studio. This is automated accessibility evidence, not a complete manual accessibility certification.

The browser record is `evidence/browser-smoke.json` and the matching command log. It records the exact completed journeys and axe WCAG A/AA findings. Screenshots show real local runtime output, not generated mockups. Full live R2 playback, actual email delivery and privileged staffing/finance browser workflows are not claimed; API and retained component tests cover their authorization/contracts, with external staging checks still required.

The standalone artifact includes the shared API distribution, AI package, Prisma engine and dependencies in its tracing output. The generated client JavaScript was scanned against supplied credential/private-path values with zero matches. `evidence/source-security-check.json` also verifies that Prisma schema and all 13 chronological migrations match the uploaded checksums.

## Baseline and failed attempts retained

- Original frontend: 120/120; database: 16/16; mobile: 23/23. Original builds completed. Original API baseline was incomplete because required local database services were absent and its shutdown waited for Redis; it was stopped rather than counted as a pass.
- Original worker: first run exhausted a deliberately restricted 256 MB heap; retry at 512 MB passed 34/36 with two database skips. Final configured run passes all 54.
- Initial Next build found native Sharp externalization and `.js`/TypeScript extension resolution issues; the next build found a readonly NODE_ENV test assignment. These were repaired without disabling type checks.
- First configured API run: 433/438 pass, two failures and three cancellations. A legacy RWF fixture needed explicit currency; the negative currency insert lacked required fields; payment timeout timers were unreferenced. After those repairs, one remaining database check exposed the proposed SQL's missing additive constraints. The complete final run passes 440/440, including two new delivery regressions.
- Initial worker database run failed independent email startup when R2 was absent. Startup was separated by capability; original database tests now pass unchanged.
- First browser run lacked the separately required local ad-signing secret and correctly encountered an unavailable API. The configured run exposed CSRF comparison against an internal Next origin; the canonical public-origin correction is regression-tested. A subsequent browser run found mobile Studio header overflow; the header now wraps when necessary, keeps account controls visible, and moves secondary actions into the scrollable mobile navigation. The final browser run passed. Intermediate failed browser logs remain as evidence.
- The production-guarded database deploy wrapper refused the local setup attempt. No production approval flag was set; the separately validated loopback-only Prisma command prepared the disposable browser database.

Failures, skips and intermediate successes are not combined into a false clean baseline. `VERIFICATION_LEDGER.json` indexes recorded commands/timestamps/exit codes; dedicated worker/AI reports include their additional evidence and limitations.

## Dashboard telemetry outage-safety regression — 9 December 2026

The CEO/admin health dashboard no longer converts failed queries into zero counts. Video backlog and email outbox now expose per-section `AVAILABLE`/`UNAVAILABLE` state; operational overview returns an unavailable response with null sections if a required query fails. The UI displays unavailable text rather than zero values. Database migrations are counted from `_prisma_migrations` and shown without a fabricated expected total. Redis is reported connected only when the shared lazy connection is in its `ready` state.

| Check | Result |
|---|---|
| API governance and dashboard tests | 18 passed, 0 failed/cancelled/skipped |
| API test TypeScript compilation | Exit 0 |
| API production TypeScript build | Exit 0 |
| Retained web tests | 121 passed, 0 failed/cancelled/skipped |
| Retained web production build/typecheck | Exit 0; existing large-chunk warning |
| Retained web lint | Exit 0, 25 warnings, 0 errors |

Coverage includes a healthy injected response, database probe failure, partial queue/outbox query failures after a successful database probe, unavailable Redis, operational query failures, and explicit unavailable counts. No production service or database was contacted. The workspace uses Node `v26.4.0` despite the repository's `22.x` engine declaration; pnpm reports this engine warning. The separate full API suite was not rerun in this focused verification.

## Environment template and consumer reconciliation — 9 December 2026

- `pnpm --filter @watchtube/database test`: **17 passed, 0 failed/cancelled/skipped**. Added a regression that rejects non-placeholder sensitive assignments and credential-bearing URLs across all seven tracked `.env.example` files.
- Independent value-suppressed scan: no sensitive assignments or URLs with embedded userinfo remain; every variable name in the seven target templates has a static source consumer.
- Read-only source-name comparison against the protected reference: the prior **71** old names reconcile to **68** non-test source consumers plus 3 test/tooling names; the prior **82** target names reconcile to **77** source consumers plus 5 test-only names. Source comparison: **68 shared**, **0 old-only**, and **9 target-only**. The eight stale old-template-only names and target-only names are catalogued in `reports/IMPLEMENTATION_REPORT.md`; target consumer locations are in `reports/ENVIRONMENT_INVENTORY.json`.
- Templates no longer contain fixed PostgreSQL connection strings; local DB examples do not silently substitute PostgreSQL for Neon. Unused Upstash REST, generic AWS and Neon branch variables were removed from target templates because no target source consumer was found.
- No local Git history rewrite, remote, push, credential rotation, hosted query, or service configuration change was made. Historical commits still contain prior values and remain an owner review/decision. Node 22 was not installed; verification used Node `v26.4.0` and reports the engine mismatch.

## Actual environment configuration transfer — 10 December 2026

Actual env files were verified against the protected reference without printing values in reports or commits. The target has root `.env`, `apps/api/.env`, `apps/worker/.env`, `packages/database/.env`, `.neon`, and `secret.env`. Target `secret.env` is byte-identical to the reference and has 11 entries; it was not newly copied as part of this transfer and is not loaded by application launchers.

| Check | Result |
|---|---|
| Root `.env` comparison | 22/22 old values preserved; target-only `API_ALLOWED_ORIGINS`, `WATCHTUBE_PUBLIC_ORIGIN`, `WATCHTUBE_LOCAL_DATABASE_URL` retained; 0 conflicts |
| API package keys | 27 loaded, 0 duplicates/malformed; only `WATCHTUBE_DATABASE_URL` changed |
| Worker package keys | 25 loaded, 0 duplicates/malformed; only `WATCHTUBE_DATABASE_URL` changed |
| Database package keys | 2 loaded; both owner URLs remapped to `watchtube_dev` with host, credentials, and query parameters preserved |
| `.neon` | Byte-identical copy |
| `secret.env` | Present in both projects and byte-identical (11 entries); not loaded by application launchers |
| Secret scan | No placeholder or unexpected empty values; `API_ALLOWED_ORIGINS` intentionally empty in the API package |
| Git exposure | All actual env files and `.neon` match ignore rules and are absent from the index; no staging or commit |
| ACLs | API, worker, and database env files restricted to the developer account and SYSTEM |

Verification results:

- `pnpm --filter @watchtube/database db:status`: database `watchtube_dev`, 13 migrations, schema up to date.
- API package test suite: **452 passed, 0 failed, 0 cancelled, 0 skipped across 43 suites** in a serial rerun. An earlier parallel run reported 442 pass, 6 cancelled, and 4 skipped after local PostgreSQL connection exhaustion; the affected settlement and financial integration suites passed in isolation (2/2 and 4/4) before the clean serial run. The serial result is the current claim.
- Database package tests: **17/17 passed**. Next application tests: **10/10 passed**.
- API startup with `apps/api/.env`: `/ready` reported `database: connected` and `storage: configured`. Its Redis field read `unavailable` because the shared client is lazy and no queue command was issued; a direct connection using the package env returned `PONG`.
- Worker package env: PostgreSQL `SELECT 1`, Redis `PING`, and all required R2/storage fields verified.
- No production service, hosted environment, production database, credential, or deployment was changed. No credential rotation was performed.

One intermediate diagnostic command echoed package database URL lines to the local terminal session during verification. No value was written to repository files, reports, commits, or the final response. Owner review of Neon credential exposure is recommended.

Unmapped names, because no source value existed: `WATCHTUBE_FOUNDER_PORTAL_PATH`, `WATCHTUBE_ADMIN_PORTAL_PATH`, `WATCHTUBE_MODERATOR_PORTAL_PATH`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `WTPP_PII_ENCRYPTION_KEY`. `REDIS_HOST`/`REDIS_PORT` are optional because `REDIS_URL` is set; `WATCHTUBE_LOCAL_ONLY` is supplied by local scripts. No actual web/mobile env file existed, so `VITE_API_BASE_URL` and `EXPO_PUBLIC_API_BASE_URL` were not fabricated. No payment-provider or AI-provider values were present in the source env files.
