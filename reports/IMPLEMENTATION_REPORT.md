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
