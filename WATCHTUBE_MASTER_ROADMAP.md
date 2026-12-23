# WatchTube Master Product Roadmap

**Audit Date:** November 25, 2026
**Repository Root:** `D:\watchtube\watchtube`
**Baseline:** Branch `main`, HEAD `a6d43f4c1b1b1ed45a8413f9697f1880840d58ad` (descendant of `1857d1a`)
**Governing Document:** [WATCHTUBE_UNIFIED_MASTER_VERIFICATION_PLAN.md](./WATCHTUBE_UNIFIED_MASTER_VERIFICATION_PLAN.md)  
**Checklist:** [WATCHTUBE_MASTER_COMPLETION_CHECKLIST.md](./WATCHTUBE_MASTER_COMPLETION_CHECKLIST.md)  
**Execution History:** [WATCHTUBE_PROGRESS.md](./WATCHTUBE_PROGRESS.md)

## Product-Readiness Batch Verification & E2E Path Fixes - December 22, 2026

Local continuation on Node v22.24.0, loopback `watchtube_dev` PostgreSQL, and portable Redis 5.0.14.1 on `127.0.0.1:6380` (existing Redis 3.0.504 on `6379` untouched). No `.env`, Cloudflare/R2 setting or credential, hosted/Neon migration, deployment, commit, push, reset, or clean was performed. This is the latest status for the current working tree and supersedes the fixed-policy section below; all pre-existing product-readiness and external E2E edits were preserved.

| Workstream | Status | Evidence |
| --- | --- | --- |
| Public content eligibility | `IMPLEMENTED_VERIFIED` | Public video/Short lookup, comments/replies, discovery/trending, and Shorts require published playable eligible content; `public-content-access.test.ts` 5/5 top-level tests pass (nested-test defect fixed). |
| Studio AI channel gate | `IMPLEMENTED_VERIFIED` | `requireCreatorChannel` applies to chat/history/delete/creator-assistant for all roles; post-batch API tests passed in full serial run up to interruption. |
| Studio account/security & viewer/channel gating | `IMPLEMENTED_VERIFIED` | New account route, profile redirect, channel-less Studio redirects to `/studio/content`, and viewer gating preserved; Web 137/137, App 21/21 pass. |
| Shorts playback & UI copy | `IMPLEMENTED_VERIFIED` | Playable public Short predicate, seek/retry/Watch controls, fallback copy cleanup; Web build/typecheck/lint pass. |
| E2E path waits | `FIXED_NOT_RERUN` | 4 no-channel post-login waits changed to `/studio/content`; existing-channel waits and external E2E additions preserved. Own browser E2E run not completed due concurrent runs and server restarts. |
| API full serial suite | `BLOCKED_TIMEOUT` | 512 tests: 511 pass, 0 fail, 1 cancelled (`founder-bootstrap` isolated PostgreSQL subtest timed out at 120000ms); exact 62-file rerun cancelled by server restart after 222 tests with no other failures shown. |
| Worker suite | `COMPLETED_WITH_SKIPS` | Post-batch run exit 0: 56 tests, 54 pass, 0 fail, 0 cancelled, 2 skipped (database-backed email-outbox lifecycle/lease tests reported "Database unavailable"; skipped cases not claimed passed). Worker `tsc --noEmit` passed. |
| Root production build | `NOT_RERUN_POST_BATCH` | Earlier 2:48 PM build predates product batch; post-batch web/database/AI builds and typechecks/lints passed. |
| Browser E2E & R2 CORS | `BLOCKED` | Browser Cloudflare R2 CORS still requires actual browser network evidence; no Cloudflare changes made. |

**Remaining gates / Founder approvals:** approve browser R2 CORS policy/credential path; staging/populated data, hosted worker, migration target/backup-recovery, and production rollout approval; resolve `founder-bootstrap` 120s isolated timeout via quiet environment or timeout decision; clean rerun covering the 2 skipped worker email-outbox DB tests; complete own Chromium E2E and broader Phase 7 device/populated/quality-switch verification.

## Test Stabilization, Mobile Lint & Fixed-Policy Admin UI - December 22, 2026

Local verification continuation on Node v22.24.0, loopback `watchtube_dev` PostgreSQL, and portable Redis 5.0.14.1 on `127.0.0.1:6380` (existing Redis 3.0.504 on `6379` untouched). No `.env`, Cloudflare/R2 setting or credential, shared/hosted migration, deployment, commit, push, reset, or clean was performed. This supersedes the December 19 API test-failure and mobile lint blockers.

| Workstream | Status | Evidence |
| --- | --- | --- |
| Fixed-owner-policy API tests | `COMPLETE_VERIFIED` | All 8 obsolete expectations updated to the approved fixed policy (regular 50% `WATCHTUBE_FIXED_ALLOCATION_POLICY` / `FIXED_REVENUE_POLICY_REQUIRED`; Shorts 30% `fixedOwnerPolicy: true`, PUT `409 FIXED_SHORTS_REVENUE_POLICY`). Non-approved 5500 bps splits remain rejected fail-closed; partner ADMIN/MODERATOR/VIEWER remain denied on Shorts admin route. Targeted 62/62; full serial API run: 504/504 pass across 45 suites. |
| Mobile lint purity | `COMPLETE_VERIFIED` | Pure `createHeartbeatSessionId` in `apps/mobile/src/api/telemetry.ts`; `watch/[id].tsx` initializes the heartbeat ID inside `useEffect` instead of `useRef` initializer; new regression test; Mobile 25/25, typecheck/lint exit 0. |
| Admin Shorts fixed-policy UI | `COMPLETE_VERIFIED` | `ShortsRateSettings.tsx` is read-only under `fixedOwnerPolicy === true`, displays fixed rate/audit history, and removes the always-rejected `PUT` editor; `monetizationPresentation.test.mjs` regression added; Web 134/134, lint exit 0 (39 warnings, 0 errors), build exit 0. |
| Other package gates | `COMPLETE_VERIFIED` | App 21/21 + typecheck/lint exit 0; AI 62/62 + typecheck exit 0; Database 17/17; API typecheck exit 0; database/AI builds exit 0; `git diff --check` exit 0; Worker suite 56/56 (queue tests enabled on Redis 5 loopback 6380 + loopback S3 test endpoint); root `pnpm build` exit 0 (database generate/build, AI, API, Next.js webpack production build, worker `tsc`). |
| Browser R2 CORS | `BLOCKED` | Actual browser network CORS evidence remains pending; tracked separately; no Cloudflare changes made. |
| Populated/staging, hosted worker, production rollout | `BLOCKED` | Owner-approved populated/staging access, hosted worker deployment, shared/hosted migrations, live payment/FX providers, and production rollout remain approval-gated. |

### Owner decisions required
1. Capture/authorize actual browser network evidence for Cloudflare R2 CORS before changing any CORS or credential configuration.
2. Approve staging/populated non-production access and hosted worker deployment for verification beyond local disposable journeys.
3. Approve migration targets/backup/recovery and any production rollout; production deployment and commits/pushes remain gated.

---

## Local Real-R2 Browser Journey & Disposable Cleanup - December 19, 2026

Local authenticated Creator-to-Viewer browser verification is `COMPLETE_VERIFIED` with a disposable account and one video on loopback `watchtube_dev`, portable Redis 5.0.14.1 on `127.0.0.1:6380` (existing Redis 3.0.504 on `6379` untouched), Node v22.24.0, real API/Next app/worker/FFmpeg, Google Chrome 158.0.8127.108, and the existing Cloudflare R2 buckets; no `.env`, Cloudflare setting, schema, or migration changed and no commit/push/reset/clean was performed. This supersedes the 2026-12-17 browser-upload blocker for local verification only; populated/staging verification, hosted worker deployment, production rollout, device/low-bandwidth checks, and broader edge cases remain unverified or blocked.

| Workstream | Status | Evidence |
| --- | --- | --- |
| Readiness Redis probe | `COMPLETE_VERIFIED` | `/api/v1/ready` awaits async `ensureQueueReady()` status and degrades to `unavailable` on rejection; +2 regressions, targeted `health.route.test.js` 5/5; live response `ready` with database/redis `connected` and storage `configured`. |
| Channel route param decoding | `COMPLETE_VERIFIED` | `apps/app/lib/navigation.tsx` decodes Next percent-encoded params once; new `navigation-params.test.ts` 1/1; real Chrome 6/6 checks (channel SPA request 200, rendered handle, direct reload, zero HTTP errors). |
| Real-R2 browser upload and publish | `COMPLETE_VERIFIED` | Disposable Creator draft 201 -> upload intent 201 -> real browser PUT to `watchtube-raw-uploads` 200 -> verify 202 -> worker `READY_FOR_REVIEW` (141.5 s, 360p/720p/1080p, 14 processing objects) -> Studio publish 200 `PUBLISHED`/`NOT_SCANNED` -> 14 objects copied to `watchtube-media-public` -> public API and CDN poster/playlists/segments 200 with immutable cache headers. |
| Real-R2 browser playback, telemetry and Studio analytics | `COMPLETE_VERIFIED` | Chrome HLS.js MSE loaded 360p 640x360 12.067 s from CDN; pause/channel navigation flushed invalid view at 3.754 s (`viewsCount` 0), reload resumed 3.754 s, seek to 9.146 s, completion telemetry `isValidView:true` produced `viewsCount` 1 and completed history; same-session replay deduped; Studio dashboard/analytics showed 1 view (`totalWatchHours:0.0032965`). |
| Test/build health | `COMPLETE_VERIFIED` with known pre-existing failures (superseded 2026-12-22) | API targeted 5/5; App 18/18; Web 133/133; API full suite 500 total / 491 pass / 8 pre-existing fixed-owner-policy financial/attribution/Shorts-admin-route failures / 1 skipped; API/App typecheck and App lint exit 0; full `pnpm build` exit 0 with process-local loopback env and `NODE_ENV=production` (no `.env` edits). The 8 API failures and mobile lint errors were resolved 2026-12-22 in the latest section. |
| Exact disposable cleanup | `COMPLETE_VERIFIED` | DB transaction removed 1 User, 1 Channel, 1 Video, 7 AuthSession, 1 Notification, 3 VideoVariant, 3 VideoViewEvent, 1 WatchHistory (0 disposable rows/refs remain, founder untouched); R2 removed 29 objects across exact raw uploads (1), raw processing (14) and public media (14) prefixes (all prefixes 0 afterward, raw bucket 17 -> 2 with unrelated objects intact, public bucket 14 -> 0); app/worker/Redis 5 processes stopped and all temp scripts/logs/screenshots deleted. |
| Populated/staging, hosted worker and production rollout | `BLOCKED` | Owner-approved populated non-production/staging access, hosted worker deployment, applying pending migrations to shared/hosted DBs, live payment/FX providers remain unresolved (the 8 API failures and mobile lint errors were resolved 2026-12-22). |

### Owner decisions required
1. ~~Decide disposition of the 8 pre-existing fixed-owner-policy API test failures, 1 skipped API test, and pre-existing mobile lint errors.~~ Resolved 2026-12-22 in the latest section.
2. Approve staging/populated non-production access and hosted worker deployment for verification beyond the local disposable real-R2 journey.
3. Approve migration targets/backup/recovery and any production rollout; production deployment and commits/pushes remain gated.

---

## Upload/Playback Verification Continuation - December 17, 2026

Upload and playback is `COMPLETE_VERIFIED` locally on the package-env API/worker path with live R2, portable Redis 5, real FFmpeg worker, and isolated PostgreSQL. Default root-env local app upload and hosted worker remain `BLOCKED` on owner credentials/approval.

| Workstream | Status | Evidence |
| --- | --- | --- |
| Storage public-domain resolution | `COMPLETE_VERIFIED` | API + worker now scan all tokens from `R2_PUBLIC_DOMAIN` then `R2_BUCKET_PUBLIC_URL`, skip placeholders/invalid candidates, and resolve env at call time. +4 API tests, +2 worker tests. |
| Live R2 API/worker delivery | `COMPLETE_VERIFIED` | API env: presigned PUT 200 CORS, inspect, 3 processing uploads, publish poster+360p, CDN thumbnail/playlist 200, cleanup 6/0. Worker env: raw download matches, processing upload succeeds, public access 403 least privilege, cleanup 2/0. |
| Live end-to-end journey | `COMPLETE_VERIFIED` | Isolated DB migrated + Redis 5 loopback + real API/worker + live R2: auth/channel/upload/verify/worker READY/publication/CDN playlist+segment/telemetry valid+dedup/history resume/Studio views=1; cleanup 23 deleted/0 remaining; DB dropped. |
| Redis/BullMQ | `COMPLETE_VERIFIED` (local Redis 5) | Worker isolated 56/56; API Phase 7.1 Integrated Stack passed; browser E2E 6/6 on loopback Redis 5.0.14.1:6380. Existing Redis 3.0.504:6379 untouched; portable Redis 5 stopped after verification. |
| Test/build health | `COMPLETE_VERIFIED` with known pre-existing failures | API 501 total / 493 pass / 8 pre-existing financial fails; targeted 91/91; Web 133/133; App 17/17; Mobile 24/24; Database 17/17; AI 62/62; API/worker/app/web/database/AI builds pass; Web/App lint exit 0; Mobile lint 2 pre-existing errors in user-modified watch screen. |
| Browser E2E harness | `COMPLETE_VERIFIED` | 6/6 pass after adding loopback Redis override, explicit auth field selectors, and timeout network diagnostics; fixed SPA register-to-login DOM race in test. |
| Default root-env direct browser upload | `BLOCKED` | After the owner updated the existing root credential pair, a controlled root-env presigned PUT returned 200; API HeadObject matched content length/type and cleanup returned 204 with the object confirmed absent. The local app restarted on the loopback DB and the canonical Studio route returned 200, but `/api/v1/auth/me` returned 401 in the browser. No test account or user/video changes were made. Normal UI upload intent, browser PUT, API verification, queue, worker, and playback remain unverified; keep CORS unchanged and do not mark complete. |
| Persistent worker hosting / DB migrations | `BLOCKED` | Render worker not deployed; 3 working-tree migrations unapplied to shared/hosted DB; root `pnpm build` blocked at Prisma generate by DLL lock from pre-existing Next dev server (individual builds pass). |

### Owner decisions required
1. Provide an authenticated non-production creator session for normal browser upload verification, or authorize creation of a disposable test account.
2. Worker hosting deployment approval and hosted env/CORS provisioning.
3. Migration target/backup/recovery approval for the 3 pending migrations.
4. Disposition of the 8 pre-existing fixed-owner-policy financial test failures and mobile/web lint issues.

---

## Task B Local Implementation Delta - December 7, 2026

- Web API base URL is validated and normalized to an origin, stripping an optional `/api/v1` suffix and trailing slashes. Invalid or missing production configuration blocks requests rather than using the frontend origin.
- Creator Studio keeps only Overview, Content, Monetization, Comments, and Settings in section navigation. Monetization clarifies manual WTPP review, no approval guarantee, verified earnings, and unavailable balance/withdrawal tools without exposing raw service errors.
- Local evidence: focused frontend regressions 7/7, full Web suite 104/104 with zero failures or skips, production Web build passed with a large-chunk advisory, API test TypeScript compilation passed, and isolated exact-origin CORS test 1/1.
- Hosted status remains unresolved: no deployment or environment edits were performed; API CORS requires the exact frontend origin in `API_ALLOWED_ORIGINS` (not present in the observed Render variable list); prior failed deployment, live CORS, worker deployment, and production database identity remain unverified.

---

## Task A Implementation Delta — December 3, 2026

- Account security: login throttling, password reset, email verification lifecycle, revocable sessions, and password-change revocation.
- Channel invariant: existing database uniqueness preserved; second-channel UI removed; stable duplicate-response code added.
- Administration: predictable frontend `/admin` entry removed; high-entropy routes implemented and protected by role/permission guards.
- Creator Studio: account and channel identity clarified; channel switchers removed; password/session controls added.
- Deferred: MFA/WebAuthn, live mail delivery, real isolated-database concurrency, and R2/worker live delivery.

## 1. Evidence Rule & Architectural Scope

WatchTube is a pnpm/Turborepo workspace consisting of:
- **`apps/api`:** Express.js REST API with Prisma ORM, Helmet security, cookie-based JWT authentication, RBAC, Ads Core, and WTPP AES-GCM encryption.
- **`apps/web`:** Vite + React 19 Client SPA with Tailwind CSS (Obsidian Dark / Porcelain Light themes), shared Admin Portal, and Creator Studio.
- **`apps/worker`:** Node.js background media worker consuming BullMQ with bounded exponential-backoff retries and S3/R2 storage integration.
- **`apps/mobile`:** Expo / React Native viewer application with typed API contracts and session handling.
- **`packages/database`:** Prisma schema, PostgreSQL client generation, and 7 migration packages.
- **`packages/types`:** Shared TypeScript domain types and contracts.
- **`packages/config`:** Workspace tooling and configuration presets.
- **`tools/backup-system`:** Authenticated AES-GCM streaming backup and recovery engine.

Source code, focused tests, and safe local checks are strictly distinguished from live database, external storage, payment provider, and production verification. The workspace contains substantial pre-existing modified and untracked work. All modifications and untracked files are preserved.

---

## 2. Standardized Status Vocabulary

- **`COMPLETE_VERIFIED`:** Implementation satisfies all 7 verification criteria with documented evidence.
- **`IMPLEMENTED_UNVERIFIED`:** Functional source code exists and automated unit/mock tests pass, but end-to-end integration, live external service, database migration, or physical device verification is incomplete.
- **`IN_PROGRESS`:** Implementation actively underway but incomplete.
- **`BLOCKED`:** Required external service, credential, environment binary, approval gate, or migration is absent.
- **`VERIFICATION_FAILED`:** Code exists but fails verification tests or security invariants.
- **`NOT_STARTED`:** No working source path exists.

---

## 3. Monorepo Test & Build Verification Summary

As of November 25, 2026, all packages build cleanly and all 418 core automated tests pass with zero failures (455 total repository tests):

| Package | Test Command | Result | Build Status |
|---|---|---|---|
| `@watchtube/database` | `npm --prefix packages/database test` | **6/6 passed** | Clean (`tsc`) |
| `@watchtube/api` | `npm --prefix apps/api test` | **294/294 passed** | Clean (`tsc`, all routes & services typed) |
| `@watchtube/web` | `npm --prefix apps/web test` | **82/82 passed** | Clean (`tsc -b && vite build`) |
| `@watchtube/worker` | `npm --prefix apps/worker test` | **36/36 passed** | Clean (`tsc`, sequential runner) |
| `@watchtube/mobile` | `npm --prefix apps/mobile test` | **19/19 passed** | Clean |
| `tools/backup-system` | `node --test tools/backup-system/tests/*.mjs` | **18/18 passed** | N/A (Node.js ESM) |
| **Total Monorepo Core** | Core test suites (api + web + worker + database) | **418/418 passed** | **All core targets built successfully** |

---

## 4. Complete Feature Inventory & Workstream Alignment

| Workstream | Feature / Subsystem | Purpose & Scope | Current Status | Acceptance Criteria |
|---|---|---|---|---|
| **A** | Workspace & Build System | pnpm monorepo with Turborepo task graph across web, api, worker, mobile, database, config, and types. API serverless export & worker containerization prepared. | `COMPLETE_VERIFIED` | Clean lockfile install; all packages build without type errors; all 418 core tests pass. |
| **A** | Database Schema & Migrations | 7 migrations in `packages/database/prisma/migrations/`. All 7 migrations applied cleanly to local PostgreSQL database (`127.0.0.1:5432/watchtube`). | `COMPLETE_VERIFIED` | All 7 migrations deployed; schema reconciled with telemetry & rates; `prisma migrate status` clean. |
| **B** | R2 Credential Security | S3 access to `watchtube-raw-uploads` and `watchtube-media-public`. Owner decided to retain existing credentials. Diagnostics repaired. | `IMPLEMENTED_UNVERIFIED` | Existing credentials preserved; `apps/api` storage check passes (exit 0); worker check reports missing keys without crashing. |
| **C** | Video Upload Workflow | Presigned upload URL generation, metadata validation, server-side object verification, and creator retry. | `COMPLETE_VERIFIED` (local browser-to-publish journey) / `IMPLEMENTED_UNVERIFIED` (staging/hosted) | Real browser presigned upload, worker variants (360p/720p/1080p), Studio publication to CDN, and exact cleanup verified 2026-12-19; owner checks and bounded 3-attempt queue retries covered by automated tests. |
| **C** | Transcoding & HLS Delivery | Adaptive landscape ladders (360p, 720p, 1080p) and Shorts portrait ladders (360p, 540p, 1080p). Dockerfile & CI prepared. | `COMPLETE_VERIFIED` (Local) / `IMPLEMENTED_UNVERIFIED` (CI/Container) | `media:check` passes; worker Dockerfile created with Debian FFmpeg and dumb-init; CI workflow authored; full worker suite passes (36/36). |
| **D** | Secure Advertising Engine | Provider-independent waterfall (`AdDecisionEngine`), VAST pre-rolls, display banners, and HMAC tokens. Pre-roll web player VAST integration, Watch Page sidebar display banner, and native in-feed ads completed. | `COMPLETE_VERIFIED` (Pre-Roll, Display Sidebar & Native In-Feed) | Server-side eligibility; fail-open on error/timeout; single-dispatch web telemetry; zero-gap collapse; 58 dedicated advertising tests pass across API and Web. |
| **D** | Ad Telemetry Replay Defense | Ingest lifecycle events with tamper-proof tokens; reject duplicate impressions atomically across multiple instances. | `COMPLETE_VERIFIED` | Implemented `RedisAdTelemetryNonceStore` with atomic Redis Lua script; multi-instance concurrency & lifecycle conflict tests pass. |
| **E** | Company Administration | Founder `SUPER_ADMIN` protection, 3 partner `ADMIN` positions, SHA-256 invitations, shared Admin Portal. | `IMPLEMENTED_UNVERIFIED` | Role hierarchy enforced; creator support cases; approval requests; migration deployed locally. |
| **F** | Viewer Feeds & Discovery | Home discovery, activity-ranked Trending, personalized For You recommendations, and Subscriptions. | `COMPLETE_VERIFIED` | Bounded candidate pool (500 items); deterministic ranking, fast-path zero subscriptions, dislike suppression, and web pagination; 294 API and 67 Web tests pass. |
| **F** | Video Player & Playback | Responsive HLS.js player, audio/quality selectors, resume position, data-saver mode, and pre-roll VAST advertising with fail-open guarantee. | `COMPLETE_VERIFIED` (player controls, advertising, local real CDN HLS playback) / `IMPLEMENTED_UNVERIFIED` (staging/populated playback) | Player verified in unit/SSR and advertising suites; real Google Chrome HLS.js playback, resume/seek, telemetry and Studio analytics verified 2026-12-19 against CDN-delivered R2 HLS for a disposable video; populated/staging data, Shorts, device/low-bandwidth and browser quality-switch paths remain unverified. |
| **F** | Engagement & Community | Likes, dislikes, threaded comments with cursor pagination, and channel subscriptions. | `IMPLEMENTED_UNVERIFIED` | Transactional subscriber counts; one reaction per user/video; sanitized comment rendering. |
| **G** | Creator Studio | Channel customization, video metadata editing, custom thumbnails (16:9 and 9:16 portrait), analytics. | `IMPLEMENTED_UNVERIFIED` | WebP avatar/banner upload; copyright declarations; analytics date filtering; WTPP application. |
| **G** | Shorts Monetization Rate | Configurable creator earning multiplier (default 30.00% / 3,000 bps) with rate-change audit history. | `COMPLETE_VERIFIED` | ADMIN-only rate setting API; basis-point integer arithmetic; migration applied cleanly. |
| **H** | Financial Systems & Ledger | Segregated revenue streams, immutable single-table ledger (`WalletTransaction`), deterministic reconciliation engine (`FinancialReconciliationService`), and Rwanda Mobile Money payouts. | `COMPLETE_VERIFIED` | Immutable attribution ledger snapshotting Shorts rate, 7-pass deterministic reconciliation engine (`GET /api/monetization/reconcile/audit`), escrow lifecycle (release/forfeit), and 14/14 focused verification scenarios passing. Provider adapters unconfigured until official credentials. |
| **I** | Mobile Applications | Expo / React Native viewer app covering feed, search, comments, and session handling. | `IMPLEMENTED_UNVERIFIED` | 9 passing contract tests; native Android/iOS builds, device testing, and Shorts player pending. |
| **J** | Security & Data Protection | Helmet, CORS allowlisting, bcrypt, HTTP-only JWT cookies, AES-GCM encryption for WTPP tax/PII. | `IMPLEMENTED_UNVERIFIED` | All unit tests pass; CSRF, route rate limiting, and production secret management pending. |
| **J** | Backup & Disaster Recovery | Encrypted backup system (`tools/backup-system/`) with authenticated AES-GCM streaming encryption. | `IMPLEMENTED_UNVERIFIED` | 18 passing tests; automated backup scheduling, offsite storage, and clean-machine restore drills pending. |
| **K** | Public Launch Readiness | Comprehensive platform operational, legal, infrastructure, and financial sign-off. | `BLOCKED` | Requires full completion and verification of Phases 0 through 9. |

---

## 5. Prioritized 11-Phase Execution Sequence

### Phase 0 — Unified Repository Baseline & Documentation Consolidation (CURRENT)
- Preserve all 97 modified files and untracked directories.
- Run complete monorepo test suite (270/270 passed) and package builds (all clean).
- Reconcile `WATCHTUBE_UNIFIED_MASTER_VERIFICATION_PLAN.md`, `WATCHTUBE_MASTER_COMPLETION_CHECKLIST.md`, `WATCHTUBE_MASTER_ROADMAP.md`, and `WATCHTUBE_PROGRESS.md`.
- Status: **COMPLETE_VERIFIED**.

### Phase 1 — R2 Credential Exposure & Storage Security Verification
- Confirm with authorized account owner that previously exposed Cloudflare credentials in `apps/api/.env.example` are revoked.
- Purge hardcoded credentials from environment templates; configure safe placeholders.
- Verify replacement local credentials without printing secret values.
- Inspect Cloudflare account audit logs for unauthorized access during exposure window.
- Verify access policies on `watchtube-raw-uploads` and `watchtube-media-public` buckets.

### Phase 2 — Upload, Worker, Storage & Playback Verification
- Install and configure FFmpeg and FFprobe binaries in worker environment.
- Provision replacement R2 worker credentials to resolve missing environment variables.
- Run end-to-end media lifecycle test: upload standard video and Short, transcode to adaptive HLS, generate posters, promote to public CDN, and verify HLS playback.
- Verify thumbnail upload pipelines: standard 16:9 1280x720 and Short 9:16 720x1280 portrait normalization.

### Phase 3 — Company Administration & Authorization Security
- Review and apply migration `20261121190000_company_administration` to local database (`COMPLETE_VERIFIED`).
- Verify partner invitation workflow (`/auth/accept-invitation`) and credential creation (`COMPLETE_VERIFIED`).
- Test Support Case management (`WT-CASE-YYYYMMDD-XXXX`) with confidential internal notes and assignment (`COMPLETE_VERIFIED`).
- Test Administrative Approval Requests and CEO Dashboard financial privacy boundaries (`COMPLETE_VERIFIED`).
- [x] Phase 3B: Staff Security, Role Permissions, Admin Portals & Operations Architecture (`COMPLETE_VERIFIED`):
  - Role hierarchy: `SUPER_ADMIN` (Founder & CEO), `ADMIN` (Positions 1 & 2), `MODERATOR` (staged, zero active accounts), `USER` (ordinary account with viewer/creator capabilities).
  - Configurable non-obvious entry URLs: `[PRIVATE_STAFF_PATH_FROM_SECURE_CONFIGURATION]`, `<ADMIN_PORTAL_PATH_FROM_ENV>`, `<MODERATOR_PORTAL_PATH_FROM_ENV>`, with defensive role gate at `/admin`.
  - Server-side financial isolation: `requireSuperAdmin` on all monetary and settlement endpoints; operational channel lookup strictly excludes wallet relations.
  - Front-end portals: 13-section Founder Portal (`FounderPortal.tsx`), 9-section Partner Admin Portal (`PartnerAdminPortal.tsx`), and Moderator staging workspace (`ModeratorPortal.tsx`).
  - Dual-admin workload parity tracking: `getStaffWorkload()` comparing Position 1 and Position 2 tickets, reviews, and strikes.
  - Comprehensive guide authored: `WATCHTUBE_ADMIN_SECURITY_AND_PORTAL_GUIDE.md` (all 13 sections).
  - Automated verification: 14 integration tests in `staff-security-and-portals.test.ts` (API 351/351 passed) and 5 unit/component tests in `staffPortals.test.mjs` (Web 87/87 passed).


### Phase 4 — Ads Task 2 Security & Database Migration Review
- Review migration `20261121220000_advertising_lifecycle_telemetry` and update `schema.prisma`.
- Transition in-memory telemetry nonce store (`InMemoryAdTelemetryNonceStore`) to distributed atomic Redis `SET NX EX` or DB unique constraint.
- Re-run all 24 advertising tests and verify multi-instance replay prevention.

### Phase 5 — Web Advertising Player & Display Integration
- [x] Implement VAST 2.0/3.0/4.0 and Direct Video pre-roll video ad overlay in `VideoPlayer.tsx` with skip countdown and CTA (`COMPLETE_VERIFIED`).
- [x] Wire stateful single-dispatch telemetry event tracker (`AD_LOADED`, `AD_IMPRESSION`, quartiles, `COMPLETED`, `SKIPPED`, `ERROR`) with non-blocking error handling (`COMPLETE_VERIFIED`).
- [x] Implement comprehensive fail-open integration tests: 19 automated tests in `playerAdvertising.test.mjs` verifying content playback under all error, timeout, and navigation conditions (`COMPLETE_VERIFIED`).
- [x] Implement responsive display banner placements on Watch page (`DisplayAdSidebar.tsx`) and Home/Trending feeds (`NativeFeedAdCard.tsx`) with duplicate prevention and continuous organic ranking badges (`COMPLETE_VERIFIED`).
- [x] Fallback handling: graceful collapse to `null` (0px height, zero DOM nodes, zero grid gaps) on `NO_FILL`, error, or image load failure verified in `displayAndInFeedAds.test.mjs` (`COMPLETE_VERIFIED`).

### Phase 6 — Creator Monetization, Settlement & Financial Verification
- [x] Review and apply migration `20261120170000_shorts_monetization_rate` (`COMPLETE_VERIFIED`).
- [x] Build immutable earning attribution ledger snapshotting applied Shorts rate (`COMPLETE_VERIFIED`). Application-level append-only ledger is `COMPLETE_VERIFIED`; PostgreSQL trigger protection is `IMPLEMENTED_UNVERIFIED` pending trigger migration.
- [x] Enforce strict mathematical agreement across Creator Studio analytics, Admin revenue reports, creator wallet balances, and payouts via `FinancialReconciliationService` and `GET /api/v1/monetization/reconcile/audit` (`COMPLETE_VERIFIED`).
- [x] Hardened escrow and payout lifecycles (mutual exclusion, amount matching, zero-delta forfeiture, idempotency) with 18 automated tests in `financial-reconciliation-engine.test.ts` (`COMPLETE_VERIFIED`).
- [x] Populated-lifecycle integration fixture verifying all 10 Section 7 financial invariants (`COMPLETE_VERIFIED`).
- [x] Phase 6C / 6C.1: Multi-Currency Financial Architecture, Migration Hardening & Integration Readiness (`COMPLETE_VERIFIED` for application logic, reconciliation, notifications, routes & UI formatting; `IMPLEMENTED_UNVERIFIED` / `REVIEW_REQUIRED` for unapplied SQL migration & DB settlement persistence):
  - Supported 11 ISO 4217 currencies (`USD`, `RWF`, `EUR`, `GBP`, `KES`, `UGX`, `TZS`, `CAD`, `AUD`, `JPY`, `BIF`) with explicit zero-float BigInt scales (scale 0 for 4 zero-decimal currencies `RWF`, `UGX`, `JPY`, `BIF`; scale 2 for 7 two-decimal currencies `USD`, `EUR`, `GBP`, `KES`, `TZS`, `CAD`, `AUD`).
  - Multi-currency creator wallet isolation (`USD` default for empty wallets, `'RWF'` for legacy rows, no automatic FX conversion, strict per-currency balances & reconciliation `summaryByCurrency` + `CURRENCY_MISMATCH` checks, HTTP `400 INVALID_CURRENCY` enforcement, USD notification formatting, and `lineCurrency` attribution reversals).
  - Creator Studio multi-currency wallet UI (`CreatorStudioWallet.tsx`) and unified BigInt frontend formatting (`apps/web/src/utils/currency.ts`) across CEO & Staff viewers (`COMPLETE_VERIFIED` with 89/89 web tests passing, web build & `oxlint` clean).
  - Provider settlement currency lifecycle tracking (`ESTIMATED`, `CONFIRMED`, `FUNDS_RECEIVED`, `CONVERTED`, `ALLOCATED`) and actual bank FX conversion evidence verified in `apps/api/tests/multi-currency-financial-ledger.test.ts` (370/370 API tests passing).
  - Single-currency revenue attribution conservation verified with explicit `RevenueAllocationPolicy` (no hardcoded standard creator split default; Shorts defaults to 3,000 bps).
- [x] Phase 6C.2 / 6C.3 Persistent Provider Settlements, Isolated PostgreSQL Verification & Earnings Readiness (`COMPLETE_VERIFIED` for application implementation, simulator tests, isolated disposable migrated PostgreSQL verification (`db-settlement-multi-currency-integration.test.ts` 5/5), `ALLOCATION_READY` readiness handoff, SQL trigger/constraint/rollback verification, canonical HTTP route mounting, and Founder Portal UI; production DB rollout `BLOCKED`): synchronized `schema.prisma` & `proposed_multi_currency_migration.sql`, proved DB triggers, `ActualCurrencyConversion`, partial receipts, Pass 8 reconciliation, and `501` policy blocking on real isolated PostgreSQL (`watchtube_phase6c3_iso_*`), and verified all monorepo suites (`382/382` API across 38 suites, `89/89` Web, `6/6` Database, `36/36` Worker, `19/19` Mobile, `18/18` Backup; default `watchtube` DB untouched).
- [x] Phase 6C.4 Financial Integrity Hardening & Creator Currency Separation (`COMPLETE_VERIFIED` for application implementation, schema/trigger hardening, isolated disposable migrated PostgreSQL verification, and full monorepo suites; production DB rollout & commercial split policy `BLOCKED`): added `ChannelWalletPreference` (legacy RWF backfill without breaking unmigrated `Channel` queries), `RevenueReconciliation` revision/superseding lineage + `RevenueReconciliationEvent`, `EscrowHoldEvent`, `EscrowLifecycleService`, `PaymentWebhookEvent` `RESTRICT` protection, PostgreSQL immutability/state-guard triggers for reconciliation/escrow/payment/wallet-preference records, strict separation of provider settlement currency, treasury FX receipt currency, and creator earnings currency (`TREASURY_FX_CANNOT_CONVERT_CREATOR_CURRENCY` / `CREATOR_CURRENCY_MISMATCH`), 8 new `FinancialReconciliationService` integrity checks, updated Founder/Creator financial routes & UIs, and verified `551 / 551` workspace tests (`383/383` API across 38 suites, `89/89` Web, `6/6` Database, `36/36` Worker, `19/19` Mobile, `18/18` Backup; default `watchtube` DB untouched & unmigrated).
- [x] Phase 6D Creator Earnings Experience, Financial Statements & Withdrawal Readiness (`COMPLETE_VERIFIED` for Creator APIs, BigInt statement/reconciliation engine, CSV/print exports, modular Studio UI, and isolated PostgreSQL verification; production migration & commercial withdrawal policies `BLOCKED`): added `CreatorFinancialStatementService` + 9 authenticated ownership-scoped endpoints under `/api/v1/wallet/*`, full 7-section Studio workspace (`CreatorStudioWallet.tsx`, `CreatorStatementsPanel.tsx`, `CreatorTransactionDetailDrawer.tsx`, `CreatorEarningsBreakdownPanel.tsx`, `CreatorEscrowPanel.tsx`, `CreatorWithdrawalReadinessPanel.tsx`), honest withdrawal readiness state machine without invented rules, and verified `559 / 559` workspace tests (`389/389` API across 39 suites including `creator-financial-experience.test.ts` + real-DB Test 4B, `91/91` Web with `oxlint` 0 errors, `6/6` Database, `36/36` Worker, `19/19` Mobile, `18/18` Backup; default `watchtube` DB untouched & unmigrated).
- [x] Phase 6D.1 Creator Financial Correctness, Statement Reconciliation & Withdrawal Safety (`COMPLETE_VERIFIED` for Statement Math, Escrow Ownership/Forfeiture, Unreconciled Export Blocking, Readiness Axes, Fail-Safe Error Handling & Isolated PostgreSQL Proof; Production Migration & Commercial Payout Policies `BLOCKED`): hardened `EscrowLifecycleService.resolveHold` (channel ownership, partial-release rejection, atomic CAS), `CreatorFinancialStatementService` (removed `.catch(() => [])` swallowing, `null` `Unavailable` pending earnings + pipeline stages, separated available/restricted-escrow/pending-payout/ledger-position pools, untruncated payment/escrow/attribution/revision discrepancy checks, `409 STATEMENT_UNRECONCILED` export block vs `?mode=transactions` raw export, direct escrow lookup, explicit readiness axes + discrepancy blocking, unmigrated capability limitations), `wallet.route.ts` (`/transactions/export` + `X-Export-*` headers + rate limits), Studio UI (`CreatorStudioWallet.tsx`, `CreatorStatementsPanel.tsx`, `CreatorWithdrawalReadinessPanel.tsx`), and verified `564 / 564` workspace tests (`394/394` API, `91/91` Web, `6/6` Database, `36/36` Worker, `19/19` Mobile, `18/18` Backup; default `watchtube` DB untouched & unmigrated).
- [ ] Phase 6C/6D Production Rollout (`BLOCKED`): apply `packages/database/prisma/proposed_multi_currency_migration.sql` (including Phase 6C.4 tables and SQL triggers) to staging/production after DBA review, retire deprecated `PaymentService`, obtain Founder commercial `creatorShareBasisPoints` and withdrawal threshold/fee/schedule/tax policy approvals (`501 ATTRIBUTION_POLICY_UNCONFIGURED`), design optional future USD-to-RWF wallet converter, and wire live ad-network / bank FX / MTN MoMo / Airtel Money production rails.
- [ ] Implement Rwanda Mobile Money integration (MTN MoMo, Airtel Money) live provider contracts (unconfigured until official provider documentation/credentials).

### Phase 7 — Viewer Experience & Creator Studio Verification
- [x] Code & automated contract verification (`COMPLETE_VERIFIED` for API routes, frontend components & unit/integration suites; `571 / 571` workspace tests passing): hardened public video/channel moderation filters, normalized public channel handles, refactored `interaction.route.ts` and `analytics.route.ts` (UUID/cursor validation, trimmed comments, SHA-256 `ipHash`, clean Prisma `OR`), fixed `SearchPage.tsx` `@@handle` display, `WatchPage.tsx` state resets + telemetry lifecycle, `ShortsPage.tsx` `hls.js` MSE playback + keyboard + Post button + mobile drawer + like hydration, `VideoPlayer.tsx` ad state isolation + HLS recovery, `studioApi.ts` empty comments compatibility, and `UploadModal.tsx` thumbnail upload await ordering.
- [x] Phase 7.1 Integrated Browser E2E & Stack Verification (`COMPLETE_VERIFIED` on isolated PostgreSQL, Redis `/15`, real FFmpeg/Sharp `@watchtube/worker` & loopback S3 test doubles; `577 / 577` monorepo unit/API tests + `6 / 6` Chromium E2E passing): verified Journeys A–I and cross-user isolation end-to-end in headless Chromium (`playwright-core`) and `phase7-1-integrated-journeys.test.ts`, resolved owner `GET /api/v1/videos/:id` `WatchPage` channel/variant omission (`video-upload.route.ts`, `index.ts`, `WatchPage.tsx`), `/api/v1/feed/shorts` missing `variants` (`feed.route.ts`), HLS `MANIFEST_LOAD_ERROR` `hls.loadSource()` recovery (`VideoPlayer.tsx`, `ShortsPage.tsx`), Studio `CommentsPage` `page=0` & `DashboardPage` date-range & `UploadModal` `verify-error` recovery fixes, and reduced Web `oxlint` warnings from 38 to 18 (`0` errors).
- [x] Phase 7.2 Creator Studio content-list reliability (`COMPLETE_VERIFIED` for the scoped fix): `/videos/mine` was unbounded and `ContentPage` downloaded/filter-scanned the entire library. Added validated owner-scoped pagination (50 max), status/channel/title filters, stable ordering, and accessible navigation; API regression + real Chromium/isolated PostgreSQL test prove multi-page no-overlap and search. Types/database/API/web/worker/mobile/backup tests, web build/lint, and Phase 7.1 Chromium E2E recorded in `WATCHTUBE_PROGRESS.md` and `WATCHTUBE_TASK_LOG.md`. Latest full API rerun passed 404/404 across 39 suites. This closes one Studio gap only; the wider Phase 7 workstream remains incomplete.
- [x] Local disposable real-R2 browser journey (`COMPLETE_VERIFIED` on 2026-12-19): authenticated disposable Creator upload through real browser presigned PUT, API verification, real FFmpeg worker (three HLS variants), Studio publication to CDN, Google Chrome HLS.js playback, resume/seek/completion telemetry, WatchHistory, Studio analytics, and exact disposable DB/R2/temp cleanup; two defects fixed (async Redis `/ready` probe and Next channel param single-decoding).
- [ ] Live populated-database & staging/hosted R2 playback verification (`BLOCKED` on populated non-production/staging access and hosted deployment): verify Home, Trending, For You, Subscriptions, Shorts streaming, and populated Creator Studio journeys end-to-end; the local single-disposable-video real-R2 journey is complete, but populated/staging coverage remains pending.
- [x] For You fallback UI copy (`COMPLETE_VERIFIED`, scoped UI cleanup): hide internal AI provider reason codes, use concise standard-recommendation/AI-enabled status text, and retain regular recommendations on AI fallback. Discovery rendering tests 3/3 and focused lint pass; broader Phase 7 audit remains incomplete.
- [ ] Continue remaining viewer/creator edge-case, populated-data, Shorts/quality-switch, low-bandwidth, and device audit; do not mark the overall workstream complete from isolated journey coverage or the 2026-12-19 single-video local journey.

### Phase 8 — Mobile Application Readiness
- Integrate mobile Shorts vertical swipe player in `apps/mobile/`.
- Test on physical Android and iOS devices/emulators (cookie persistence, cellular streaming).
- Configure EAS build profiles, app signing certificates, icons, and store metadata.
- Implement Kinyarwanda and English localization.

### Phase 9 — Production Security, Reliability & Operations
- Provision centralized structured logging, Prometheus metrics, and alert thresholds.
- Implement automated backup scheduling, independent key custody, and clean-machine restore drills.
- Create container Dockerfiles, CI/CD deployment pipelines, and staging rollback procedures.
- Configure Vercel Web SPA rewrite rules (`vercel.json`) and API reverse-proxy / container routing.
- Verify Cloudflare R2 bucket API token write permissions and bucket-level CORS on `watchtube-raw-uploads`.
- Conduct comprehensive penetration testing and OWASP security review.

### Phase 10 — Public Launch Acceptance
- Validate all 10 preceding execution phases at `COMPLETE_VERIFIED`.
- Executive sign-off from Founder, CEO & Platform Owner.
