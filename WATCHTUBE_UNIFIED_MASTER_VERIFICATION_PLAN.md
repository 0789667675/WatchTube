# WATCHTUBE — UNIFIED MASTER COMPLETION & VERIFICATION PLAN

**Document Version:** 1.0.0  
**Effective Date:** November 25, 2026
**Repository Root:** `D:\watchtube\watchtube`
**Primary Branch:** `main` (verified at HEAD `a6d43f4c1b1b1ed45a8413f9697f1880840d58ad`, descendant of `1857d1a`)
**Status Authority:** Source of truth for platform completion, verification gates, risk management, and execution phases.

---

## Local Real-R2 Browser Journey & Disposable Cleanup - December 19, 2026

**Status:** Local authenticated Creator-to-Viewer browser verification is `COMPLETE_VERIFIED` on a disposable account and one video using loopback `watchtube_dev`, portable Redis 5.0.14.1 on `127.0.0.1:6380` (existing Redis 3.0.504 on `6379` untouched), Node v22.24.0, real API/Next app/worker/FFmpeg, Google Chrome 158.0.8127.108, and the existing Cloudflare R2 buckets. No `.env`, Cloudflare setting, schema, or migration changed; no commit/push/reset/clean was performed. This supersedes the 2026-12-17 browser-upload blocker for local verification only. Populated/staging data, hosted worker deployment, production rollout, device/low-bandwidth checks, and the 8 pre-existing API test failures / 1 skipped test remain `BLOCKED` or `INCOMPLETE`.

### Implemented and verified
- **Readiness Redis probe (`apps/api/src/routes/health.route.ts`, `apps/api/src/application.ts`):** `/api/v1/ready` awaits `getRedisStatus(): string | Promise<string>` wired to `ensureQueueReady()` and degrades safely on rejection. Added 2 regressions; targeted `health.route.test.js` 5/5 pass. Live `/api/v1/ready` returned 200 `ready` with `database: connected`, `redis: connected`, `storage.status: configured`.
- **Channel route param decoding (`apps/app/lib/navigation.tsx`):** `useParams()` now decodes percent-encoded Next dynamic params once via `decodeRouteParams`, eliminating `%2540` double encoding. Added `navigation-params.test.ts` 1/1 pass; real Chrome verification 6/6 checks (SPA channel request 200, rendered handle, direct reload 200, zero HTTP errors).
- **Authenticated real-R2 browser Creator journey:** login -> draft 201 -> upload intent 201 -> real browser presigned PUT to `watchtube-raw-uploads` 200 -> verify 202 -> real worker `READY_FOR_REVIEW` in 141.5 s with 12 s duration and 360p/720p/1080p variants (14 processing objects) -> Studio publish 200 `PUBLISHED`/`NOT_SCANNED` -> 14 objects copied to `watchtube-media-public` with CDN URL rewrites -> public API/CDN poster, all 3 playlists and one segment per rendition 200 with immutable cache headers. The upload script's single `pre-owner-private-media` failure was a wrong script expectation: `/api/v1/videos/:id/media/:fileName` intentionally serves only `PRIVATE` videos and the draft was `PUBLIC`, so 404 is expected by design.
- **Real-browser CDN playback, telemetry and analytics:** Google Chrome HLS.js MSE loaded 360p (640x360, 12.067 s) from CDN with zero non-aborted request failures; channel-link navigation flushed telemetry `isValidView:false` at 3.754 s (`viewsCount` 0), reload resumed at 3.754 s, seek to 70% jumped to 9.146 s, completion telemetry returned `isValidView:true` (`durationWatched:11.867452`), `viewsCount` became 1 with valid view event and completed WatchHistory; same-session replay deduped (`isValidView:false`, views stayed 1). Studio dashboard and analytics showed 1 view (`totalViews:1`, `totalWatchHours:0.0032965`).
- **Verification runs (Node v22.24.0):** App suite 18/18; Web suite 133/133; API typecheck, App typecheck and App lint exit 0; full `pnpm build` exit 0 with process-local loopback DB/Redis overrides and `NODE_ENV=production` (initial attempt inherited `NODE_ENV=development` from the root env file and was rerun without editing `.env`). Full API suite: 500 tests, 491 pass, 8 pre-existing fixed-owner-policy financial/attribution/Shorts-admin-route failures, 1 skipped (45 suites). Mobile/AI/worker/database suites were not rerun in this continuation.
- **Exact cleanup:** DB transaction removed only disposable rows (1 User, 1 Channel, 1 Video, 7 AuthSession, 1 Notification, 3 VideoVariant, 3 VideoViewEvent, 1 WatchHistory) with 0 disposable rows or non-empty referencing FKs remaining and founder account unchanged; R2 deleted 29 objects across exact prefixes raw `uploads/<userId>/` (1), raw `processing/<videoId>/` (14) and public `media/<videoId>/` (14), all 0 afterward, raw bucket 17 -> 2 with 2 unrelated objects unchanged, public bucket 14 -> 0; app/worker launcher trees and portable Redis 5 stopped (6380 closed, 6379 untouched); all temp scripts/logs/screenshots/PIDs deleted.

### Remaining blockers / owner decisions
- 8 pre-existing API test failures in the fixed-owner-policy financial/attribution/admin-route area and 1 skipped API test need owner disposition.
- Production/staging deployment, populated non-production data, hosted worker deployment, applying pending migrations to hosted/shared databases, and live payment/FX providers require separate approval and remain `BLOCKED`.
- Broader Viewer/Creator edge cases, populated discovery/Shorts coverage, browser quality switching across all renditions, and device/low-bandwidth checks remain `INCOMPLETE`; this local journey does not complete Phase 7.

---

## Upload/Playback Verification Continuation - December 17, 2026

**Status:** Package-env upload/playback path `COMPLETE_VERIFIED` locally with live R2 + Redis 5 + real worker + isolated PostgreSQL; root-env direct PUT now succeeds, but normal-app upload remains `BLOCKED` pending an authenticated creator session and complete browser-to-worker verification. Hosted worker remains approval-gated.

### Implemented and verified
- Public media domain resolution fixed in API (`storage.service.ts`) and worker (`worker.ts`): scan all whitespace tokens across `R2_PUBLIC_DOMAIN` then `R2_BUCKET_PUBLIC_URL`, skip placeholders/invalid candidates, fall back correctly, resolve env at call time for status/publish/channel images. +4 API tests and +2 worker tests added; targeted API 91/91 pass; worker isolated 56/56 pass.
- Live R2 API probe (`apps/api/.env`): configured; presigned PUT 200 CORS/ETag; OPTIONS 204; metadata inspect; 3 processing uploads; publish poster + 360p; CDN thumbnail/playlist 200; raw unauthenticated GET 400; cleanup 6/0 remaining. Live worker probe (`apps/worker/.env`): raw download matches, processing upload succeeds, public read 403 least privilege, cleanup 2/0.
- Live end-to-end journey on isolated DB + Redis 5.0.14.1 loopback 6380 + real API/worker + live R2: register/login, channel, upload intent, presigned PUT, verify, worker `READY_FOR_REVIEW`, publish, public detail with 3 variants, CDN thumbnail/playlist/segment 200, telemetry valid + duplicate-dedup, history resume 2.5s, Studio views=1; R2 cleanup 23 deleted / 0 remaining; DB dropped.
- API full suite (loopback runner + Redis 5): 501 tests / 493 pass / 8 fail / 0 skipped/cancelled/todo. 8 failures are pre-existing fixed-owner-policy financial/attribution tests; Phase 7.1 Integrated Stack passed. Browser E2E 6/6 pass after harness fixes (loopback Redis override, explicit auth selectors, diagnostics); Web 133/133, App 17/17, Mobile 24/24, Database 17/17, AI 62/62; API/worker/app/web/database/AI builds and app/mobile/API typechecks pass. Web/App lint exit 0; Mobile lint 2 pre-existing errors in user-modified watch screen.
- Root `pnpm build` blocked at Prisma `db:generate` by EPERM rename lock from the pre-existing Next dev server; all individual package builds pass and the user process was left untouched.
- Blocked: normal root-env browser upload pending an authenticated creator session (fresh direct root PUT succeeded; temporary object verified and removed); worker hosting not deployed; 3 working-tree migrations unapplied to shared/hosted DB.
- Initial browser/CORS and root credential failures above preceded the owner's manual credential update. In the latest root-env probe, presigned PUT returned HTTP 200; API `HeadObject` matched length/type, and the uniquely created object was removed with HTTP 204 and confirmed absent. The local app restarted on the loopback DB at `http://127.0.0.1:4000`; canonical Studio route returned 200, but browser `/api/v1/auth/me` returned 401. No test user or existing user/video data was changed. Upload intent, browser PUT, API verification, queue, worker processing, and playback remain unverified. Existing CORS remains unchanged. Do not mark the root-env browser workflow `COMPLETE_VERIFIED` until full authenticated browser-to-worker verification succeeds.
- Owner actions: replace/rotate root `.env` R2 credential (least-privilege write) and clean public URL values; approve worker hosting and hosted env/CORS; approve migration target/backup/recovery; decide disposition of 8 pre-existing financial test failures and mobile/web lint issues.

---

## TASK B LOCAL IMPLEMENTATION STATUS - December 7, 2026

- Web API URL normalization and production misconfiguration blocking are implemented and covered by regression tests. No API hostname is hardcoded in application source.
- Creator Studio navigation and Monetization presentation checks pass locally. Focused frontend tests pass (7/7), the full Web suite passes (104/104, zero failures or skips), and the production Web build passes with a large-chunk advisory.
- API CORS continues exact-origin validation. The production frontend origin can be configured through `API_ALLOWED_ORIGINS`; API test TypeScript compilation and the isolated exact-origin test pass (1/1).
- These are local results only. The production Vercel variable was not inspected, no hosted change or deployment was made, and the observed Render variable list did not include `API_ALLOWED_ORIGINS`. Prior failed deployment, live CORS, worker deployment, and production database identity remain unresolved and approval-gated.

## 1. MISSION & SCOPE

The objective of WatchTube is to establish a secure, high-performance, and economically viable video streaming and monetization platform tailored for the East African market (primary launch: Rwanda) and architected for continental scale. The platform supports five distinct user classes:
1. **Viewers:** Stream standard videos and portrait Shorts with low data consumption over cellular networks, search, discover via deterministic recommendations, and engage through comments and subscriptions.
2. **Creators:** Manage channels, upload videos and portrait Shorts, customize thumbnails, track genuine performance metrics, enroll in the WatchTube Partner Program (WTPP), and earn transparent revenue.
3. **Platform Administrators:** A strictly structured governance hierarchy consisting of one `SUPER_ADMIN` (Founder/CEO & Owner) and three designated `ADMIN` partner positions managing creator support cases, moderation queues, approval requests, and partner invitations with granular, role-gated permissions and an immutable audit trail.
4. **Advertisers & Ad Networks:** Provider-independent advertising waterfall delivering VAST pre-rolls, display banners, and direct campaigns with HMAC-SHA256 signed tracking tokens, server-side content eligibility checks, fail-open viewer guarantees, and atomic telemetry replay protection.
5. **Financial Stakeholders:** Provably isolated revenue streams, double-entry immutable ledgers, Rwanda Mobile Money payout integrations (MTN MoMo, Airtel Money), and prospective Shorts monetization rates calculated in integer basis points.

---

## TASK A IMPLEMENTATION STATUS — December 3, 2026

- Login throttling, password reset, email verification lifecycle, and database-backed revocable sessions are implemented and provider-safe.
- The existing Channel `userId` uniqueness invariant is preserved. Mock concurrency is verified; real isolated-database concurrency is not yet claimed.
- Multi-channel and Add Channel Studio controls were removed.
- High-entropy private SPA routes replace the generic `/admin` entry.
- MFA/WebAuthn, live mail delivery, real database concurrency, and live R2/worker verification remain separate approval or infrastructure work.

## 2. GOVERNING SOURCE-OF-TRUTH DOCUMENTS

The project documentation is maintained as a synchronized, cross-referencing set:

1. **`WATCHTUBE_UNIFIED_MASTER_VERIFICATION_PLAN.md` (This Document):** Central project master plan detailing all 11 workstreams, non-negotiable safety rules, 11 execution phases, risk registers, and verification standards.
2. **`WATCHTUBE_MASTER_COMPLETION_CHECKLIST.md`:** Itemized verification checklist spanning every subsystem with standardized completion statuses (`NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED_UNVERIFIED`, `VERIFICATION_FAILED`, `BLOCKED`, `COMPLETE_VERIFIED`).
3. **`WATCHTUBE_MASTER_ROADMAP.md`:** Architectural dependencies, component inventory, and phase execution sequencing from baseline through public launch.
4. **`WATCHTUBE_PROGRESS.md`:** Dated chronological execution log recording exact test commands, build outputs, environment diagnostics, and code inspection evidence.

---

## 3. NON-NEGOTIABLE SAFETY AND INTEGRITY RULES

1. **Change Preservation:** All pre-existing modified files (97 tracked files) and untracked files/directories must be preserved. Never execute `git reset`, `git clean`, destructive checkout, or history rewriting.
2. **Authorization Boundary:** No Git commits or pushes may be made without explicit authorization.
3. **Secret Protection:** Never expose, print, log, or request plaintext secrets, credentials, or encryption keys in terminal output, documentation, or reports.
4. **Database Migration Safety:** No database migrations (`prisma migrate deploy` or `prisma db push`) or DDL/DML statements may be executed against production or non-local environments without explicit, reviewed approval and verified rollback plans.
5. **External Cloud & Provider Safety:** No live Cloudflare R2 resources, DNS records, Upstash Redis clusters, or payment provider configurations may be altered or deleted. Buckets `watchtube-raw-uploads` and `watchtube-media-public` must be preserved.
6. **Rigorous Verification Standard:** A task is never marked complete based on claims, comments, or passing mock unit tests alone. Production-ready claims require real repository code, passing automated tests, integration evidence, security verification, and truth-in-documentation.
7. **Architectural Stability:** Preserve working architecture; do not refactor or rebuild completed features (such as Subscriptions) without documented defect evidence.

---

## 4. WORKSTREAM ARCHITECTURE & STATUS

### WORKSTREAM A — Repository Baseline & Change Preservation
- **Repository Structure:** pnpm Turborepo monorepo at `D:\watchtube\watchtube` with apps (`api`, `web`, `worker`, `mobile`) and packages (`database`, `config`, `types`).
- **Baseline State:** Branch `main`, HEAD `1857d1a`. 97 modified files preserved; all untracked files preserved.
- **Verification Result:** Monorepo builds cleanly across all packages (`@watchtube/database`, `@watchtube/types`, `@watchtube/api`, `@watchtube/worker`, `@watchtube/web`). 284/284 automated tests pass across all packages with zero failures.
- **Database Migrations:** All 7 migrations in `packages/database/prisma/migrations/` deployed cleanly to local PostgreSQL database (`127.0.0.1:5432/watchtube`); verified with `prisma migrate status`.
- **Status:** `COMPLETE_VERIFIED` (for local repository and schema baseline).

### WORKSTREAM B — Cloudflare R2 Security & Credential Exposure
- **Threat Model:** R2 access credentials and third-party secrets were found committed in working-copy `apps/api/.env.example`.
- **Owner Retention Policy:** The account owner explicitly decided to retain existing R2 credentials. Rotation is not treated as a blocking prerequisite.
- **Bucket Invariants:** `watchtube-raw-uploads` (private ingestion bucket) and `watchtube-media-public` (public CDN delivery bucket) must remain intact without deletion or recreation.
- **Diagnostics Evidence:**
  - Local API storage diagnostic (`apps/api/scripts/storage-check.cjs`) repaired and passes with exit code 0 (`{"status":"configured","missing":[]}`).
  - Worker storage diagnostic (`apps/worker/scripts/storage-check.cjs`) repaired and passes with exit code 0 (`{"status":"unconfigured","missing":[...]}`).
  - Unit test in `storage-readiness.test.ts` validates configured status without leaking secret values.
- **Status:** `COMPLETE_VERIFIED` for local authenticated API/worker/browser connectivity to the existing `watchtube-raw-uploads` and `watchtube-media-public` buckets (2026-12-19 disposable real-R2 journey); production/staging bucket-policy audit, audit-log review, and credential-history remediation remain separate `BLOCKED`/owner-gated items.

### WORKSTREAM C — Media Ingestion, Transcoding & Playback
- **Ingestion Pipeline:** Owner-scoped presigned upload URL generation (`/api/v1/videos/upload-intent` and `/thumbnail-upload-intent`), host-only signed headers (`X-Amz-SignedHeaders=host`), metadata validation, server-side object verification (`/api/v1/videos/:id/verify`), bounded BullMQ retries (3 attempts with exponential backoff).
- **Upload Lifecycle Decoupling:** In `UploadModal.tsx`, draft metadata creation (`saveMetadata`) is decoupled from thumbnail upload. Thumbnail upload runs alongside video transfer without preventing video upload intent creation or file transfer. Failed uploads preserve the draft ID, allowing retries to reuse the existing draft without duplicate records.
- **Transcoding Pipeline:** Adaptive bitrate HLS encoding for landscape videos (360p, 720p, 1080p) and dedicated portrait ladders for Shorts (360p, 540p, 1080p).
- **Current Evidence:**
  - `storage.service.ts` updated to omit `ContentLength` from `PutObjectCommand`, preventing `content-length` signature mismatches in browser uploads. Tested via `storage-readiness.test.ts` and `loopback-s3-upload-pipeline.test.ts`.
  - Loopback S3 pipeline tests (`loopback-s3-upload-pipeline.test.ts`) verify end-to-end video-only and video-plus-thumbnail uploads with WebP normalization.
  - `apps/worker/src/services/transcode.service.ts` updated to support configurable binary paths via `FFMPEG_PATH` and `FFPROBE_PATH` with automatic fallback checking.
  - Worker media diagnostic `apps/worker/scripts/media-check.cjs` repaired and exits cleanly with code 0 (`{"ffmpeg":true,"ffprobe":true}`).
  - Ingestion and path tests pass across all worker tests (36/36) and API upload tests (281/281).
  - Authored production multi-stage Debian Bookworm Slim Dockerfile (`apps/worker/Dockerfile`) with system FFmpeg/FFprobe and dumb-init PID 1 signal forwarding; root `.dockerignore` configured; authored GitHub Actions workflow (`.github/workflows/worker-docker.yml`) for automated container build and smoke testing.
- **Status:** `COMPLETE_VERIFIED` for local loopback S3 pipeline, media tools/transcoding logic, and the 2026-12-19 local real-R2 browser upload-to-CDN-playback disposable journey; `IMPLEMENTED_UNVERIFIED` for live container build and CI workflow execution; production/staging/populated rollout remains outside this local scope.

### WORKSTREAM D — Secure Advertising & Monetization
- **Ads Core Architecture:** Provider-independent waterfall engine (`apps/api/src/services/advertising/`) supporting VAST pre-rolls, display banners, and direct sponsorships.
- **Security Features:**
  - Server-side monetization eligibility checks (`eligibility.ts`) enforcing WTPP channel status, public visibility, clear copyright claims, and zero active strikes.
  - Fail-open guarantee: player never blocks video playback on ad timeout, error, or unmonetized state.
  - Dedicated `ADS_TRACKING_SECRET` isolated from `JWT_SECRET` with startup enforcement.
  - Cryptographic HMAC-SHA256 tracking tokens binding `sessionId`, `placement`, `provider`, `adId`, `videoId`, `channelId`, and expiration.
  - Client-submitted revenue strictly forbidden: `grossRevenueCents` forced to `BigInt(0)`.
  - Distributed atomic telemetry replay store: implemented `RedisAdTelemetryNonceStore` with atomic Redis Lua script enforcing duplicate impression detection, lifecycle conflict protection (`AD_COMPLETED` vs `AD_SKIPPED`), and session TTL.
  - Database migration `20261121220000_advertising_lifecycle_telemetry` applied cleanly to local database; schema updated with 8 new lifecycle enums.
  - Web player pre-roll VAST integration: `VideoPlayer.tsx` with bounded 2000ms hard timeout, XML parsing (VAST 2.0/3.0/4.0 and Direct Video), skip countdown, companion banner, URL sanitization (`isValidSafeUrl`), single-dispatch stateful telemetry tracker, and non-negotiable fail-open transition.
  - Display & In-feed advertising: desktop Watch Page sidebar display banner (`DisplayAdSidebar.tsx`) and native in-feed ads (`NativeFeedAdCard.tsx`) with zero-gap collapse on NO_FILL/error, duplicate prevention, click propagation isolation, and continuous organic ranking badges.
- **Status:** `COMPLETE_VERIFIED` (for Ads Core, cryptographic token contracts, distributed telemetry replay defense, web player pre-roll VAST, and responsive display/in-feed ad placements).

### WORKSTREAM E — Company Administration & Governance
- **Hierarchy:**
  - `SUPER_ADMIN`: Founder, CEO & Platform Owner. Fully protected against lockout, demotion, suspension, or deletion. Sole access to company financial intelligence (`/ceo/financial-intelligence`), global payout approvals, rate changes, and policy management.
  - Three designated `ADMIN` positions (`ADMIN 1`, `ADMIN 2`, `ADMIN 3` in `AdminPosition` model) for trusted partners. Assigned creator-support responsibilities, permission sets, and operational queues.
  - `USER`: Ordinary viewer and creator accounts with zero administrative privileges.
- **Core Capabilities:**
  - Secure partner invitation workflow with deterministic SHA-256 hashed single-use tokens expiring in 72 hours (`AdminInvitation`).
  - Shared Admin Portal (`AdminDashboard.tsx`) with permission-personalized views.
  - Creator Support Case management (`WT-CASE-YYYYMMDD-XXXX`) with confidential internal notes and activity timelines.
  - Administrative Approval Requests for sensitive operational escalations to the CEO.
  - Immutable audit ledger (`AdminAuditLog`) with automated PII and credential redaction.
  - Database migration `20261121190000_company_administration` deployed cleanly to local database.
- **Status:** `COMPLETE_VERIFIED` (for RBAC contracts, security models, portal components, and local database schema).

### WORKSTREAM F — Viewer Experience
- **Navigation & Discovery:**
  - Home: strict public discovery with bounded recency, pagination query validation, deterministic multi-column sorting (`publishedAt desc`, `createdAt desc`, `id asc`), public discovery filter (`publicDiscoveryVideoWhere`), and accessibility checks.
  - Trending: activity-ranked public content based on 7-day valid views, positive reactions, and comments with deterministic tie-breaking (`trendScore desc`, `id asc`).
  - For You: personalized recommendation engine (`recommendation.service.ts`) using viewer watch history, completion ratios, explicit dislike suppression (`-10.0` penalty, `0.05` multiplier), unwatched candidate prioritization (`unwatchedBonus: 0.5`), and creator diversity balancing.
  - Subscriptions: fully implemented chronological subscription feed with fast-path zero-subscriptions return (`[]`), channel ID deduplication, strict moderation exclusions (no blocked/suspended/shorts), web pagination controls, and signed-out prompts.
  - Search: parameterized video and channel search.
- **Playback & Engagement:** Responsive HLS player, threaded cursor-paginated comments, likes/dislikes, watch history tracking, and dark/light themes.
- **Current Evidence:** Web application builds with 82 tests passing (including 34 dedicated advertising and fail-open playback tests); API feed endpoints pass with 294 tests passing. Real media playback blocked by storage/worker readiness.
- **Status:** `COMPLETE_VERIFIED` (Discovery, Feeds, Player & Display/In-Feed Advertising Resilience) / `IMPLEMENTED_UNVERIFIED` (Live Media Playback).

### WORKSTREAM G — Creator Studio
- **Capabilities:** Channel customization (avatar/banner WebP conversion and upload), video metadata editing, audience/category tagging, copyright declarations, custom thumbnail uploads (16:9 standard, 9:16 portrait Shorts), analytics dashboard, and WTPP application workflow with field-bound AES-GCM PII encryption.
- **Shorts Monetization:** Prospectively configurable creator earning rate (default 30.00% / 3,000 bps) with immutable rate-change audit history. Migration `20261120170000_shorts_monetization_rate` applied cleanly.
- **Status:** `COMPLETE_VERIFIED` (for rate model, schema, and API contracts).

### WORKSTREAM H — Financial Systems & Payment Foundations
- **Revenue Separation:** Strict segregation among Subscription revenue, Advertising revenue, Direct sponsorships, Creator earnings, Platform commission, and Escrow holds.
- **Monetization Policy:** Earning allocations derived from verified ad provider settlements, not client telemetry alone. Integer RWF arithmetic with basis-point calculations.
- **Mobile Money Foundations:** Provider-independent payment architecture in `apps/api/src/services/payments/` with typed `MtnMoMoAdapter` and `AirtelMoneyAdapter`, Rwandan phone normalization (`078/079` -> MTN, `072/073` -> Airtel), HMAC-SHA256 signature verification, double-entry ledger invariant guardian, idempotency enforcement, and webhook replay protection; 8 unit tests in `mobile-money-payments.test.ts`. Unconfigured requests return safe 501.
- **Status:** `IMPLEMENTED_UNVERIFIED` (Architecture & contracts verified; live provider sandbox credentials pending).

### WORKSTREAM I — Mobile Applications
- **Repository Asset:** Expo / React Native viewer application in `apps/mobile/`.
- **Verified Logic:** API contracts, feed parsing, cursor comment pagination, session revalidation, and error handling covered by 9 passing tests.
- **Remaining Scope:** Shorts vertical swipe player, authenticated device testing, EAS build configuration, native credentials, and creator studio scope.
- **Status:** `IMPLEMENTED_UNVERIFIED`.

### WORKSTREAM J — Security, Reliability & Production Operations
- **Security Baseline:** Helmet HTTP headers, CORS origin allowlisting, bcrypt password hashing, HTTP-only JWT cookies with role revalidation, Zod input validation, AES-GCM encryption for WTPP tax/PII, and loopback guards preventing local commands from contacting production endpoints.
- **Backup System:** Synthetic encrypted backup prototype (`tools/backup-system/`) with 18 passing tests verifying authenticated AES-GCM streaming encryption, checksums, and safe error handling.
- **Operational Deficits:** Centralized logging, Prometheus metrics, distributed tracing, automated CI/CD deployment pipelines, and disaster recovery drills are not yet provisioned.
- **Status:** `IMPLEMENTED_UNVERIFIED` / `IN_PROGRESS`.

### WORKSTREAM K — Public Launch Readiness
- **Launch Gates:** All 10 preceding workstreams must meet the `COMPLETE_VERIFIED` standard.
- **Status:** `BLOCKED` (Awaiting earlier phase completion).

---

## 5. STANDARDIZED VERIFICATION CRITERIA

Every item in the project completion checklist must strictly maintain one of the following six statuses:

1. `NOT_STARTED`: No functional code or tests exist in the repository.
2. `IN_PROGRESS`: Active development underway; implementation is incomplete.
3. `IMPLEMENTED_UNVERIFIED`: Functional code exists and unit tests pass, but end-to-end integration, live database persistence, external provider, or physical device verification is outstanding.
4. `VERIFICATION_FAILED`: Code exists, but verification testing revealed defects, security vulnerabilities, or invariant violations.
5. `BLOCKED`: Work cannot proceed due to external dependencies, missing credentials, approval gates, or environment limitations.
6. `COMPLETE_VERIFIED`: Implementation verified against all seven criteria:
   - Code path inspected in the repository.
   - Automated tests pass.
   - Integration behavior validated with real dependencies.
   - Security, RBAC, and error-handling requirements confirmed.
   - Documentation accurately reflects behavior.
   - No open critical issues or conflicting statuses.
   - Explicit evidence logged in `WATCHTUBE_PROGRESS.md`.

---

## 6. PHASED EXECUTION SEQUENCE

```mermaid
flowchart TD
    P0["Phase 0: Baseline & Documentation Consolidation (CURRENT)"] --> P1["Phase 1: R2 Credential Exposure & Storage Security"]
    P1 --> P2["Phase 2: Ingestion, Worker, Storage & Playback Verification"]
    P2 --> P3["Phase 3: Company Administration & RBAC Authorization"]
    P3 --> P4["Phase 4: Advertising Core & Database Migration Review"]
    P4 --> P5["Phase 5: Web Advertising Player & Display Placements"]
    P5 --> P6["Phase 6: Creator Monetization, Settlement & Financial Ledger"]
    P6 --> P7["Phase 7: Viewer Experience & Creator Studio Verification"]
    P7 --> P8["Phase 8: Mobile Application Readiness"]
    P8 --> P9["Phase 9: Production Security, Reliability & Disaster Recovery"]
    P9 --> P10["Phase 10: Public Launch Acceptance"]
```

### Detailed Phase Scope:
- **Phase 0 (Current):** Unified repository baseline, change preservation, full test suite execution (270/270 passing), build validation, and documentation reconciliation.
- **Phase 1:** Confirm R2 credential revocation and rotation with account owners; eliminate hardcoded secrets; verify bucket policies on `watchtube-raw-uploads` and `watchtube-media-public`.
- **Phase 2:** Provision FFmpeg/FFprobe in worker environment; configure replacement R2 worker credentials; execute safe end-to-end video and Short upload, transcode, poster generation, and HLS playback tests.
- **Phase 3:** Review and apply Company Administration database migration `20261121190000_company_administration` to local/staging database; test partner invitation acceptance, support case workflows, and CEO dashboard (`COMPLETE_VERIFIED`).
- **Phase 3B:** Staff Security, Role Permissions, Admin Portals & Operations Architecture (`COMPLETE_VERIFIED`): Enforced role hierarchy (`SUPER_ADMIN`, `ADMIN` Pos 1 & 2, `MODERATOR` staged, `USER`), non-obvious entry URLs (`[PRIVATE_STAFF_PATH_FROM_SECURE_CONFIGURATION]`, `<ADMIN_PORTAL_PATH_FROM_ENV>`, `<MODERATOR_PORTAL_PATH_FROM_ENV>`), strict server-side financial isolation (HTTP 403 on admin financial queries, zero wallet data in operational lookup), full 13-section Founder Portal, 9-section Partner Admin Portal with shared creator support and zero financial controls, workload parity tracking (`getStaffWorkload()`), private operations guide `WATCHTUBE_ADMIN_SECURITY_AND_PORTAL_GUIDE.md`, verified with 14 backend integration tests in `staff-security-and-portals.test.ts` (API: 351/351 passing) and 5 frontend tests in `staffPortals.test.mjs` (Web: 87/87 passing).

- **Phase 4:** Review Advertising lifecycle migration `20261121220000_advertising_lifecycle_telemetry`; transition in-memory nonce store to durable Redis atomic store; verify multi-instance replay prevention.
- **Phase 5:** Integrate VAST pre-roll player overlay in web `VideoPlayer.tsx` and display banner placements with browser-level fail-open tests.
- **Phase 6:** Immutable financial earning ledgers (`WalletTransaction`, `AdRevenueAttributionLine`), prospective Shorts rate calculation with audit trail, hardened escrow and payout lifecycles, and 7-pass deterministic reconciliation engine (`FinancialReconciliationService`) verified with 18/18 automated tests (`COMPLETE_VERIFIED`). Application-level immutability is `COMPLETE_VERIFIED`; PostgreSQL database-level trigger protection is `IMPLEMENTED_UNVERIFIED` pending trigger migration. Rwanda Mobile Money APIs remain unconfigured pending official contracts.
- **Phase 6C / 6C.1 / 6C.2 / 6C.3:** Multi-Currency Financial Architecture, Persistent Provider Settlements, Isolated PostgreSQL Verification & Earnings Readiness — **Application Implementation, Mock/Simulator Tests (`provider-settlement-persistence.test.ts`), Real Isolated Disposable Migrated PostgreSQL Verification (`db-settlement-multi-currency-integration.test.ts` 5/5), Canonical HTTP Routes & Founder UI (`COMPLETE_VERIFIED`):** ISO 4217 scales across 11 currencies, single-currency wallet isolation (`USD` default / `'RWF'` legacy 1 unit = 1 RWF), Pass 1–8 `FinancialReconciliationService`, `schema.prisma` + regenerated `@watchtube/database` (6/6), unmigrated-DB compatibility guards (`db-financial-integration.test.ts`), `ALLOCATION_READY` readiness handoff + SQL triggers (`WalletTransaction`, `AdRevenueAttributionLine`, `ActualCurrencyConversion`, `ProviderSettlementEvent`, `ProviderSettlement` DELETE/provenance/post-ALLOCATED guards), FK `RESTRICT`, `CHECK` constraints, rollback runbook verification on isolated disposable PostgreSQL `watchtube_phase6c3_iso_*`, canonical `/api/v1/monetization/provider-settlements` + unique `/api/v1/admin/monetization/provider-settlements` mounting, and `ProviderSettlementsViewer.tsx` states (API: 382/382 passing across 38 suites, Web: 89/89 passing, Database: 6/6, Worker: 36/36, Mobile: 19/19, Backup: 18/18, baseline `watchtube` DB untouched). **Gated / Pending (`BLOCKED`):** Applying `proposed_multi_currency_migration.sql` to configured `watchtube` / production databases (`IMPLEMENTED_UNVERIFIED` on unmigrated target DBs), removing deprecated `PaymentService` prior to triggers, Founder approval of commercial `creatorShareBasisPoints` (`501 ATTRIBUTION_POLICY_UNCONFIGURED`), USD->RWF payout conversion policy, and live provider/FX/MoMo/Airtel production integrations.
- **Phase 6C.4:** Financial Integrity Hardening & Creator Currency Separation — **Hardened Schema/Triggers, Isolated Migrated PostgreSQL Verification, Fail-Closed Three-Currency Separation, Expanded Reconciliation & UIs (`COMPLETE_VERIFIED` for Repo & Isolated PostgreSQL; Production Rollout `BLOCKED`):** Added `ChannelWalletPreference` (legacy RWF backfill only), `RevenueReconciliation` revision/superseding lineage + `RevenueReconciliationEvent`, `EscrowHoldEvent`, `EscrowLifecycleService`, `PaymentWebhookEvent` `RESTRICT` protection, PostgreSQL immutability & finalized-state update triggers across reconciliation/escrow/payment/wallet-preference tables, strict three-currency separation in `ProviderSettlementService.prepareSettlementForAllocation` & `RevenueAttributionService.reconcileVerifiedReports` (blocking treasury `USD->RWF` creator substitution via `TREASURY_FX_CANNOT_CONVERT_CREATOR_CURRENCY`, atomic two-phase validation, production block on test policies via `501 TEST_POLICY_FORBIDDEN_IN_PRODUCTION`), 8 new `FinancialReconciliationService` integrity checks, currency-separated CEO/Creator/Payments/Escrow/Reconciliation APIs & UIs, and full workspace verification (**551 / 551 passed**: API `383 / 383` across `38` suites, Web `89 / 89` with `tsc -b && vite build` + `oxlint` 0 errors, Database `6 / 6`, Worker `36 / 36`, Mobile `19 / 19`, Backup `18 / 18`; default `watchtube` DB untouched & unmigrated; earlier `exit code 1` DB check verified as PowerShell quote-parse error and confirmed `exit 0`). Production DB rollout, Founder commercial split (`501`), future USD-to-RWF wallet converter design, and live provider/FX/MoMo/Airtel integrations remain `BLOCKED`.
- **Phase 6D / 6D.1:** Creator Earnings Experience, Statement Reconciliation, Financial Correctness & Withdrawal Safety — **Statements Engine, Escrow Ownership/Sync Guards, Export Gating, Creator Studio UI & Isolated PostgreSQL Proof (`COMPLETE_VERIFIED` for Repo & Isolated PostgreSQL; Production Migration, Withdrawal Policy & Live Rails `BLOCKED`):** Implemented `CreatorFinancialStatementService` (`apps/api/src/services/finance/creatorStatements.service.ts`), hardened `EscrowLifecycleService` (`escrow.service.ts` channel-ownership verification, partial-release rejection, atomic CAS status update, direct unscanned `getHoldByIdWithHistory` / `getHoldByClaimIdWithHistory`), ownership-enforced `/api/v1/wallet/*` routes (including `/statements/export`, `/transactions/export`, `409 STATEMENT_UNRECONCILED` authoritative export gating with `?mode=transactions` raw fallback, `X-Export-*` metadata headers, `503` fail-safe DB error propagation), and Studio UI (`CreatorStudioWallet.tsx`, `CreatorStatementsPanel.tsx`, `CreatorTransactionDetailDrawer.tsx`, `CreatorEarningsBreakdownPanel.tsx`, `CreatorEscrowPanel.tsx`, `CreatorWithdrawalReadinessPanel.tsx`, `MonetizationPage.tsx`) exposing honest `Unavailable` pending earnings (never `$0.00`), separated available/restricted-escrow/pending-payout/ledger-position totals, full untruncated cross-table reconciliation checks, explicit readiness axes (`accountEligible`, `monetizationEligible`, `payoutMethodAvailable`, `policyConfigured`, `withdrawalRequestEligible`, `paymentProcessingConfigured`, `paymentExecutionAvailable`, `founderApprovalRequired`), statement-discrepancy withdrawal blocking, OWASP whitespace+formula CSV neutralization, and explicit unmigrated-schema capability limitation banners. Verified across full monorepo (**564 / 564 passed**: API `394 / 394` across `39` suites including `creator-financial-experience.test.ts` Tests 1–10 + isolated migrated PostgreSQL Test 4B in `db-settlement-multi-currency-integration.test.ts`; Web `91 / 91` with `tsc -b && vite build` + `oxlint` 0 errors including `creatorFinancialDashboard.test.mjs`; Database `6 / 6`; `@watchtube/types` exit 0; Worker `36 / 36`; Mobile `19 / 19`; Backup `18 / 18`; default `watchtube` DB untouched & unmigrated). Next logical development phase: **Phase 7 — Viewer Experience & Creator Studio Verification** alongside DBA/Founder governance sign-off on staged migration rollout and commercial policies.
- **Phase 7:** Viewer Experience & Creator Studio End-to-End Reliability (**Code Hardening & Automated Contracts `COMPLETE_VERIFIED`; Live Populated DB & Live R2 Playback `BLOCKED`**): Hardened moderation/copyright boundaries (`publicContent.ts`, `index.ts`, `channel.route.ts`), refactored `interaction.route.ts` and `analytics.route.ts` (UUID/cursor checks, trimmed comments, SHA-256 `ipHash`, clean Prisma `OR`), fixed `SearchPage.tsx` single-`@` handles, `WatchPage.tsx` state resets & `401`-safe telemetry flush, `ShortsPage.tsx` `hls.js` playback/keyboard/drawer/Post button/like hydration, `VideoPlayer.tsx` ad state isolation & HLS recovery, `studioApi.ts` empty comments compatibility, and `UploadModal.tsx` thumbnail upload await ordering. Verified across full monorepo (**571 / 571 passed**: API `398 / 398` across `39` suites, Web `94 / 94` with build & `oxlint` 0 errors, Database `6 / 6`, Worker `36 / 36`, Mobile `19 / 19`, Backup `18 / 18`, `@watchtube/types` exit 0). 2026-12-19 update: authenticated browser upload, real worker processing, publication to CDN, and browser HLS.js CDN playback were verified end-to-end on a local disposable account/video (see 2026-12-19 section); populated/staging seeded playback and broader edge cases remain unverified.
- **Phase 7.1:** Integrated Journey Verification, Browser Testing & Reliability (**Isolated Full-Stack + Chromium E2E with Loopback S3 Test Doubles `COMPLETE_VERIFIED`; Live R2 Browser Uploads & Live Seeded DB Playback `BLOCKED`**): Added `apps/web/tests/e2e/phase7-1-browser-journeys.test.mjs` (`playwright-core` Chromium `6 / 6` passing) and `apps/api/tests/phase7-1-integrated-journeys.test.ts` (`4 / 4` passing) running against isolated migrated PostgreSQL (`watchtube_phase7_1_*`), Redis `/15`, real FFmpeg/Sharp `@watchtube/worker`, Vite dev server, and loopback S3 (`WATCHTUBE_TEST_S3_ENDPOINT` + Playwright `https://media.watchtube.test/**`). Resolved confirmed integration defects: added `variants` selection to `/api/v1/feed/shorts` (`feed.route.ts`), added viewer `id`/`channel`/`variants` fields to owner `GET /api/v1/videos/:id` responses (`video-upload.route.ts`, `index.ts`) alongside keyed/null-safe `WatchPage.tsx` guards, fixed `VideoPlayer.tsx` & `ShortsPage.tsx` fatal HLS `MANIFEST_LOAD_ERROR` `hls.loadSource()` recovery + Data Saver/touch/comment isolation fixes, fixed `CommentsPage.tsx` `page=0`, `DashboardPage.tsx` mid-edit date range validation, `UploadModal.tsx` `verify-error` recovery, and `apiClient.ts`/`studioApi.ts` error/loopback handling; reduced Web `oxlint` warnings from 38 to 18 (`0` errors). Post-final-edit regression passed across the entire monorepo (**577 / 577** unit/API/worker/mobile/db/backup tests: API `403 / 403` across `39` suites, Web `95 / 95` with build & `oxlint` 0 errors, Database `6 / 6`, Worker `36 / 36`, Mobile `19 / 19`, Backup `18 / 18`, `@watchtube/types` exit 0, plus **6 / 6** Chromium E2E and `git diff --check` exit `0`; default `watchtube` DB untouched). 2026-12-19 update: authenticated local-app real-R2 upload, publication, and CDN playback succeeded on a disposable account/video with exact cleanup; populated/staging seeded playback and hosted deployment remain unverified.
- **Phase 7.2:** Confirmed Creator Studio `GET /videos/mine` returned the complete library and the web page filtered only after fetching it. Added bounded validated API pagination, owner-scoped channel/status/title filters, deterministic order, and Studio search/page controls. API validation regressions and isolated Chromium/PostgreSQL checks cover boundary paging, no duplicate rows, and title search. The phase closes this scoped defect only; no overall Viewer/Creator completion claim is made. 2026-12-19 update: real R2 upload/CDN playback was subsequently verified in the local disposable authenticated browser journey; populated/staging data and device/low-bandwidth checks remain unverified. Full API rerun passed 404/404 across 39 suites, 0 failures and 0 skips. Full run evidence is in `WATCHTUBE_PROGRESS.md` and `WATCHTUBE_TASK_LOG.md`.
- **Phase 8:** Mobile application device testing, Shorts player integration, and app store release packaging.
- **Phase 9:** Production security auditing, performance load testing, SLO alerts, and clean-machine disaster recovery rehearsals.
- **Phase 10:** Final launch checklist sign-off and public release.

---

## 7. RISK REGISTER & ACTIVE BLOCKERS

| Risk / Blocker ID | Severity | Description | Current Status | Remediation Plan |
|---|---|---|---|---|
| **RISK-R2-CRED** | **CRITICAL** | Raw credentials committed in working tree `apps/api/.env.example`. | Active / Unverified | Verify owner rotation of Cloudflare keys; purge secrets from tracked example templates; re-scope bucket access. |
| **RISK-FFMPEG** | **HIGH** | Worker `media:check` reports FFmpeg and FFprobe unavailable on Windows host. | Active / Blocker | Install and configure certified FFmpeg/FFprobe binaries on developer/worker machine and add to PATH. |
| **RISK-ADS-NONCE** | **HIGH** | Advertising telemetry relies on `InMemoryAdTelemetryNonceStore`, failing across multi-instance API deployments. | Identified / Staged | Implement distributed atomic replay prevention via Redis `SET ... NX EX` or database unique constraint. |
| **RISK-DB-MIG** | **HIGH** | 3 unapplied migrations exist locally: Shorts Rate, Company Administration, and Advertising Lifecycle. | Staged / Pending | Review migration SQL, execute in isolated local database, update Prisma schema, and regenerate client. |
| **RISK-PAYOUT** | **HIGH** | Rwanda Mobile Money payouts return 501; no sandbox client or webhook verification exists. | Staged / Blocked | Implement MTN MoMo and Airtel Money API clients with idempotency keys and webhook signature validation. |
| **RISK-AUTH-LIVE** | **MEDIUM (narrowed)** | Local disposable authenticated Creator login, cookie round trip, and protected upload/Studio/telemetry calls verified end-to-end (2026-12-19); token refresh/logout and a populated non-production account round trip remain untested. | Local disposable verified / Staging-populated pending | Verify session refresh/logout and populated non-production login flows after owner approval; no production credentials were used. |
| **RISK-R2-WRITE-PERM** | **HIGH (resolved locally)** | Earlier root-token writes returned 403 `AccessDenied`; after the owner's credential update, the 2026-12-19 local authenticated browser journey completed presigned browser PUT, API `HeadObject` verification, real worker processing, Studio publication, CDN delivery, and HLS.js playback against the existing buckets with all 29 disposable objects removed. No credentials or CORS were changed during verification. | Local browser-to-playback resolved / Hosted & populated rollout pending | Keep existing credentials/CORS unchanged; verify hosted worker and populated/staging workflow under separate owner approval. |
| **RISK-VERCEL-ARCH** | **LOW** | Vercel SPA direct navigation resolved via apps/web/vercel.json; API exports app with guarded listener and zero-config function adapter for Vercel/container parity; Worker containerized. | Resolved / Implemented | apps/web/vercel.json verified with automated routing test; apps/api/api/index.ts & apps/api/vercel.json verified for Serverless Function discovery; apps/api/src/index.ts exports app and skips app.listen on VERCEL; atomic Redis Lua rate-limiting implemented; Worker Dockerfile & CI workflow authored. |

---

## 8. DOCUMENTATION RECONCILIATION COVENANT

All updates to the WatchTube platform must maintain strict consistency across all four source-of-truth documents. No status may be advanced to `COMPLETE_VERIFIED` in any document without recorded evidence in `WATCHTUBE_PROGRESS.md` and alignment with this master plan.
