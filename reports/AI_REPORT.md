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
