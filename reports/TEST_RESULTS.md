# Current verification results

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
