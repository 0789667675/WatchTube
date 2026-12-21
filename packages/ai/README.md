# @watchtube/ai

Optional **Node.js server-side** AI foundation. The package defaults to disabled, has no provider and performs no network calls. Nothing in this package reads AI credentials from the environment or activates a provider automatically; the API runtime owns optional provider configuration.

## Creator assistant integration

```ts
import {
  createAiService,
  creatorAssistantRequestSchema,
  creatorAssistantResultSchema,
} from '@watchtube/ai';

// Safe default singleton: remains unavailable until separately approved activation.
const ai = createAiService();

// In an authenticated Node route, after CSRF/origin checks and creator authorization:
const parsed = creatorAssistantRequestSchema.safeParse(await request.json());
if (!parsed.success) return Response.json({ error: 'Invalid request' }, { status: 400 });
const result = await ai.suggestCreator({ userId: session.user.id }, parsed.data);
return Response.json(creatorAssistantResultSchema.parse(result), {
  headers: { 'Cache-Control': 'private, no-store' },
});
```

The route must enforce request body size, authenticated identity, creator/channel ownership, origin/CSRF checks and its ordinary API rate limiter. Never accept a user ID, provider endpoint, model, budget or policy from request JSON. `creatorAssistantRequestSchema` is strict and accepts only `title`, optional `description`, optional `tags` and required boolean `consentToExternalProcessing`. Display `AI_CONSENT_NOTICE` next to an unchecked consent checkbox. Default unavailable states do not need a provider call.

Success is `{ status: 'suggestions', source: 'ai', suggestions: { titles, description, tags, accessibilityNotes }, promptVersion, requiresReview: true, cached }`. Unavailability is `{ status: 'unavailable', source: 'none', reason, requiresReview: true }`. Render generated strings as plain text. All suggestions need review and explicit creator application through existing authorized editing paths. The service never publishes, edits settings or writes video records. It does not claim to inspect video, thumbnail, audio, analytics or revenue.

Browser code may import `@watchtube/ai/contracts` for safe schemas, types and notice text. The root entry includes Node-only code, has a browser export that throws, and must stay out of client bundles. The route should explicitly select the Node runtime.

## Activation and governance

Activation is separate from source delivery and requires owner approval for provider usage/costs. An operator must explicitly inject:

- A `TextProviderAdapter` with model/capability metadata and an optional task-specific `creatorProviderId`.
- Policy flags `enabled`, `creatorAssistantEnabled`, and (for external providers) `externalProcessingApproved`, all false by default.
- A positive `dailyBudgetMicros`, zero by default; a conservatively verified `maxCostMicrosPerAttempt` including all input and maximum output charges; and user/task quota settings.
- In production, a `UsageStore` declaring `durable: true` and `atomic: true`, backed by shared persistent storage, plus a stable server-only `privacyKey` of at least 32 bytes. Merely setting flags on the development store does not satisfy this requirement. The API has an optional Redis-backed atomic store; an operator must verify persistence and explicitly approve it before use.
- Provider data handling, retention/deletion terms and an appropriate egress allowlist. Hooks for `isKilled`, `isProviderKilled`, `SafetyPolicy` and redacted `onMetric` are optional.

`NODE_ENV=production` also enforces the production guard regardless of an explicit development option. The API reads only the server-side `WATCHTUBE_AI_*` variables documented in `apps/api/.env.example`; every feature remains off unless its separate flag is enabled. Never use `NEXT_PUBLIC_*` for provider credentials or the HMAC privacy key.

`UsageStore.reserve` must atomically enforce per-user/per-task minute and UTC-day request limits, per-task daily limits, and the shared daily money ceiling. Every provider attempt, including retries, makes a separate reservation before dispatch. Reservations are idempotent and never refunded on uncertain failures/timeouts. `record` records actual usage when supplied; a production implementation must also account for observed overage and prevent further dispatch platform-wide if the verified bound is breached. Service-local overage or recording failure prevents later dispatch from that service. No central store is installed or exercised against a real database.

Costs use integer millionths of a USD. Reservations are conservative accounting, not guaranteed actual provider charges. Enforcement relies on an accurate operator-configured worst-case bound and provider honoring output limits; a provider may charge for timed-out requests. Unknown costs are retained as full reservations. Provider-reported usage is validated. No paid request was used to validate this implementation.

Timeouts are 1–15 seconds per attempt, with 1–3 attempts and at most 1 second between retries; each reserve/record operation is bounded at 1 second. Worst configured request duration can reach approximately 53 seconds (45 seconds generation, 6 seconds governance, 2 seconds backoff). The default configured generation path stays below approximately 15 seconds. Callers may supply an AbortSignal. Adapters must honor abort and must not implement hidden retries. The service stops awaiting an adapter that ignores abort, but cannot stop a remote computation that has already begun.

Circuit state, request concurrency limits, cache and in-flight deduplication are per service instance; durable quotas/budget are the cross-instance protection. Use one service per runtime process and shared backing storage. Dynamic kill hooks are checked before dispatch and after response; wire them to fresh operator state for production. A hook that throws fails closed.

## OpenAI-compatible self-hosted text adapter

`createOpenAiCompatibleTextAdapter` supports an operator-hosted HTTPS Chat
Completions endpoint, including self-hosted open models served behind an
OpenAI-compatible gateway. The adapter sends one bounded, non-streaming request,
uses JSON mode for structured tasks, rejects redirects, bounds response bytes
and time, and sanitizes provider errors. Private-network endpoints require an
explicit operator option; the API uses `WATCHTUBE_AI_ALLOW_PRIVATE_ENDPOINTS=1`
for that choice. Configure the full `/v1/chat/completions` URL and model only on
the server. The adapter does not download or run models on developer machines.

The API conversational route is authenticated, uses an explicit per-conversation
consent checkbox, does not persist chat history, and returns an unavailable
result rather than a fabricated answer when the model or governance layer is
unavailable. The creator route may show a separately labelled deterministic
local draft when no model is available. Creator transcript understanding accepts
only a transcript supplied by the owner of the selected video, requires
per-request external-processing consent, and returns review-only summaries,
topics and chapter suggestions. It does not process media, persist the
transcript, or modify/publish the video; suggested timestamps must occur
verbatim in the supplied transcript.

## Generic HTTP text adapter

`createHttpTextAdapter` remains an optional, explicitly configured **generic JSON gateway** adapter. It is not a vendor SDK and is not asserted compatible with OpenAI or another vendor API. It POSTs `{ model, task, system, input, promptVersion, maxOutputTokens }` and expects `{ output, usage? }`. An approved integration can implement `TextProviderAdapter` directly or provide a gateway matching this documented protocol.

Only an operator-supplied HTTPS endpoint on an exact `allowedOrigins` list is accepted. Userinfo, query strings, fragments, IP literals, localhost and common internal suffixes are refused. Redirects are disabled; credential headers cannot follow them. Responses are streamed with byte and time bounds, and content types, envelopes and usage are validated. Only 429, 5xx and sanitized network failures are retryable; invalid structured output is not retried. No response bodies, endpoint URLs, credential values or raw network errors are exposed in results/metrics.

The trusted operator allowlist is not a DNS-rebinding defense. Production needs egress restrictions and a provider hostname whose resolution is controlled and reviewed. No live endpoint, credential, model name or external call is configured by this package.

## Privacy and retention

Only task-scoped inputs go to the text provider: creator-supplied title/description/tags, the explicitly opted-in conversation, public search candidate metadata, explicitly opted-in For You candidates, the selected creator's explicitly opted-in transcript and video title, or report details submitted by a moderator after per-report opt-in. User/session identifiers, consent flags, media URLs, raw uploads, private analytics and platform secrets are excluded from provider payloads. Prompts treat supplied content as untrusted text. Lightweight secret/HTML/promise checks are leakage guards, not comprehensive moderation or guaranteed prompt-injection prevention. Inject a reviewed policy when activating.

Cache is off by default (`cacheTtlMs: 0`). When explicitly enabled, it is per-user, bounded, held in process memory, deleted on a timer and expires within at most five minutes. Cache keys and quota scopes use HMAC-SHA256 with a server key; raw identities/prompts never appear in store keys. An enabled cache does hold generated text until expiry. Deduplication is local and scoped by user, task, prompt version, provider, model and normalized metadata. Requests with caller signals are intentionally independent to avoid cancellation crossing callers.

`forgetUser(userId)` clears local cached results and aborts local pending work; call it on consent revocation or deletion. `dispose()` aborts all local work and clears content cache without resetting quotas. A deployment with multiple instances must fan out deletion/invalidation, rotate keys with a plan to preserve quotas, and implement provider-side deletion according to agreed terms. This package cannot retract content already transmitted. Consent is checked for every request, including cache hits. Telemetry contains operational codes, model/prompt identifiers, timings and validated usage only; it is an internal hook, not a public status endpoint.

## Discovery and planned capabilities

The API recommendation service remains authoritative for eligibility and behavioral personalization. A signed-in viewer can explicitly opt in to model re-ranking of up to twelve already-selected public candidates; only their IDs, titles, bounded public descriptions and creator names are sent. The model cannot add candidates, and invalid or unavailable output preserves the existing recommendation order. The default feed makes no external calls and uses no fabricated engagement signals. `rankDiscoveryCandidates` remains a separate optional pure metadata baseline.

`searchCandidates` is an optional local metadata baseline. The authenticated search API can also ask the configured text model to rerank a bounded set of eligible public candidates after explicit consent; it rejects IDs outside that set. This is model-assisted reranking, not embedding-based semantic retrieval. External embeddings/vector storage, indexing and retrieval are planned and inactive. No vector extension or migration exists here. Personalized recommendations use the existing behavior-based feed as the candidate source; the optional model only re-ranks public metadata after an explicit viewer opt-in. This is not vector retrieval and does not send watch history or private profile data.

Analysis job schemas and state-transition validation are **contracts only**. A future worker must authorize media access/consent at execution time, resolve opaque media references, enforce attempt caps, persist state/idempotency and check real provider capabilities. There is no automatic transcription, audio/video/image understanding, caption ingestion, or worker-backed analysis. The initial creator workflow can generate chapter suggestions only from a transcript the creator supplies; every suggested timestamp must appear as a standalone verbatim timestamp in that transcript.

Moderation assistance can use an explicitly opted-in configured text model, but every output must cite valid offsets in the supplied report details and pass a strict contract. If it is unavailable or invalid, the API clearly labels deterministic local signals as the fallback. Both paths require human review, remain pending and enforce `enforcement: 'none'`. There is no automatic ban, penalty or appeal integration in this package. Existing moderation authority remains unchanged.

## Local verification

After the workspace dependency install:

```sh
pnpm --filter @watchtube/ai build
pnpm --filter @watchtube/ai typecheck
pnpm --filter @watchtube/ai test
```

Tests use only clearly marked synthetic fixtures, fake providers and injected HTTP fetch functions. They make no external requests and do not require database, Redis, media storage or credentials. No package lint command is claimed; strict TypeScript is checked separately.
