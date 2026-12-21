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

`TEST_RESULTS.md` is the result ledger. `evidence/` contains exact commands, timestamps, exit statuses and raw outputs, including unsuccessful intermediate runs. Current claims use current runs, not historical counts in retained root documents. The 10 December continuation run recorded 452 API, 121 frontend, 54 worker, 44 AI, 10 Next, 17 database, 23 mobile-contract and 26 backup tests, all passing when the database/queue-gated suites had loopback services. Browser E2E passed 6/6 test groups in real Chromium; automated axe accessibility scans are part of that journey suite. The complete root build and latest Next/Vite production builds passed. Frontend lint retains 27 existing warnings and zero errors. These results do not certify live external integrations.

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

## Environment name and deployment responsibility follow-up — 9 December 2026

The old protected reference and target were scanned for statically referenced environment names in source code only (tests, generated output, dependencies, and environment-file values excluded). This reconciles the prior inventory: the 71 old names are 68 non-test source consumers plus three test/tooling names (`CHROME_EXECUTABLE_PATH`, `LOCALAPPDATA`, `WATCHTUBE_API_BASE_URL`); the prior 82 target names are 77 non-test source consumers plus those three and two test-only Redis queue controls. All 68 old source names remain consumed, with no old-only source consumer. The old checked-in example templates contain 28 distinct names; eight have no source consumer (`AWS_ACCESS_KEY_ID`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_SECRET_ACCESS_KEY`, `NEON_BRANCH`, `NEON_BRANCH_ID`, `UPSTASH_REDIS_REST_TOKEN`, and `UPSTASH_REDIS_REST_URL`). Those unused entries are absent from target templates. The target has 32 distinct template names, all with static source consumers. The nine target-only source names are `CHROMIUM_PATH`, `WATCHTUBE_ADMIN_PORTAL_PATH`, `WATCHTUBE_BROWSER_ORIGIN`, `WATCHTUBE_BROWSER_TOOLS`, `WATCHTUBE_FOUNDER_PORTAL_PATH`, `WATCHTUBE_MODERATOR_PORTAL_PATH`, `WATCHTUBE_PUBLIC_ORIGIN`, `WATCHTUBE_UNIFIED_APP`, and `WATCHTUBE_VERIFICATION_ENV_FILE`. The browser names are verification tooling; the remaining names are server-side origin, private-route aliases or unified-app runtime controls. File-level target consumer locations are recorded in [ENVIRONMENT_INVENTORY.json](./ENVIRONMENT_INVENTORY.json). No value or private route was inspected or recorded.

The seven tracked environment templates now contain no non-placeholder secret-like assignments or credential-bearing URLs. Every remaining template variable has a source-code consumer; unused `UPSTASH_REDIS_REST_*`, generic `AWS_*`, and `NEON_BRANCH*` entries were removed because this source does not consume them. The package database tests enforce the secret/URL rule.

## Continuation implementation — 10 December 2026

- Integrated the creator-assistant contract import into the retained web workspace by declaring `@watchtube/ai` as a direct `apps/web` workspace dependency. This is a type-only import; no provider call is introduced in the browser.
- Repaired backup storage portability by resolving `@smithy/node-http-handler` from the installed `@aws-sdk/client-s3` dependency tree. This removes reliance on pnpm hoisting after the mobile dependency update.
- Completed mobile English/Kinyarwanda localization, deterministic store imagery generation, Expo splash/icon configuration, EAS build profiles, and truthful en/rw store metadata. No signing, EAS build, or store upload was performed.
- Added opt-in encrypted-backup scheduling with lock ownership, stale-lock recovery, atomic redacted status, jitter, and failure-streak stop. Scheduling remains local tooling; no cron/Task Scheduler service was installed.
- Added structured JSON API access logging with propagated request IDs, path-only URLs, and test/production gating. Metrics, tracing, and alert delivery remain unimplemented.
- Added web notifications UI/route and the creator-assistant page; neither publishes content or calls a live AI provider.
- Re-ran the full production build, monorepo lint, package/API/web/mobile/AI/database/worker tests, and the backup suite against loopback services. Results are recorded in `TEST_RESULTS.md`; external Neon, R2, SMTP, Redis hosting, payment rails, AI activation, and deployment remain blocked.

| Environment responsibility | Names justified by current source | Handling |
|---|---|---|
| Local app development | `WATCHTUBE_LOCAL_ONLY`, `WATCHTUBE_PUBLIC_ORIGIN`, `API_PORT`, `JWT_SECRET`, `ADS_TRACKING_SECRET`, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `REDIS_URL` or loopback `REDIS_HOST`/`REDIS_PORT` | Use ignored, process-local development configuration. Use disposable loopback DB/Redis only for explicitly isolated tests; the templates have no default database URL. |
| Vercel application | Pooled `DATABASE_URL`, `REDIS_URL`, `WATCHTUBE_PUBLIC_ORIGIN`, `API_ALLOWED_ORIGINS`, `JWT_SECRET`, `ADS_TRACKING_SECRET`, `WTPP_PII_ENCRYPTION_KEY`, `WATCHTUBE_UNIFIED_APP`, server-only portal-path aliases, R2 settings, and (only if an approved payment provider is activated) MTN/Airtel API credentials | Configure server-side only through the approved secret store. The app does not need the direct migration URL at runtime. Auth-email transport names (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`/`EMAIL_FROM`) are consumed by API code as well as worker code and need an approved delivery configuration. Live deployment values were not available or inspected. |
| Render worker | Worker-scoped `DATABASE_URL`, shared `REDIS_URL`, R2 account/key/bucket/public URL settings, SMTP transport settings, `FFMPEG_PATH`, `FFPROBE_PATH`, `WATCHTUBE_TEMP_DIR`, and `EMAIL_OUTBOX_BATCH_SIZE`/`EMAIL_OUTBOX_INTERVAL_MS` | Worker-specific database role and narrowly scoped R2 credentials require owner/DBA configuration. Worker is the persistent media and outbox consumer; normal requests must remain usable while it is unavailable. No Render environment was changed or inspected. |
| Retained Vite/mobile and verification | Client build names `VITE_API_BASE_URL`, `VITE_ENABLE_AI_ASSISTANT`, `VITE_*_PORTAL_PATH`, `EXPO_PUBLIC_API_BASE_URL`; test/host names `API_PROXY_TARGET`, `WATCHTUBE_API_BASE_URL`, `CHROMIUM_PATH`, `CHROME_EXECUTABLE_PATH`, `LOCALAPPDATA`, `WATCHTUBE_BROWSER_ORIGIN`, `WATCHTUBE_BROWSER_TOOLS`, `WATCHTUBE_VERIFICATION_ENV_FILE`, `WATCHTUBE_RUN_QUEUE_TESTS`, and `WATCHTUBE_TEST_REDIS_PORT` | `VITE_*` and `EXPO_PUBLIC_*` are browser/mobile build-time values, not secrets or authorization controls. Keep the principal private staff routing server-side in Next. Test variables belong only to isolated loopback verification. |
| Shared services / owner approval | Neon pooled/direct URLs (`DATABASE_URL`, `DATABASE_URL_UNPOOLED` mapped to Prisma's `WATCHTUBE_DATABASE_URL`/`WATCHTUBE_DIRECT_URL`); Redis TCP URL/host/port; R2 (`CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_RAW`, `R2_BUCKET_PUBLIC`, `R2_BUCKET_PUBLIC_URL`, `R2_PUBLIC_DOMAIN`); SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_FROM`); MTN/Airtel payment credentials | Payment variable families include `MTN_MOMO_*` and `AIRTEL_MONEY_*`; configure only after owner/provider approval. Neon/R2/Redis/SMTP/payment live status is not asserted. AI is disabled and has no active runtime credential/configuration. |

This is a source-consumer mapping, not proof that any deployment has these variables configured. Existing committed Git objects still contain earlier environment-template values; no history rewriting or remote operation was performed. Treat those historical values as exposed and have the owner decide on credential rotation and remote cleanup. The local Git remote remains unset.

## Actual environment configuration transfer — 10 December 2026

The protected reference's real configuration, not its templates, was transferred into the target and verified with value-suppressed checks.

| Target file | Result |
|---|---|
| `.env` | All 22 old keys/values preserved. Target-only `API_ALLOWED_ORIGINS`, `WATCHTUBE_PUBLIC_ORIGIN`, and `WATCHTUBE_LOCAL_DATABASE_URL` retained. No conflicts. |
| `apps/api/.env` | 27 keys copied. Only `WATCHTUBE_DATABASE_URL` remapped to loopback `watchtube_dev`; hosted `DATABASE_URL`/`DATABASE_URL_UNPOOLED` preserved. The old least-privilege API role was not reusable because it has no table grants on `watchtube_dev`. |
| `apps/worker/.env` | 25 keys copied. Only `WATCHTUBE_DATABASE_URL` remapped for the same reason; hosted URLs preserved. |
| `packages/database/.env` | Both owner URLs remapped from `watchtube` to `watchtube_dev`; credentials, host, port, and query parameters preserved. |
| `.neon` | Copied byte-identically. |
| `secret.env` | Present in both projects and byte-identical (11 entries). It is not loaded by application launchers and was not newly copied as part of this transfer. |

No actual `apps/app`, `apps/web`, `apps/mobile`, or `packages/ai` env file existed in the source. The actual env files and `.neon` are ignored and untracked, and the three package env files now have the same restricted ACL as the source: the developer account and SYSTEM only.

Verification: all four actual env files load with matching parsed-key counts, no duplicate or malformed keys, no placeholders, and no unexpected empty values (`API_ALLOWED_ORIGINS` is intentionally empty in the API package). `pnpm --filter @watchtube/database db:status` reports `watchtube_dev`, 13 migrations, and an up-to-date schema. The API suite passed 452/452 when rerun serially; database tests 17/17; Next tests 10/10. API `/ready` reported database connected and storage configured; a direct package-env Redis connection returned PONG; worker DB, Redis, and storage-field checks passed.

The source did not contain values for `WATCHTUBE_FOUNDER_PORTAL_PATH`, `WATCHTUBE_ADMIN_PORTAL_PATH`, `WATCHTUBE_MODERATOR_PORTAL_PATH`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, or `WTPP_PII_ENCRYPTION_KEY`; these remain unconfigured rather than fabricated. `REDIS_HOST`/`REDIS_PORT` are optional because `REDIS_URL` is set, and `WATCHTUBE_LOCAL_ONLY` is injected by local scripts. No payment-provider or AI-provider values were present. The client build names `VITE_API_BASE_URL` and `EXPO_PUBLIC_API_BASE_URL` were not fabricated because no actual web/mobile env file existed in either project.

No production deployment, hosted environment edit, production migration, credential rotation, or service purchase was performed. One intermediate diagnostic command echoed package database URL lines to the local terminal session; no value was written to repository files, reports, commits, or the final response. Owner review of Neon credential exposure is recommended.
