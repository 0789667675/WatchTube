# WatchTube technical delivery report

8 December 2026 · Source-only implementation and local verification.

The accompanying `WATCHTUBE_UNIFIED_NEXTJS_SOURCE.zip` contains the full project, the controlling master specification, per-file changes, inventories, and exact verification evidence. No deployment or production modification was performed.

---

# WatchTube unified Next.js implementation

Implementation date: 8 December 2026. Scope: source changes and local verification only. No deployment, production schema/data write, DNS/traffic change, service purchase, credential rotation, live R2 configuration change or paid AI request occurred.

## What changed

WatchTube now has one principal full-stack Next.js application in `apps/app`. It retains the original React product screens, pure-black/cyan design, domain services, financial rules, revocable sessions, staff authorization and API contracts. Native App Router pages/layouts own navigation. Node route handlers invoke the shared Express composition in memory; they do not call a Render API or start a separate HTTP server. The legacy API listener and Vite verification host remain for review and rollback; they have not been deleted.

The dedicated worker remains a separate BullMQ/FFmpeg/email process. Web liveness and ordinary browsing/account/Studio requests do not depend on it. Uploads remain direct to private R2 storage, with server validation and asynchronous processing. Existing deterministic recommendations and keyword search remain authoritative.

The new provider-neutral AI package supplies validated contracts, replaceable adapters, consent, request budgets/quotas, timeouts/retries, circuit breaking, cache/deduplication and privacy controls. Its authenticated creator-assistant UI is integrated, editable and non-publishing. The shipped application deliberately has no live provider; it returns an honest unavailable result. Media analysis/moderation are contracts-only and semantic/vector activation remains future work. This is an AI-ready foundation, not a claim of live AI capabilities.

## Security and reliability changes

- Split API composition from listener/connection/shutdown lifecycle. Redis request producers connect lazily with bounded timeouts; worker consumers retain persistent semantics.
- Preserve JSON/raw webhook bytes, repeated query parameters, HttpOnly cookies and response statuses across the Next transport. Enforce the existing 100 KiB body boundary before buffering; large media goes directly to R2.
- Enforce same-origin cookie mutations against the configured public origin (including reverse-proxy/internal Next URLs) and explicit cross-origin rules, no-store API responses and correlation/timing headers. Production sessions require persistent session IDs; legacy sessionless JWTs are rejected.
- Add shared production authentication admission limits through Redis. Fix the existing failed-login accumulator, which previously erased failures while checking retry status. Redis protection failure closes sign-in admission; this is separate from worker availability.
- Remove hard-coded private staff URLs from source, tests and historical documents. Private Next routes resolve server configuration; authorized staff obtain only their own link after authentication. API role checks remain authoritative. Existing private values must come from the owner's secure configuration.
- Replace the multi-channel chooser with a display of the single owned channel. The existing database unique index already enforces one account/one channel; no new ownership migration was introduced.
- Connect password-reset and verification requests to the durable outbox. Missing origin/SMTP configuration returns an explicit unavailable response. Unified request handlers persist messages for the worker and do not start background sends. Idempotent dispatch no longer also makes a duplicate direct transport call.
- Implement real optional SMTP transport with TLS, bounded timeouts, recipient acceptance checks and sanitized errors. Unconfigured delivery leaves mail pending. No external email was sent.
- Harden worker redelivery/generation handling, failure reconciliation, shutdown, scratch cleanup, streaming errors and health reporting. Missing video/storage prerequisites no longer prevent independent email processing.
- Fix referenced/cleared deadlines in payment operations so awaited timeout handling completes instead of silently losing its event-loop handle.

## Database and storage findings

The existing Neon database was inspected in an explicit read-only transaction. It has 40 public tables, 12 applied migrations and the existing unique channel-owner index. The source already contained a thirteenth financial-settlement migration not applied to Neon. All chronological migrations and Prisma schema were preserved unchanged.

Local testing exposed a defect in the pre-existing proposed financial hardening script: CREATE TABLE IF NOT EXISTS skipped its CHECK constraints after the newer Prisma migration had already created those tables. The proposed-only script now adds 17 checks idempotently. Regression tests assert their presence and rejection behavior. This proposal was exercised only in disposable local databases; neither it nor the pending source migration was executed against Neon.

Existing Redis responded to read-only PING/INFO over TLS. Its billing plan, persistence/no-eviction policy, quotas and reachability from eventual Vercel/Render hosts remain unverified. No live queue writes were made during inspection.

Live R2 verification was blocked by missing account endpoint and public-media configuration. The existing bucket defaults and direct-upload/security contract are preserved; local loopback S3 and real FFmpeg integration tests verify the source pipeline. Those tests do not prove live bucket/CORS permissions. No bucket, policy, credentials or lifecycle setting was changed.

## Verification and evidence

`TEST_RESULTS.md` is the result ledger. `evidence/` contains exact commands, timestamps, exit statuses and raw outputs, including unsuccessful intermediate runs. Current claims use current runs, not historical counts in retained root documents. The final verification passed 440 API, 121 frontend, 54 worker, 39 AI, 9 Next, 16 database and 23 mobile-contract tests (702 package tests in total). The final browser run passed 19 journeys and six automated accessibility scans with zero reported WCAG A/AA violations or runtime errors. The complete root build and latest Next production build passed. Frontend lint retains 25 existing warnings and zero errors. These results do not certify live external integrations.

The standalone build and browser checks use a separate loopback database with clearly named local fixtures; no production-looking content was seeded or production data copied.

Test changes preserve assertions and security intent. The legacy RWF attribution fixture explicitly declares RWF because new wallets now correctly default to USD. A raw SQL negative test supplies required ID/timestamp fields so it reaches the intended currency CHECK. Private-route tests now verify configuration validation/no defaults using synthetic paths. One-channel copy assertions were updated and a no-selector assertion added. Original worker tests are byte-for-byte unchanged. No tests were removed or disabled to obtain a pass.

Build failures and intermediate defects remain recorded: the first worker run exceeded an artificially small heap; the initial API baseline lacked required local services; initial Next builds exposed native-module externalization and test typing issues; local finance tests exposed fixture and proposed-check defects; a worker DB run exposed startup coupling to absent R2; browser verification initially lacked a required signing secret in its isolated environment and then exposed public-versus-internal-origin comparison, now corrected with a regression test; a later mobile header overflow was corrected and verified in the final browser run. See the result ledger for their resolution and any remaining limits.

## Material file changes

The complete machine-readable per-file list is `FILE_CHANGES.json`, compared to the uploaded source checksums because the upload contained no Git history.

| Area | Purpose |
|---|---|
| `apps/app/**` | Principal Next pages/layouts, middleware transport, native health, server-only private routes, navigation bridge, AI UI, assets, runtime tests and source Vercel configuration |
| `apps/api/src/application.ts`, `index.ts`, `types/application.d.ts` | Reuse one domain composition without server/listener side effects; preserve legacy entrypoint |
| API runtime/auth/security/email/payment files | Lazy queues, shared auth admission, persistent session enforcement, durable email, real SMTP, timeout repair |
| `apps/web/src` affected layouts/auth/config | Preserve product screens with SSR-safe theme state, one-channel UI, safe staff links, form labels/link accessibility and mobile Studio layout |
| `apps/worker/**` | Queue lifecycle/recovery, truthful delivery, shutdown/health and isolated runtime regression evidence |
| `packages/ai/**` | Governed optional provider boundary, deterministic discovery helpers, contracts and local fake-provider tests |
| `packages/database/prisma/proposed_multi_currency_migration.sql` | Proposed-only additive CHECK repair; requires separate live execution approval |
| Tests | New migration/security/runtime regressions and narrowly corrected fixtures; original protections retained |
| Root package scripts/lockfile, README/AGENTS | Dependency build order, Node/pnpm setup and principal runtime instructions |
| Historical docs | Private-path redaction and preserved historical context; not competing current specifications |
| `reports/**`, `tools/verification/**` | Discovery, mapping, reproducible verification commands, current evidence and release review |

Secrets, local metadata, dependency caches and generated build output are excluded from the ZIP. Original input files remain preserved in the workspace. The source archive is scanned against the supplied credential values and known private paths, and its ZIP integrity is verified.

## Gate assessment and remaining release work

This delivery is a source candidate for review, not a production-readiness certification or cutover approval.

- Discovery/mapping: complete source inventory and shared-route mapping. Live R2 verification remains blocked by missing configuration.
- Architecture/local compatibility: Next production build and local services verified. Deployment-specific tracing/runtime behavior still needs approved staging verification on the actual Vercel plan.
- Functional parity: existing backend/frontend/worker tests preserved and exercised; new Next browser journeys cover core account/creator behavior. Full privileged browser workflows and live external integrations need approved staging accounts/configuration.
- AI foundation: locally tested, optional and failure-isolated. No live provider, durable production usage-store implementation, vector infrastructure, transcription or automated moderation execution is claimed.
- Release: review the pending financial schema and proposed constraints; verify existing R2 configuration, SMTP delivery, Redis persistence/limits, hosting capacity/cost, monitoring/alert delivery and full mobile/staff/media journeys before release.
- Queue limitations: database state and Redis enqueue are not one atomic transaction; repair of orphan processing records requires reconciliation. BullMQ/SMTP remain at-least-once. Stronger fencing for overlapping encoders and expired email leases, global encode deadlines, Docker validation and forced-stall recovery testing remain documented in the worker report.

The complete operating/review documents are `ARCHITECTURE.md`, `MIGRATION_MAP.md`, `DATABASE_AND_R2.md`, `WORKER_REPORT.md`, `AI_REPORT.md`, and `RELEASE_CHECKLIST.md`. The uploaded unified master specification remains the single controlling document. Any production deployment, migration, environment/DNS change, hosting purchase or AI activation requires separate owner authorization.

---

# Current verification results

All runs were performed on 8 December 2026 in the local workspace using Node 22.23.5 and pnpm 10.30.3. Compilers, integration suites and the browser were serialized for memory limits. Live credentials were never loaded into tests/builds. Local database tests used guarded loopback connections and disposable databases; Redis tests used loopback isolation; media tests used real FFmpeg and loopback S3 fixtures.

## Final package results

| Check | Command | Result / evidence |
|---|---|---|
| API regression/security/integration | `pnpm --filter @watchtube/api test` | 440 pass, 0 fail/cancel/skip; `evidence/api-regression-delivery-final.log` and `.json` |
| Retained frontend | `pnpm --filter @watchtube/web test` | 121 pass, 0 fail/skip; `evidence/web-regression-responsive-final.log` and `.json` |
| Worker, isolated DB + Redis + FFmpeg | `pnpm --filter @watchtube/worker exec node scripts/test-isolated.cjs` | 54 pass, 0 fail/skip; `evidence/worker-isolated-final.log` and `.json` |
| AI foundation | `pnpm --filter @watchtube/ai test` then `pnpm --filter @watchtube/ai typecheck` | 39 pass, 0 fail/skip; exact output/commands in `AI_REPORT.md`. Fake providers only; no paid calls |
| Next transport/runtime/security | `pnpm --filter @watchtube/app test` | 9 pass, 0 fail/skip; `evidence/next-tests-origin-final.log` and `.json` |
| Database package | `pnpm --filter @watchtube/database test` | 16 pass, 0 fail/skip; current-session baseline `evidence/baseline-db-test.log`; package runtime unchanged |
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

---

# Unified application architecture

The principal application is `apps/app` (`@watchtube/app`), Next.js 16.5.1 App Router, Node.js 22. The existing React product components remain in `apps/web/src` and are imported by real App Router pages and layouts. Next owns URLs, navigation, parameters, route errors and loading states; `apps/app/lib/navigation.tsx` adapts the small navigation API consumed by existing components. There is no BrowserRouter or Vite server in the new runtime. The legacy web workspace and its tests remain available for parity review.

All ordinary API requests run inside Next Node route handlers. Domain entrypoints under `app/api/v1` share a bounded Web Request / Node middleware transport. `serverless-http` adapts request and response objects in memory; it does not open an HTTP listener, contact Render, or proxy to the old API host. Domain routers, repositories, policies and financial logic remain one implementation in `apps/api/src`. The new `application.ts` composition module is imported internally; the old `index.ts` listener and Vercel entrypoint remain for regression testing and rollback review. Do not deploy both as principal APIs.

Native Node dependencies remain server-only and external to Webpack. The app does not import any worker module. `GET /health` and `/api/v1/health` return web-process liveness independently of database, Redis, storage or worker health. Readiness checks database access and reports storage/queue degradation separately. Redis connections are lazy with bounded connection/command timeouts. Only queue/advertising/auth-abuse operations request Redis connectivity; no Render health request is part of ordinary application routing.

The original upload contract is preserved: draft → signed direct private-R2 upload → server object validation → persisted upload/processing state → idempotent BullMQ job → separate worker processing → existing review/publish lifecycle. The API never runs FFmpeg and does not accept large video bodies. The transport rejects bodies over the original Express 100 KiB JSON boundary. Raw webhook bytes and multiple Set-Cookie headers are preserved.

Sessions retain database revocation and account/role checks. Set WATCHTUBE_PUBLIC_ORIGIN to the exact canonical browser origin. The unified transport rejects cookie-authenticated mutations without a matching configured public Origin (not an internal proxy URL), rejects unauthorized cross-origin mutations, and returns no-store API responses. Unified session cookies use SameSite=Lax; the legacy cross-origin cookie policy remains available outside the unified app. Production rejects old JWTs without a persistent session ID. A shared Redis admission limit protects production auth routes across instances and fails closed if that protection is unavailable. The existing per-account failed-login policy remains, with its accumulation bug fixed. Redis downtime can therefore temporarily prevent protected sign-in attempts; worker downtime does not.

Private staff routes are resolved on the server from existing environment configuration, with no literal fallback URLs in the new app. Their paths are not embedded in public client bundles. After authentication, authorized staff can receive their own portal link. All privileged API operations still apply role/permission checks; a private path is not an authorization mechanism. Existing founder-only finance, three partner seats and assigned moderator controls remain in the domain layer.

One-channel ownership is already enforced by the source Prisma model and existing database unique index. No new migration is needed for that rule. UI selectors now display the account's channel rather than offering channel switching; anomalous legacy multi-channel data is flagged for review rather than normalized destructively.

AI is optional. The protected creator-assistant route validates input and channel ownership, then calls the provider-neutral service. The shipped runtime has no provider configured and makes no external AI calls. Its UI reports unavailable status without altering content. Suggestions, when an approved adapter/store is injected, are editable and never published automatically. Existing deterministic recommendations and keyword search remain authoritative. See `AI_REPORT.md` for implemented safeguards versus contracts-only and planned capabilities.

References consulted during implementation:
- [Next.js Vite migration guide](https://nextjs.org/docs/app/guides/migrating/from-vite)
- [Next.js App Router route handlers](https://nextjs.org/docs/app/api-reference/file-conventions/route)
- [Next.js server external packages](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverExternalPackages)
- [serverless-http upstream documentation](https://github.com/dougmoscrop/serverless-http)

Unified email dispatch persists to the existing outbox and returns explicit queued status; request handlers do not launch asynchronous delivery. The worker performs delivery. Password reset/verification have durable callbacks and fail honestly when SMTP/public-origin configuration is missing.

---

# Route and feature migration map

`ROUTE_MAPPING.json` lists every statically declared literal HTTP method/path and mount in the route modules and unified composition (220 declarations at inventory time). Router-relative paths compose with the mount entries; they are not 220 distinct public endpoints. `FUNCTION_MAPPING.csv` provides the required responsibility/current location/target/status/evidence/remaining-risk columns for the same declarations. `SOURCE_INVENTORY.json` inventories source, domain services, native pages, worker modules and all migrations. Original discovery evidence remains in `API_ROUTE_INVENTORY.json` and `DISCOVERY.md`.

All ordinary `/api/v1/*` routes resolve through Next Node route handlers to the shared `apps/api/src/application.ts`. A fallback handler preserves inline endpoints and existing aliases. This is in-process middleware adaptation, not an HTTP proxy or separate API service. The exact same domain routers are exercised by the API regression suite. The Next transport suite verifies byte/cookie/CSRF behavior and protected-route denial. Browser journeys exercise registration, login, channel onboarding and Studio through the built Next server. This does not claim every privileged UI action was browser-tested.

| Existing web path/view | Principal Next route | Status and evidence |
|---|---|---|
| Home | `/` | Existing HomePage, header, sidebar, search and empty states; browser home checks |
| Search | `/search` | Existing keyword retrieval; browser query navigation and API feed tests |
| Subscriptions / trending / for-you | `/feed/subscriptions`, `/feed/trending`, `/feed/for-you` | Existing personalization, interaction and deterministic diversity ranking retained; feed tests |
| Shorts | `/shorts`, `/feed/shorts` | Same ShortsPage and existing short eligibility/feed logic |
| Watch | `/watch/[id]` | Existing player, engagement, ad delivery and visibility checks; existing loopback media integration |
| Channel | `/channel/[handle]` | Same profile, metadata and public visibility checks |
| Account | `/profile` | Existing authenticated account; browser reload/logout and API session tests |
| Sign-in / registration | `/auth/login`, `/auth/register` | Real native routes, retained forms, persistent sessions; browser journeys |
| Password reset / email verification | `/auth/reset-password`, `/auth/verify-email` | Retained secure token flows; new durable outbox callbacks and explicit unavailable response if delivery lacks configuration; no live email sent |
| Staff invitations | `/auth/accept-invite`, `/auth/accept-moderator-invite` | Existing invitation validation and account binding; original route tests |
| Studio overview | `/studio` | Existing real analytics, date filters and honest empty states; browser navigation |
| Studio content | `/studio/content` | Existing upload/edit/direct-storage/retry/publish UI; one-channel selector removed; API+worker loopback media suite |
| Studio comments | `/studio/comments` | Existing ownership, moderation and pagination; creator comments tests |
| Studio monetization | `/studio/monetization` | Existing manual WTP application/reapplication and finance views; original financial suites |
| Studio settings | `/studio/settings` | Existing channel/profile/password/image settings; native route and API tests |
| Founder entry + portal | Server-configured private path | Native server resolver, existing dedicated founder entry; existing founder/security tests, no path values embedded |
| Partner-admin portal | Server-configured private path | Existing fixed partner roles and operations; staff/RBAC tests |
| Moderator portal | Server-configured private path | Existing scoped assignment queues; moderator lifecycle/permission tests |
| Older AdminDashboard / RevenuePage / ShortsRateSettings components | Retained in source and respective portal composition | No new public route; no removal of domain behavior |
| Creator assistant (new) | `/studio/assistant`, `/api/v1/ai/creator-assistant` | Authenticated ownership check, validated consent/input, optional provider foundation; shipped unavailable fallback, no paid activation |
| Web health / readiness | `/health`, `/ready`, `/api/v1/health`, `/api/v1/ready` | Liveness independent of worker; readiness reports dependency state |

The queue remains `video-transcode` / `processVideo`; version 1 is optional and existing payloads remain compatible. Persistent consumers, FFmpeg and SMTP outbox delivery run in the worker only. Worker process health is separate from web liveness.

Intentional contract/security changes: production rejects sessionless legacy JWTs; cookie mutations require matching Origin; 100 KiB request body limit is enforced before middleware; same-origin cookies use SameSite=Lax; production auth admission uses shared Redis and fails closed when unavailable; private paths have no source defaults; reset/verification requests fail honestly when delivery is unconfigured. Existing mobile bearer-token clients retain the API surface; they must use database-backed sessions as issued by the current login flow.

AI statuses are detailed in AI_REPORT.md: deterministic recommendation and keyword baselines are operational existing features; optional metadata search/reranking helpers and creator suggestion service are implemented but not activated; vector storage, live provider integration, transcription and consequential moderation execution remain planned/contracts-only.

---

# Database and storage compatibility

Neon was inspected with an explicit READ ONLY transaction and statement timeout. Only migration, table, column, constraint and index metadata was read; no application records were copied. Full sanitized metadata evidence is in `DATABASE_READ_ONLY_EVIDENCE.json`.

The existing database has 40 public tables and 12 applied migrations. All applied migration names match the source history. The source contains one additional migration: `20261208113000_add_financial_settlement_currency_schema`. It remains unapplied to Neon. This is a pre-existing source/live difference, not a migration introduced by this work. Financial feature compatibility must be assessed against the existing schema-capability checks, and the pending migration requires separate owner approval before any live execution. The Prisma schema and all 13 chronological migration files are unchanged. Local regression testing found that the pre-existing proposed hardening SQL used CREATE TABLE IF NOT EXISTS, which omitted CHECK constraints when the pending Prisma migration had already created those tables. The proposed-only SQL now adds its 17 table CHECKs idempotently for either starting state, with regression assertions for their presence. It was executed only in disposable local databases. Review this proposal and existing-data preflight separately before any live execution.

The live `Channel_userId_key` unique index is present, matching the one-account/one-channel Prisma rule. Metadata inspection of constraints alone did not list this index, so pg_indexes was checked separately. No duplicate cleanup or data change was performed.

The Prisma client retains the existing process-global reuse and environment normalization. Vercel runtime should use the existing pooled Neon connection, with the existing direct connection reserved for separately approved schema operations. Confirm connection limits and TLS against the actual Vercel plan before release. `SERVICE_COMPATIBILITY_EVIDENCE.json` records pooler/TLS configuration flags without URLs or credentials.

A separate loopback PostgreSQL database and role were created solely for verification. Existing migrations were applied there, and integration suites create disposable local databases. Those actions did not target Neon. No test or production build loads the uploaded `secret.env` automatically.

R2 source inspection confirms the established raw/public bucket defaults, private direct uploads, signed intent/confirmation flow, ownership checks, content-size/type validation and public-media lifecycle. No live bucket, access, CORS, credentials, lifecycle or endpoint configuration was changed.

Live R2 configuration verification remains blocked: the uploaded credentials do not include the account endpoint/account ID and public-media URL. Credentials alone cannot establish which endpoint or public delivery configuration is authoritative. The signing/storage contracts are verified through existing unit and loopback S3 tests; those are not proof of live R2 CORS or bucket permissions. Obtain the existing configuration through the owner's approved secret-management path before release, then perform a separately authorized end-to-end media check. Do not recreate buckets.

The supplied Redis endpoint was identified as Upstash and verified with read-only PING and INFO over TLS. No queue keys were created or altered during the live inspection. Its existing billing plan, command budget, persistence policy, eviction setting and network reachability specifically from Vercel/Render remain release checks. BullMQ consumers require persistent TCP/TLS Redis connectivity; the supplied REST URL/token is not a substitute. Upstash documents BullMQ support, while BullMQ requires no-eviction semantics and different retry behavior for request producers versus persistent workers. [Upstash BullMQ integration](https://upstash.com/docs/redis/integrations/bullmq), [BullMQ connections](https://docs.bullmq.io/guide/connections).

---

# Worker audit and repair

Scope: source-only inspection and repair of `apps/worker`, 8 December 2026. No deployment, paid provider activation, production database/Redis/R2 requests, infrastructure changes, schema changes, or producer edits were performed by this worker task. Main agent installed local verification tools; optional queue tests use only loopback Redis with a unique disposable namespace.

## Discovery baseline

The worker is a distinct Node/TypeScript BullMQ process with no HTTP listener. It consumes `video-transcode` / `processVideo`, performs FFprobe inspection, poster/thumbnail extraction and a three-rendition FFmpeg HLS pipeline. It writes intermediate derivatives to the **private raw bucket** under `processing/<videoId>/`; publication/promotion is outside the worker. Source raw objects are never deleted by this worker. The existing Dockerfile packages FFmpeg/FFprobe, runs as non-root and uses dumb-init. A separate database-backed email outbox poller also runs in this process; email is not a BullMQ queue.

Retained strengths: private media ownership validation; fresh `mkdtemp` scratch per attempt with contained cleanup; conditional status transitions preserving moderation and creator thumbnails; video variants updated under PostgreSQL transaction advisory locks; three attempts with exponential backoff already configured by the API; storage SDK retry limit of three; no normal web request waits for transcoding.

Baseline findings before edits:

- Completed redelivery throws even when database completion succeeded but the queue acknowledgment was lost.
- Old processing generations were not checked; guarded terminal status updates did not include the generation.
- Concurrent SIGINT/SIGTERM shutdown calls could return early and call `process.exit(0)` before the first drain completed. Video work continued to be accepted while email shutdown was awaited; Prisma was not disconnected.
- A terminal BullMQ stall bypassed the processor catch, potentially leaving database status `PROCESSING`.
- Raw SDK, Prisma and FFmpeg errors were printed and persisted through queue errors. Input object keys and scratch paths were printed unnecessarily.
- Every FFprobe failure was treated as invalid media, including process or filesystem outages.
- SMTP is a stub that returned success without delivery. Console fallback also returned success. Both could incorrectly mark emails `SENT`; `MOCK_EMAIL` could select fake delivery in production.
- Email claim update omitted `nextAttemptAt`, permitting a claim candidate that had just been rescheduled to be claimed early.
- Missing R2 configuration stopped the whole worker before starting the independent database-backed email poller. The original automatic-start integration test exposed this when a local database became available.
- No process health snapshot existed. No public worker API exists or was added.

The starting source was copied to a temporary baseline directory before worker edits. Git was unavailable during initial discovery, so no Git cleanliness claim is made; main agent owns repository inventory. Main agent reserved compiler memory during its baseline. Baseline and final worker execution evidence is recorded below when available.

## Changes and mapping

| Existing responsibility | Current / target location | Result | Evidence / limit |
| --- | --- | --- | --- |
| Video queue consumer | `apps/worker/src/worker.ts` | Preserved separate worker | No HTTP server |
| Queue contract | `apps/worker/src/jobContract.ts` | Added named constants, strict shape validation, optional version 1 | Legacy payload accepted unchanged |
| Media lifecycle | `apps/worker/src/worker.ts` | Completed/deleted/obsolete deliveries acknowledged without media writes; stale generation guarded in READY/FAILED updates | Local processor regression tests; no live queue claims |
| Failure recovery | `apps/worker/src/worker.ts` | Failed-event reconciliation also handles terminal stalls; transient probe errors retry | Reconciliation test; database outage reconciliation remains an operator concern |
| Worker shutdown | `apps/worker/src/worker.ts` | Shared promise; stop both consumers immediately; drain jobs and reconciliation; disconnect Redis and Prisma; failure exit code | Concurrent-shutdown regression test |
| Independent email startup | `apps/worker/src/worker.ts` | Missing R2/media dependencies disable video consumption while the database email poller starts and stays alive | Original database automatic-start test retained; no live storage credentials used |
| Operational health | `apps/worker/src/worker.ts` | Exported local snapshot and 30-second log heartbeat | Process observations only, not dependency uptime proof |
| Temporary/storage cleanup | `apps/worker/src/worker.ts`, `services/storage.service.ts` | Preserved attempt cleanup; upload stream explicitly destroyed on success/error | Processor cleanup test |
| Email delivery | `services/email/transports.ts`, `types.ts`, `emailOutbox.service.ts` | Implemented optional Nodemailer SMTP, TLS and bounded cancellation; acceptance-based success; missing configuration leaves messages pending; production mock selection blocked | Injected SMTP acceptance/rejection tests; no external send |
| Email claims | `services/email/outboxRepository.ts` | Atomic claim rechecks due time; each message is claimed immediately before delivery | Original concurrent claim test passed against the disposable local database |
| Container source | `apps/worker/Dockerfile` | Node 22 to match verification; includes new Next/AI manifests for workspace resolution | Docker build not run |
| Tests | `apps/worker/tests/worker.lifecycle.test.ts`, `worker.queue.integration.test.ts`, `package.json` | Added focused lifecycle coverage; all original tests retained | Exact results below |

Added pinned `nodemailer` 10.6.4 (bundled types, Node >=20) through the main agent-owned lockfile/install workflow. SMTP behavior follows the [official SMTP transport documentation](https://nodemailer.com/smtp); installed package source confirms abort signals close the active SMTP connection. Existing public helpers and original tests were retained. `getPublicDomain` remains for compatibility but the processing path does not publish publicly.

## Queue contract and state semantics

Queue: `video-transcode`. Job name: `processVideo`. Version 1 payload: `{ videoId: UUID, rawStorageKey: "uploads/<owner UUID>/<upload UUID>", version?: 1 }`. Omitted version is the existing contract; other versions fail permanently without payload echoes. Worker verifies key equality with the video record and owner. Malformed jobs cannot mutate arbitrary video state.

Existing producer IDs are the video UUID for generation 1, then `<UUID>-retry-<processingAttempts>` for manual retries. Worker uses the durable processing generation to ignore recognized stale IDs. Legacy recovery IDs are preserved. Do not add timestamps/random IDs for ordinary repeated submission: stable IDs deduplicate queue creation.

The producer currently uses 3 attempts and exponential backoff starting at 1,000 ms (delays 1s then 2s). BullMQ **4.18.3**, inspected locally in `prepareJobForProcessing.lua`, increments `attemptsMade` on activation. Therefore the existing `attemptsMade >= attempts` terminal calculation is correct for this installed version and was preserved. Revalidate on a future BullMQ major upgrade.

Video remains `PROCESSING` while waiting, active, delayed for retry, or recoverably interrupted; the schema has no separate QUEUED status. A durable `READY_FOR_REVIEW` transition occurs only after all private derivatives and master playlist upload. READY does not mean PUBLISHED. Valid terminal failures move only the current `PROCESSING` generation to `FAILED`; moderation and other newer states are preserved. Invalid/foreign payloads fail in BullMQ without modifying a video. Deleted or no-longer-processing work is acknowledged as obsolete.

BullMQ is at-least-once delivery. Existing deterministic object names and advisory-locked variant upsert reduce duplicates. This is not an exactly-once guarantee for overlapping encoders after lock loss; see risks.

## Producer requirements for the main application

1. Preserve queue/name, payload and deterministic generation IDs above; optional `version: 1` can be adopted without breaking this consumer.
2. Preserve attempts/backoff and retained failed jobs for poison-job review. Do not silently delete failures.
3. Keep producer Redis setup lazy/optional in ordinary web paths, use bounded queue submission, and return a truthful unavailable response on timeout. A timeout does not prove enqueue failure; repeat the same generation ID.
4. Database PROCESSING transition and Redis enqueue are not an atomic transaction. Reconcile PROCESSING records with absent/failed jobs in an explicitly authorized operational procedure. The existing recovery utility currently uses the base UUID and omits retries/backoff; it must account for processing generations and retained completed/failed IDs before production use.
5. Generation/status updates should remain conditional under concurrent manual retry and moderation. Do not manually retry the old BullMQ job after incrementing the database generation; enqueue its new deterministic ID.
6. API has a duplicated email transport/service implementation. Main agent reports mirroring SMTP and one-at-a-time outbox claims, including stop-between-claims. This task did not edit API source; main owns its validation. Both consumers must preserve acceptance-based success and unavailable fallback.

## Environment names only

- Database: `WATCHTUBE_DATABASE_URL`, `DATABASE_URL`; `DATABASE_URL_UNPOOLED`, `WATCHTUBE_DIRECT_URL` are cleared by startup when the worker-specific least-privilege connection is selected. No migration commands belong in worker startup.
- Queue: `REDIS_URL` (including TLS via the configured URL scheme), or `REDIS_HOST`, `REDIS_PORT`.
- Storage: `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_RAW`; `R2_BUCKET_PUBLIC`, `R2_PUBLIC_DOMAIN`, `R2_BUCKET_PUBLIC_URL` remain recognized configuration/compatibility names. Processing only requires raw-bucket access.
- Runtime/media: `NODE_ENV`, `WATCHTUBE_TEMP_DIR`, `FFMPEG_PATH`, `FFPROBE_PATH`.
- Local safeguards/testing: `WATCHTUBE_LOCAL_ONLY`, `WATCHTUBE_ALLOW_EXTERNAL_SERVICES`, `WATCHTUBE_TEST_S3_ENDPOINT`, `MOCK_EMAIL`, `WATCHTUBE_RUN_QUEUE_TESTS`, `WATCHTUBE_TEST_REDIS_PORT`. Mock email is disabled by default in production. Local-only endpoint guards cover database, Redis and SMTP; do not supply live storage credentials to local tests. Queue integration tests hard-code a loopback host and create a unique disposable prefix.
- Email poller: `EMAIL_OUTBOX_INTERVAL_MS`, `EMAIL_OUTBOX_BATCH_SIZE`.
- SMTP configuration names from the existing design: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_FROM`. SMTP requires a host, valid port (default 587), explicit sender, and either both username/password or neither for an approved internal relay. Port 465 uses implicit TLS; other ports require STARTTLS. Do not activate real external SMTP until separately authorized. Configuration shape is not proof of provider reachability.

## Setup and recovery instructions (future approved environment)

1. Install the pinned pnpm workspace dependencies on a supported Node runtime; generate Prisma Client and compile `@watchtube/database`, then compile `@watchtube/worker`. Prisma Client generation/build is distinct from running migrations. None of these steps requires a database schema change.
2. Provide the existing least-privilege database connection and existing Redis/R2 configuration through secret environment management. Redis is a separate dependency; Render does not supply one implicitly. Confirm provider TLS/network access, durable storage/backup and no-eviction policy before release. Actual provider, availability, memory policy, billing and reachability were not inspected in this source-only task.
3. Install FFmpeg and FFprobe with H.264/AAC support and allocate sufficient CPU, memory and scratch storage for concurrency 2. Existing lock duration is 30 minutes with one stalled recovery; locks renew during processing. The Dockerfile now uses Node 22 and includes the new Next application / AI package manifests for workspace dependency resolution. It remains deployment source, not evidence of a built or deployed container.
4. Use `pnpm --filter @watchtube/worker media:check` and `storage:check` for configuration/tool checks. Storage check only validates names/configuration shape; it does not prove bucket access. Start with `pnpm --filter @watchtube/worker start`, or `dev` only with a dedicated local least-privilege database. Database configuration is required; absent R2 configuration or media tools disables video consumption but leaves independent email processing available. Restore video dependencies and restart to enable video consumption. No worker HTTP port is required.
5. Observe the queue-ready log and 30-second `Health snapshot` entries: phase, Redis connection, queue loop, email processor/delivery configuration, and last observed completion/failure timestamps. These are local observations, not promises that database or storage is healthy. No public health endpoint is added.
6. SIGTERM/SIGINT stops acquisition and waits for active media and email work. Configure the eventual host shutdown grace period to permit large jobs to finish. A forced host kill relies on BullMQ lock expiry/stalled recovery; no source upload is deleted.
7. On an exhausted/poison job, inspect its retained queue state and current video generation/status, fix the underlying dependency or media issue, then use the authorized application's manual retry workflow. Reconcile terminal failed jobs whose database failure update could not persist. Never blindly overwrite moderation states, clear Redis, or delete raw uploads.
8. Scratch directories left after a hard kill are not swept automatically. After confirming no worker attempt uses a directory, remove only abandoned UUID-attempt directories within the configured dedicated scratch base. Routine successful/failed attempts clean themselves. Do not delete the base or source objects.
9. Email remains pending while SMTP configuration is absent. The optional SMTP adapter sends only through Nodemailer, disables URL/file content loading and protocol logging, uses 10-second connection/greeting/DNS and 20-second idle timeouts, and aborts the whole send at 30 seconds. SENT means server recipient acceptance, not inbox delivery. A stable hashed Message-ID aids downstream correlation but cannot guarantee exactly-once SMTP delivery. Only a numeric provider response code is persisted on error. Confirm real provider authorization, sender/domain setup and lease behavior before activation; no paid send or external account change was performed here.

## Validation evidence

All verification on 8 December 2026, Node 22.23.5 / pnpm 10.30.3, shared Linux workspace. Initial baseline, compile and non-database commands use an empty inherited environment to avoid loading live credentials; worker `.env` was absent. Later database checks use only the dedicated local verification environment through the main verification recorder; the supplied secret environment was never read. Logs copied from temporary files are sanitized; recorder artifacts contain environment names only. Original test files were byte-for-byte preserved. Compiler/test execution was serialized under `flock /workspace/watchtube-input/compiler.lock` after the main agent opened the test slot.

- First baseline command (temporary original-source copy): `env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=test WATCHTUBE_LOCAL_ONLY=1 NODE_OPTIONS=--max-old-space-size=256 node -r ts-node/register --test --test-concurrency=1 tests/worker.reliability.test.ts tests/worker.emailOutbox.test.ts`. Exit 1: both test processes exhausted the artificial 256 MB JavaScript heap limit (SIGABRT). This was an environment failure, not a passing baseline. Log: `reports/evidence/worker-baseline-heap-failure.log`.
- Baseline retry, same original source and command with `NODE_OPTIONS=--max-old-space-size=512`, under the compiler lock: exit 0, **36 tests, 34 pass, 0 fail, 2 skipped**. Real FFmpeg MP4/audio and silent Short test passed. Two database integration tests skipped because no database connection was supplied. Log: `reports/evidence/worker-baseline.log`.
- Worker compile: `env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=test NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @watchtube/worker build`, under the compiler lock: exit 0, `tsc` completed. Log: `reports/evidence/worker-initial-build.log`.
- Updated complete worker suite: `env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=test WATCHTUBE_LOCAL_ONLY=1 NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @watchtube/worker test`, under the compiler lock: exit 0, **53 tests, 49 pass, 0 fail, 4 skipped**, duration 63.675 seconds. Two database-dependent originals skipped without a database; two opt-in Redis tests skipped in this run and are executed separately below. All 15 added lifecycle/SMTP tests passed. Real FFmpeg fixture passed. Log: `reports/evidence/worker-initial-updated-suite.log`.
- Opt-in loopback Redis tests: `env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=test WATCHTUBE_LOCAL_ONLY=1 WATCHTUBE_RUN_QUEUE_TESTS=1 NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @watchtube/worker exec node -r ts-node/register --test --test-concurrency=1 tests/worker.queue.integration.test.ts`, under the compiler lock: exit 0, **2 pass, 0 fail, 0 skipped**, duration 15.880 seconds. Verified actual BullMQ activation counts 1/2/3, retry exhaustion with retained failed job, active-job drain on close, and waiting work retained for recovery. Unique test Redis keys were removed in test cleanup; no ordinary application queue was consumed. Log: `reports/evidence/worker-redis.log`.
- Compile before independent-email-startup repair: same `pnpm --filter @watchtube/worker build` command and sanitized environment above, under the compiler lock: exit 0 (`tsc`). The generated output includes the final stop-between-email-claims behavior. Log: `reports/evidence/worker-pre-startup-build.log`.
- Suite after the stop-between-claims regression, with loopback Redis enabled: `env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=test WATCHTUBE_LOCAL_ONLY=1 WATCHTUBE_RUN_QUEUE_TESTS=1 NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @watchtube/worker test`, under the compiler lock: exit 0, **54 tests, 52 pass, 0 fail, 2 skipped**, duration 64.678 seconds. Both skips were the original database-dependent tests; all 16 new lifecycle/SMTP tests and both real Redis tests passed. Log: `reports/evidence/worker-unit-and-redis.log`.
- First local-database run: `WATCHTUBE_VERIFICATION_ENV_FILE=/workspace/watchtube-input/test.env node tools/verification/run-check.cjs worker-db-final pnpm --filter @watchtube/worker test`, under the compiler lock. Exit 1: **54 tests, 51 pass, 1 fail, 2 skipped**, duration 54.912 seconds. Redis opt-in tests were skipped. The real concurrent lease test passed; the original automatic-start test failed because missing R2 configuration prevented the independent email poller starting. This exposed and prompted the startup repair; the test was not weakened. Evidence: `reports/evidence/worker-db-final.log` and `.json`.
- Final isolated database + Redis verification: `WATCHTUBE_VERIFICATION_ENV_FILE=/workspace/watchtube-input/test.env node tools/verification/run-check.cjs worker-isolated-final pnpm --filter @watchtube/worker exec node scripts/test-isolated.cjs`, under the compiler lock. **Exit 0: 54 tests, 54 pass, 0 fail, 0 cancelled, 0 skipped**, duration 62.080 seconds. Real local database, Redis and FFmpeg enabled. Both original database tests passed unchanged, including automatic email startup with R2 absent and concurrent claim isolation. Evidence: `reports/evidence/worker-isolated-final.log` and `.json`, recorded 19:46:51–19:47:56 UTC. `apps/worker/scripts/test-isolated.cjs` requires `NODE_ENV=test` and `WATCHTUBE_LOCAL_ONLY=1`, validates database/Redis URLs are loopback, explicitly removes R2 credentials, points the test storage endpoint at unused loopback port 9, enables the queue tests and runs the complete worker suite. No real email or object storage request is needed. The dedicated verification file supplies environment names `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `JWT_SECRET`, `NODE_ENV`, `REDIS_URL`, `WATCHTUBE_DATABASE_URL`, `WATCHTUBE_DIRECT_URL`, `WATCHTUBE_LOCAL_ONLY`; values are never recorded here.
- Final compile after the independent-email-startup repair: `flock /workspace/watchtube-input/compiler.lock -c 'env -i PATH=/usr/local/bin:/usr/bin:/bin NODE_ENV=test NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @watchtube/worker build'`. **Exit 0**, `tsc` completed. Evidence: `reports/evidence/worker-final-build.log`.
- The worker package has no lint script; no worker lint pass is claimed.

## Remaining risks / release blockers

- No production start, Docker build, Redis forced-stall/restart integration, live R2 transfer, Neon write, or external email delivery was performed. The final suite exercised isolated local database and Redis; earlier skips are recorded above and are not counted as passes.
- If the database is unavailable while both processor and failed-event reconciliation attempt a terminal update, a video can remain PROCESSING. A durable cross-store reconciliation/outbox design is still needed; no schema change is introduced here.
- BullMQ job locks can expire during host/network failure. A still-running stale encoder can overlap a replacement and write deterministic private derivative keys. Generation guards prevent stale terminal state changes, but do not fence object writes. An approved attempt-scoped artifact publication/fencing design is needed for stronger guarantees.
- Email now claims one message immediately before sending, and SMTP aborts after 30 seconds against the default 60-second claim window. Existing leases still lack renewal/fencing if a process or database stalls beyond that window. Shutdown finishes the current send without claiming another message. SMTP acceptance followed by database failure can lead to redelivery; stable Message-ID is not provider idempotency. Validate this at-least-once behavior and lease ownership before production activation.
- No automatic purge of remote partial artifacts or crash-left scratch was added, to avoid deleting valid media. Retention/cleanup policy requires lifecycle decisions.
- Media has no global encode deadline or upload-size quota in the worker; producer validation, resource sizing and operational timeout policy remain required. No public API or infrastructure was added.

---

# AI architecture and implementation report

Date: 2026-12-08. Scope: source-only package work by agent R8tLkV. This report covers `packages/ai/**`; application route/UI integration and workspace-wide evidence belong to the coordinating agent's report.

## Discovery and baseline

Read the controlling `MASTER_SPEC.md` and repository `AGENTS.md` before edits. The repository had `packages/config`, `packages/database` and `packages/types`, with no AI provider package or creator-assistant implementation found in the inspected application/package TypeScript sources. Existing deterministic recommendations live in `apps/api/src/services/recommendation.service.ts`, with `viewer-feed.test.ts` covering relevance, feedback, freshness, duplicate handling and creator diversity. That implementation was preserved untouched.

At initial discovery, Git was unavailable on PATH; therefore this agent did not assert a Git branch/worktree baseline. Node/pnpm were installed by the coordinating agent during discovery. There were no pre-existing package-specific AI tests to run. Repository-wide original baseline and dependency installation were assigned to the coordinating agent; compilers are serialized through the shared compiler lock on the small workspace machine.

No credentials, environment file values, private owner paths, live database records or production media were read for this package. No deployment, production mutation, provider activation, paid AI request, migration or infrastructure change was performed by this work.

## Implementation status

| Capability | Status in this package | Evidence / remaining limit |
| --- | --- | --- |
| Provider boundary | Implemented | Replaceable `TextProviderAdapter`, capability/model metadata, explicit creator task route. |
| Optional text HTTP adapter | Implemented against a documented generic JSON gateway protocol | Injected-fetch tests only; no live endpoint configured and no vendor compatibility claim. |
| Creator metadata suggestions | Implemented orchestration with local fake-provider tests | Strict request/response schemas; requires configured approved provider to generate real suggestions. Default unavailable, never publishes. |
| Activation, consent and kill switches | Implemented | Disabled feature flags, zero default budget, consent check before cache/call; dynamic global/provider hooks. |
| Timeout, retry, circuit breaker | Implemented | Abort/deadline bounds, bounded explicitly transient retries, local circuit state and concurrent-request cap. |
| Quota/budget governance | Implemented interface and development store; production store pending | Atomically reserve each attempt; production refuses non-durable/non-atomic store or missing stable privacy key. |
| Usage and operational telemetry | Implemented internal hook | Validated actual usage when provided, reserved cost, timings, prompt/model traceability, safe reason codes. No monitoring backend installed. |
| Privacy, deduplication, cache | Implemented locally | HMAC user/content keys; cache off by default; scoped bounded TTL cache, deletion and cancellation APIs. Cross-instance deletion and provider retention remain operational prerequisites. |
| Recommendations | Existing API implementation preserved; optional package metadata baseline implemented | Pure baseline helper adds no fabricated history/engagement and is not wired into current feed. |
| Semantic search | Partial | Keyword candidate reranking plus tested optional local semantic adapter fallback. External embeddings, vector index/storage, governed embedding task and database extensions are planned/inactive. |
| Media understanding | Contracts only | Versioned opaque-reference analysis jobs and transition validation. No worker processor, transcription, captions, chapters or visual/audio interpretation. |
| AI moderation | Contracts only | Evidence/uncertainty/human-review schema with no enforcement. No classifier, moderation queue, review UI, appeal implementation or automated sanctions. |
| Thumbnail generation / real analytics explanations | Planned, not implemented | No image adapter, analytics access or generation claims. |

## Interfaces for application integration

The package name is `@watchtube/ai`. It is CommonJS compiled to `dist/` with strict TypeScript declarations. Runtime dependency: Zod. No database, Redis, provider SDK or LLM dependency is introduced. The browser-safe schema export is `@watchtube/ai/contracts`; the root entry is Node-only and browser imports deliberately fail.

Use `createAiService()` for zero-call defaults. `suggestCreator({ userId: authenticatedSessionUserId, signal? }, request)` accepts unknown input and validates it again. The strict request schema accepts `title`, optional `description`, optional `tags` and required `consentToExternalProcessing`. Success returns validated editable titles/description/tags/accessibility notes with `source: 'ai'`, prompt version and `requiresReview: true`. Fallback returns `status: 'unavailable'`, `source: 'none'` and an enumerated reason. It does not create placeholder content or imply generated results when unavailable.

The caller must retain authentication, channel/creator ownership, API request limits, CSRF/origin policy, request body limits and private/no-store response headers. No client-supplied provider/identity/policy options are accepted. Display the exported `AI_CONSENT_NOTICE`, label suggestions, render plain text and require explicit application through existing edit flows. The package never publishes or edits content/settings.

Complete code-level contracts and activation instructions are in `packages/ai/README.md`. The coordinating agent was sent the proposed interface early and notified when the package manifest and source contracts were available.

## Cost, reliability and privacy design

Each attempt must reserve full worst-case cost before dispatch. Request quotas cover a user/task per minute/day and task per day; budget is shared per UTC day. Retried and timed-out calls retain their reservations because provider charging is uncertain. The durable store contract requires atomic idempotent transactions across instances, timely bucket retention and safe recording of actual usage/overage. The local in-memory implementation is explicitly development-only. Production additionally needs a stable HMAC privacy key of at least 32 bytes. No approved production backend exists in this source change, so production activation fails closed.

The configured monetary bound is not a promise of actual billing. An operator must validate provider pricing and maximum input/output charges. Observed overage or accounting failure blocks future calls from that service; a production backend must propagate overage enforcement globally. Provider usage may be absent; reserved cost is retained. `NODE_ENV=production` always activates the durable-backend guard. Other AI configuration is injected explicitly; no `AI_*` variable or provider credential is read automatically.

Timeouts are bounded even for a faulty adapter that ignores AbortSignal. Such an adapter cannot be forced to cancel remote computation, so compliant adapters must honor abort and avoid internal retries. Circuit/cache/dedup/concurrency state is local; shared quotas are the durable cross-instance safeguard. Kill hooks are checked before each dispatch and after provider completion. Core application dependencies do not acquire an AI dependency through this package.

Provider payload includes only title, description and tags. User identity, consent flag, media references and analytics are excluded. All output must satisfy strict size/type schemas; invalid responses are not retried. Safety checks are narrow leakage/HTML/unsupported-promise guards, not a comprehensive content classifier. The prompt treats user metadata as untrusted and disallows invented observations, analytics, growth guarantees or sensitive-trait inference. Human review remains required.

Cache defaults to zero retention and is never shared between users. If opted in, generated text is held in a bounded memory cache with active deletion timers (maximum five minutes). User, prompt and content keys are keyed digests. `forgetUser` clears local entries and aborts local pending work; `dispose` clears all local content. Distributed revocation, provider retention/deletion terms and server-side key lifecycle remain prerequisites for activation. Data already transmitted cannot be retracted by this package.

The generic HTTP adapter only accepts trusted HTTPS origins explicitly allowlisted by the operator, rejects credentials/query/fragment/IP/local targets, disables redirects, bounds streamed response bytes and sanitizes failures. It does not resolve DNS to defeat rebinding; reviewed provider hostnames and deployment egress controls remain required. No credential or endpoint value appears in returned errors/metrics.

## Material files

- `packages/ai/package.json`, `tsconfig.json`: isolated workspace package, build/test/typecheck scripts, strict declarations.
- `src/contracts.ts`, `policy.ts`, `prompts.ts`: schemas, optional policy defaults, consent notice and versioned creator prompt.
- `src/service.ts`, `governance.ts`, `provider.ts`, `safety.ts`: governed orchestration, store contract/development store, generic HTTP adapter and injectable safety policy.
- `src/discovery.ts`: pure optional discovery baseline and keyword/local-semantic candidate reranking.
- `src/analysis-contracts.ts`: explicitly non-operational analysis/moderation extension contracts.
- `src/index.ts`, `browser.ts`: exports and browser boundary.
- `tests/*.test.cjs`: deterministic node:test coverage using only synthetic test fixtures and injected fakes.
- `README.md`: integration, contracts, cost/privacy limits and future activation requirements.
- `reports/AI_REPORT.md`: this scoped implementation/evidence report.

No existing package manifest, API service, database schema or application feature was edited by this agent.

## Verification evidence

Executed on 2026-12-08 on the local Linux workspace, Node `v22.23.5`, pnpm `10.30.3`. All fixtures are synthetic; tests use no external provider/network/database/Redis calls and fixtures never enter the product.

Initial command from the repository root:

```sh
flock /workspace/watchtube-input/compiler.lock -c 'pnpm --filter @watchtube/ai test'
```

Result: exit 0. The package test script first ran `tsc -p tsconfig.json` successfully, then `node --test --test-concurrency=1 tests/*.test.cjs`: 37 tests, 37 passed, 0 failed/cancelled/skipped/todo, reported test duration `1001.728729 ms`.

After review added malformed-store-response validation, asynchronous telemetry isolation and fail-closed safety-hook validation, the final command was:

```sh
flock /workspace/watchtube-input/compiler.lock -c 'pnpm --filter @watchtube/ai test && pnpm --filter @watchtube/ai typecheck'
```

Result: exit 0. `tsc -p tsconfig.json` passed; node:test reported:

```text
1..39
# tests 39
# suites 0
# pass 39
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 1212.820706
```

The following standalone `tsc -p tsconfig.json --noEmit` typecheck completed with exit 0 and no diagnostics. No package-specific lint tool was configured or claimed run.

Also executed from `packages/ai`:

```sh
node --conditions=browser - <<'JS'
const assert = require('node:assert/strict');
assert.throws(() => require('@watchtube/ai'), /server-only/);
assert.equal(typeof require('@watchtube/ai/contracts').creatorAssistantRequestSchema.safeParse, 'function');
console.log('Browser export guard and browser-safe contracts: passed');
JS
```

Result: exit 0, output `Browser export guard and browser-safe contracts: passed`. This verifies package export conditions, not a full frontend bundle audit.

Coverage includes default/no-provider operation, consent and strict schemas, model/capability routing, durable-store production rejection, minimal provider payload, invalid/unsafe output, redacted failures, bounded retry/timeout, conservative budget accounting, circuit cooldown, atomic concurrent reservation, stable identity scope across instances, isolated dedup/cache/deletion, dynamic kill switches, caller cancellation, concurrency cap, malformed quota responses, telemetry isolation, HTTPS endpoint rules, redirect rejection configuration, streamed body bounds, quota time windows, deterministic discovery, semantic outage fallback and eligibility filters, and human-only moderation/analysis contracts.

This establishes package-local AI foundation evidence. Application route/UI integration, full client-bundle checks, cross-instance behavior against a real durable backend and core-application outage isolation require separate coordinating-agent or future activation evidence. No whole-project release gate or live-provider readiness is asserted here.

## Remaining activation/release conditions

Owner approval is required before any paid provider activation. Provide an approved adapter or compatible gateway, reviewed provider handling terms, a real shared atomic usage store, stable secret HMAC key, verified worst-case pricing, central kill-switch wiring and appropriate egress restrictions. Verify multi-instance race/accounting/deletion behavior against that actual backend. A future media/embedding implementation needs its own governed task and worker/retrieval integration; no migration is authorized by this package report. Application/UI integration tests and whole-repository release gates are tracked separately.

---

# Later release checklist — deployment is not authorized

This source candidate must not be treated as a production cutover approval.

- Review the route/function inventory, changed-file manifest and current verification evidence. Accept parity before retiring the old API or Vite source.
- Verify existing Vercel project root is `apps/app`, Node 22, build order includes Prisma generation, database, AI and API packages before Next. Run the root build from the monorepo. Confirm standalone/serverless output tracing includes API dist, Prisma engine and native dependencies. Do not switch traffic yet.
- Configure only existing approved secrets server-side. Do not use VITE/NEXT_PUBLIC variables for database, R2, signing keys, or private owner paths. Populate private paths from the existing owner-only document; do not generate or disclose replacements.
- Set the existing pooled Neon runtime connection and direct maintenance connection appropriately. Review the pending financial-settlement migration and proposed financial hardening SQL separately; approval to execute it is still required. Re-run a read-only schema check before release.
- Supply the existing R2 account endpoint and public-media configuration, then verify both bucket permissions, actual CORS origin policy, signed uploads, processing, publication and private-media denial. Do not alter buckets or policies without approval.
- Confirm the existing Upstash plan, TCP/TLS access, no-eviction/persistence, command and connection limits and cost. Confirm Vercel and Render network reachability. No Redis purchase or plan change is authorized.
- Use a paid always-on Render Background Worker, not a free HTTP service. A purchase or upgrade requires separate approval. Verify FFmpeg/FFprobe codecs, disk space, termination grace and workload resource limits. Do not deploy the worker as the ordinary API.
- Confirm `WATCHTUBE_LOCAL_ONLY` is unset in production. Development/mock transports and local fixture databases must not be used in production. Configure exact public origin, allowed mobile/browser origins and existing SMTP credentials. Verify actual email delivery, token expiry, revocation and reset-link origin. Missing SMTP config truthfully disables delivery requests.
- Exercise the private owner, three partner-admin seats and assigned moderator roles with approved staging accounts. Verify finance denial from ADMIN and MODERATOR, audit access, role-management boundaries and invitation/recovery flows.
- Re-run full browser flows against approved staging infrastructure, including real R2 media, mobile clients and worker outage/restart. Local and injected tests do not prove external production configuration.
- Keep AI disabled by default. Provider selection, contractual data handling, durable quota/budget implementation, retention, budgets and paid activation need owner approval and staging evaluation. No external AI request was made during implementation.
- Connect operational health and structured metrics to the project's existing monitoring. Alert delivery and hosting SLAs were not configured by this source task. Verify queue-depth/age, failed jobs, stuck processing, SMTP backlog, API failures and AI budgets before release.
- Obtain separate explicit owner authorization before any production deployment, schema execution, DNS/environment change, hosting purchase or traffic cutover.

---

# Change inventory and artifact checks

The delivery preserves every original executable source file. At packaging review, the source changes comprised 54 modified files and 225 added files (including reports and evidence); no source file was removed. Credentials, private local metadata, and a diagnostic file were excluded from the archive. `reports/FILE_CHANGES.json` is the authoritative final per-file manifest, including reasons. `reports/SOURCE_INVENTORY.json` inventories 466 source/schema/script files, including 99 test files. `reports/FUNCTION_MAPPING.csv` and `reports/ROUTE_MAPPING.json` cover 220 route/mount declarations; these are not 220 distinct endpoints.

The final 75 client JavaScript bundles and source archive contained no matches for the supplied credential values or known private staff paths. All 13 chronological Prisma migrations plus the schema match the original checksums. Both original worker test files match byte-for-byte. ZIP CRC integrity was checked. Local browser hosting was stopped after verification.

## Material modifications to existing files

| File | Reason |
|---|---|
| `.gitignore` | Unified dependency/build workflow, setup, architecture and source hygiene |
| `AGENTS.md` | Unified dependency/build workflow, setup, architecture and source hygiene |
| `README.md` | Unified dependency/build workflow, setup, architecture and source hygiene |
| `WATCHTUBE_ADMIN_SECURITY_AND_PORTAL_GUIDE.md` | Controlling specification or privacy-redacted historical documentation; source remains preserved |
| `WATCHTUBE_MASTER_COMPLETION_CHECKLIST.md` | Controlling specification or privacy-redacted historical documentation; source remains preserved |
| `WATCHTUBE_MASTER_ROADMAP.md` | Controlling specification or privacy-redacted historical documentation; source remains preserved |
| `WATCHTUBE_PROGRESS.md` | Controlling specification or privacy-redacted historical documentation; source remains preserved |
| `WATCHTUBE_TASK_LOG.md` | Controlling specification or privacy-redacted historical documentation; source remains preserved |
| `WATCHTUBE_UNIFIED_MASTER_VERIFICATION_PLAN.md` | Controlling specification or privacy-redacted historical documentation; source remains preserved |
| `package.json` | Unified dependency/build workflow, setup, architecture and source hygiene |
| `pnpm-lock.yaml` | Unified dependency/build workflow, setup, architecture and source hygiene |
| `apps/worker/Dockerfile` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/worker/package.json` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/worker/src/worker.ts` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/worker/src/services/storage.service.ts` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/worker/src/services/email/emailOutbox.service.ts` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/worker/src/services/email/outboxRepository.ts` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/worker/src/services/email/transports.ts` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/worker/src/services/email/types.ts` | Persistent worker lifecycle, delivery truthfulness, isolated integration tests and setup compatibility |
| `apps/web/src/App.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/config/adminRoutes.ts` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/auth/AuthProvider.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/auth/authApi.ts` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/api/apiClient.ts` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/components/theme/ThemeProvider.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/pages/admin/AdminDashboard.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/pages/studio/StudioChannelSelect.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/pages/studio/StudioLayout.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/pages/auth/LoginPage.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/src/pages/auth/RegisterPage.tsx` | Retain product while supporting Next SSR/navigation, one-channel ownership and accessible forms |
| `apps/web/tests/adminPortal.test.mjs` | Preserve frontend assertions with one-channel copy and synthetic private-path fixtures |
| `apps/web/tests/founderAccess.test.mjs` | Preserve frontend assertions with one-channel copy and synthetic private-path fixtures |
| `apps/web/tests/productReadiness.test.mjs` | Preserve frontend assertions with one-channel copy and synthetic private-path fixtures |
| `apps/web/tests/staffPortals.test.mjs` | Preserve frontend assertions with one-channel copy and synthetic private-path fixtures |
| `apps/api/package.json` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/tsconfig.json` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/src/index.ts` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/src/routes/auth.route.ts` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/src/routes/founder.route.ts` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/src/routes/video-upload.route.ts` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/src/config/adminUrls.ts` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/src/services/authSecurity.service.ts` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/src/services/payments/paymentOrchestrator.service.ts` | Keep awaited timeout active and clear deadline on completion |
| `apps/api/src/services/payments/paymentService.ts` | Keep awaited timeout active and clear deadline on completion |
| `apps/api/src/services/email/emailDispatcher.ts` | Durable worker-only unified delivery, optional real SMTP, deduplication and sanitized errors |
| `apps/api/src/services/email/emailOutbox.service.ts` | Durable worker-only unified delivery, optional real SMTP, deduplication and sanitized errors |
| `apps/api/src/services/email/transports.ts` | Durable worker-only unified delivery, optional real SMTP, deduplication and sanitized errors |
| `apps/api/src/services/email/types.ts` | Durable worker-only unified delivery, optional real SMTP, deduplication and sanitized errors |
| `apps/api/src/middleware/auth.ts` | Share API composition in Next, preserve auth/ownership and bound request dependencies |
| `apps/api/tests/db-financial-integration.test.ts` | Regression or explicit local fixture correction; preserves existing assertions and role/financial safeguards |
| `apps/api/tests/db-settlement-multi-currency-integration.test.ts` | Regression or explicit local fixture correction; preserves existing assertions and role/financial safeguards |
| `apps/api/tests/email-dispatcher.test.ts` | Regression or explicit local fixture correction; preserves existing assertions and role/financial safeguards |
| `apps/api/tests/staff-security-and-portals.test.ts` | Regression or explicit local fixture correction; preserves existing assertions and role/financial safeguards |
| `packages/database/prisma/proposed_multi_currency_migration.sql` | Fix proposed-only CHECK constraints when tables already exist; no production execution |
