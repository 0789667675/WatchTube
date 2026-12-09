# WATCHTUBE --- Unified Next.js Migration, AI-Ready Platform & Solid.tech Implementation Master Specification

**Version:** 2.0 --- Consolidated architecture and AI capability update\
**Decision date:** 8 December 2026\
**Status:** Approved direction for local/source implementation only\
**Audience:** Solid.tech implementation team, project engineers,
technical reviewers and Founder/Product Owner

> **Controlling-document notice:** This version supersedes the earlier
> `WATCHTUBE_NEXTJS_FULLSTACK_MIGRATION_MASTER_AND_SOLID_PROMPT.md`. It
> consolidates the previously approved migration architecture with the
> subsequently agreed AI-ready platform direction. Use this as the
> single controlling specification. Do not create duplicate master
> documents or separate competing implementation prompts.

------------------------------------------------------------------------

## 1. Executive direction

Migrate the existing WatchTube codebase into **one unified full-stack
Next.js application**, while preserving the existing product, business
logic, security model, database, media storage and working
functionality.

The target architecture is:

-   **Next.js full-stack application on Vercel:** the one principal web
    application, including the complete frontend, user-facing backend,
    API endpoints, authentication, authorization, creator Studio,
    administration, discovery, community and platform workflows.
-   **Existing Neon PostgreSQL:** retain the current intended cloud
    application database, schema and data. Inspect migration history and
    schema read-only before proposing any database change.
-   **Existing Cloudflare R2:** retain the configured buckets and
    existing storage configuration. Raw uploads remain private;
    processed/public media follows the established access model.
-   **Dedicated Render Background Worker:** a separate, continuously
    running paid Background Worker process for FFmpeg, FFprobe, video
    transcoding, persistent BullMQ consumers and other long-running
    asynchronous work. It is not the ordinary HTTP API.
-   **Redis/BullMQ:** preserve and verify the existing queue
    architecture and connection requirements. Do not invent a
    replacement or silently remove queue semantics.
-   **AI capability layer:** design AI as a first-class,
    provider-agnostic platform capability integrated with the
    application and worker. Build the architecture and safe interfaces
    from the foundation; activate advanced and potentially costly
    capabilities progressively.

This is a **migration of the existing product, not a greenfield
rewrite**. Do not replace WatchTube with a generic template, discard
existing business logic, or delete the old API before its
responsibilities have been migrated and verified.

## 2. Explicitly approved architecture and boundaries

### 2.1 Main application --- Vercel

The unified Next.js application is the only principal web application
after successful migration. It owns:

-   Complete responsive WatchTube frontend.
-   Public pages, authentication and account flows.
-   User profiles and one-channel creator model.
-   Video discovery, watch pages, search and community interactions.
-   Creator Studio and upload orchestration.
-   User-facing API routes/server actions where appropriate.
-   Domain services and backend business logic migrated from the
    existing API.
-   Authorization checks and server-side enforcement.
-   Admin and moderation interfaces, with strict role boundaries.
-   AI user experiences and orchestration endpoints.
-   Health/readiness endpoints appropriate to the web application.

Ordinary browsing, sign-in, account operations, Studio navigation and
normal API requests must **not depend on Render being awake or
available**.

### 2.2 Dedicated worker --- Render Background Worker

Use a **Render Background Worker service**, not a free Render Web
Service, for persistent video-processing workloads.

Responsibilities include:

-   Persistent BullMQ queue consumption.
-   FFmpeg/FFprobe execution and validation.
-   Video transcoding, packaging and media processing.
-   Thumbnail and media derivative generation where already supported.
-   Retryable asynchronous jobs and durable job-state transitions.
-   Heavy AI jobs where appropriate, such as media analysis or
    transcription, subject to provider, privacy and cost controls.
-   Graceful shutdown, job acknowledgement, retry and recovery behavior.

The worker is a separate runtime and must not become the general-purpose
HTTP API. A paid always-on worker is the intended production
arrangement; do not represent it as free or purchase/upgrade a service
without separate approval.

**Availability boundary:** worker downtime may delay uploads or
processing, but it must not take down ordinary browsing, login, account
pages, Studio navigation or other application requests. Jobs must remain
recoverable, be retried safely, and show truthful processing states. Do
not lose or silently discard jobs.

The worker may expose only the minimum authenticated operational health
mechanism genuinely needed. Do not turn it into a second public API.

### 2.3 Existing Neon database

-   Retain the existing Neon account and database.
-   Do not rotate accounts or credentials.
-   Do not run production migrations, schema changes, destructive SQL or
    data cleanup during this implementation task.
-   Inspect current Prisma schema, migration files, migration history
    and expected runtime environment using read-only methods.
-   Identify Vercel-compatible connection pooling and serverless
    connection behavior.
-   Preserve transaction boundaries, constraints, indexes, data
    ownership and existing semantics.
-   Document any migration that may eventually be required; request
    approval before execution.

### 2.4 Existing Cloudflare R2

-   Retain existing R2 buckets and configuration.
-   Known buckets: `watchtube-raw-uploads` for private/raw uploads and
    `watchtube-media-public` for processed/public media.
-   Do not recreate buckets, change public access, alter CORS, rotate
    credentials or change lifecycle policies.
-   Preserve secure presigned direct browser-to-R2 uploads where
    supported by the current implementation.
-   Keep secrets server-side; never expose R2 credentials or signing
    keys to the browser.
-   Validate upload ownership, object keys, content type, size,
    completion and processing lifecycle server-side.
-   Treat the existing configuration as authoritative; inspect before
    changing anything.

## 3. Migration principles --- preservation before replacement

1.  Inspect the complete repository and its package/workspace structure
    before changing files.
2.  Produce an inventory of all existing routes, screens, API endpoints,
    domain services, jobs, schemas, tests, environment variables (names
    only), integrations and feature flags.
3.  Trace each existing API responsibility to its proposed Next.js
    route/server service or worker job.
4.  Reuse existing tested domain logic where practical. Avoid duplicate
    implementations.
5.  Preserve API contracts where clients or internal services rely on
    them; document intentional changes.
6.  Keep existing tests and add regression coverage. Do not delete or
    weaken tests to obtain a passing result.
7.  Do not fabricate users, creators, channels, videos, views,
    subscribers, watch time, earnings, revenue, moderation cases or
    analytics.
8.  Do not use fake production-looking seed data. Clearly label any
    development fixtures and keep them out of production.
9.  No destructive Git commands, reset/clean operations, forced history
    changes or overwriting unrelated work.
10. Do not print, copy into reports, commit or expose secrets, tokens,
    passwords, connection strings or private owner URLs.
11. Do not deploy, change DNS, switch traffic, alter production
    environment variables, rotate credentials, purchase hosting or
    execute production migrations.
12. Preserve the existing application identity and established design
    direction: pure black with blue/cyan accents, not dark navy.

## 4. Required repository discovery and compatibility audit

Before implementation, inspect and document:

-   Repository root, branch, working tree and existing uncommitted
    changes.
-   Current frontend framework, routing, build tools and component
    system.
-   Existing API framework, route inventory, middleware, validation and
    error handling.
-   Authentication/session implementation and password/security flows.
-   Prisma schema, migrations, database access patterns and Neon
    compatibility.
-   R2 upload signing, CORS assumptions, object lifecycle and media
    delivery.
-   Redis/BullMQ producers, consumers, job names, retry policies and
    idempotency.
-   FFmpeg/FFprobe installation, commands, codecs, temporary storage and
    resource assumptions.
-   Existing tests, fixtures, CI scripts, build commands and known
    failures.
-   Existing admin, moderation, Studio, finance and monetization
    workflows.
-   Existing AI-related code, integrations, dependencies or planned
    interfaces, if any.

Produce a route/function mapping table with columns: existing
responsibility, current location, target Next.js/worker location,
migration status, test evidence and remaining risk.

Do not assume a route or feature exists merely because it is mentioned
in this specification. Confirm it from the repository. Mark missing,
partial, broken and verified functionality accurately.

## 5. Next.js application architecture

Use the Next.js App Router unless repository evidence demonstrates a
material incompatibility that must be presented for approval.

Recommended organization (adapt to the repository rather than
mechanically forcing this exact tree):

-   `app/` --- route segments, layouts, loading/error states, route
    handlers.
-   `components/` --- shared UI and feature components.
-   `features/` --- feature-oriented UI and orchestration.
-   `lib/` --- shared utilities, configuration and infrastructure
    clients.
-   `server/` or equivalent --- server-only domain services and
    repositories.
-   `server/auth/` --- authentication/session and authorization.
-   `server/db/` --- Prisma/database access.
-   `server/storage/` --- R2 signing and media lifecycle.
-   `server/queues/` --- BullMQ producers and job contracts.
-   `server/ai/` --- AI provider adapters, policies and orchestration.
-   `worker/` or existing worker workspace --- dedicated worker entry
    point and processors.
-   `shared/` --- safe shared types, schemas and contracts.
-   `tests/` --- unit, integration and end-to-end coverage.

Keep server-only modules out of client bundles. Enforce runtime
boundaries explicitly. Avoid importing Node-only packages into
Edge/client contexts. Select Node.js runtime for routes requiring
Prisma, filesystem, FFmpeg coordination or Node dependencies. Do not
force all routes into one runtime if some have different requirements.

Use clear domain/service/repository boundaries. Avoid moving the entire
old API into one oversized route handler. Keep validation, authorization
and business rules in reusable server-side services.

## 6. Authentication, authorization and account rules

Preserve and strengthen the existing authentication model. Verify the
current implementation before changing it.

Required controls include:

-   Secure password handling and session lifecycle.
-   Login throttling and abuse protection.
-   Email verification and password reset flows where present/planned.
-   Revocable sessions and safe logout behavior.
-   Server-side authorization on every protected operation.
-   CSRF/origin protections appropriate to the chosen auth model.
-   Secure cookie settings and no secrets in client bundles.
-   Consistent error handling that does not leak account existence or
    internal details unnecessarily.
-   Audit events for sensitive authentication and administrative
    actions.

### One account, one channel

The product rule is exactly one channel per account/email. Preserve
first-channel onboarding, but remove multi-channel/add-another-channel
UI. Enforce the rule server-side with appropriate database constraints
or transactional safeguards only after a separately approved migration
plan. UI-only enforcement is insufficient.

### Roles and privileged access

-   `SUPER_ADMIN` is the founder/owner role and exclusively controls
    finance, platform settings, audit access and creation/management of
    all partner ADMIN and MODERATOR accounts.
-   There are exactly three partner ADMIN seats as previously specified;
    ADMIN is for creator support only and has no finance access.
-   MODERATOR accounts are restricted to assigned moderation duties.
    They cannot create roles, appoint staff, alter permissions or access
    financial controls.
-   No ADMIN or MODERATOR may access founder-only finance, balances,
    settlements, payouts or sensitive settings.
-   Enforce permissions in server-side policy checks, not just hidden
    navigation.
-   Owner-only admin URLs must remain high-entropy and private. Do not
    expose actual private paths in general documentation, logs,
    screenshots or public prompts. Use the private owner-only document
    already maintained by the project; do not create duplicates.

## 7. Complete frontend and product experience

Migrate and complete the actual WatchTube frontend, not a generic
landing-page template.

Inspect and preserve all existing implemented workflows. At minimum,
verify the repository's current scope across:

-   Public landing/discovery and navigation.
-   Sign-up, sign-in, verification, password recovery and account
    settings.
-   User profiles and channel pages.
-   First-channel onboarding and channel customization.
-   Video upload, upload progress, processing state, playback and
    failure recovery.
-   Video watch page, metadata, descriptions and related content.
-   Search, categories, feeds and discovery.
-   Comments, likes, subscriptions/follows and other existing community
    interactions.
-   Creator Studio dashboard, content management and analytics.
-   Notifications and user preferences.
-   Admin creator-support workflows.
-   Assigned moderation workflows.
-   Founder-only platform controls and finance views.
-   Monetization and eligibility/application workflows.
-   Responsive layouts, accessibility, loading, empty, error and
    offline/degraded states.

Do not invent unsupported capabilities or populate screens with false
metrics. For every view, connect real data or present an honest empty
state.

### Monetization and financial integrity

Preserve the provider-agnostic advertising design and existing Adsterra
starter-adapter direction if present in the repository. Preserve the
manual WatchTube Partner (WTP) review approach, anytime
application/reapplication and the decision not to impose an arbitrary
harsh 1,000-subscriber/4,000-hour gate. Do not create retroactive
revenue, fake earnings, placeholder 50/50 splits or unverified financial
balances. Finance remains founder-only.

## 8. AI-ready platform --- core architectural requirement

AI is a first-class capability of WatchTube's architecture. It must not
be bolted on as an isolated demo or hard-coded dependency on a single
provider.

The implementation should establish a safe, extensible foundation and
deliver the AI capabilities that can be implemented reliably within the
current repository, budget and available providers. Do not claim a
feature is operational if it is only a UI mock, interface, stub or
future design.

### 8.1 AI platform layer

Create or adapt a provider-agnostic AI service boundary with:

-   Provider adapters and model capability metadata.
-   Centralized configuration and server-only API credentials.
-   Task-specific routing (e.g. text generation, embeddings,
    transcription, classification, image understanding) based on
    supported provider capabilities.
-   Timeouts, bounded retries, rate limits, circuit breakers and
    graceful degradation.
-   Per-task usage/cost tracking where provider data permits.
-   Caching and deduplication for repeatable requests.
-   Prompt/version management for production prompts.
-   Structured output validation and schema enforcement.
-   Safety policy checks, moderation boundaries and human review paths.
-   Data minimization and retention controls.
-   Explicit consent/notice where user content is sent to external AI
    providers.
-   Provider outage handling that does not break core WatchTube
    functionality.

Do not hard-code secrets, model names or provider assumptions throughout
product features. Keep adapters replaceable. Do not add paid AI services
or incur charges without owner approval. Prefer optional configuration
and a no-AI fallback path.

### 8.2 AI-powered recommendations

Design a recommendation system that can progressively combine:

-   User-declared interests and preferences.
-   Watch and interaction signals where legally and appropriately
    collected.
-   Content metadata and category relevance.
-   Freshness and trend signals.
-   Diversity and creator-discovery factors.
-   Explicit negative feedback and "not interested" signals.
-   Safety/eligibility filters.
-   Anti-spam and manipulation signals.

Important requirements:

-   Do not equate popularity with quality or show only already-large
    creators.
-   Include exploration/diversity so new and smaller creators can be
    discovered.
-   Do not fabricate watch history, engagement or recommendation
    performance.
-   Start with a transparent deterministic baseline if AI models/data
    are not yet available.
-   Keep recommendation ranking testable and measurable.
-   Provide user controls and respect privacy/consent.
-   Never let an AI model bypass moderation, age/safety or visibility
    rules.

### 8.3 Intelligent semantic search

Prepare search architecture for hybrid retrieval:

-   Existing keyword/full-text search remains available.
-   Embeddings/vector retrieval may be added behind an adapter when
    infrastructure and cost are approved.
-   Combine semantic relevance with metadata, freshness and safety
    filters.
-   Search only content the requesting user is authorized to discover.
-   Validate and sanitize query input.
-   Keep search useful if embedding generation or an external AI
    provider is unavailable.

Do not introduce an unapproved database extension or production schema
migration. Document any vector storage proposal separately for approval.

### 8.4 Video and content understanding

Prepare asynchronous jobs for supported analysis of video metadata and
content, potentially including:

-   Transcription/captions.
-   Language identification.
-   Topic/category suggestions.
-   Safe content summaries.
-   Searchable transcript segments.
-   Timestamped chapter suggestions.
-   Accessibility improvements.

Only process media through authorized, privacy-aware workflows. Heavy
work belongs in the worker or an appropriate external processing
service, not a normal Vercel request. Use explicit job states and
retries. Do not claim visual/audio analysis if the selected provider
cannot perform it. Never make unsupported claims based only on a title
or thumbnail.

### 8.5 AI Creator Assistant

Provide an optional creator-facing assistant that can help with:

-   Title and description suggestions.
-   Tag/category suggestions.
-   Content organization.
-   Thumbnail feedback or generation only if a supported image provider
    is configured and approved.
-   Analytics explanations based on real channel data.
-   Content planning and accessibility suggestions.

AI suggestions must be editable and clearly labeled. Never publish,
change channel settings, spend money or take consequential action
without the creator's explicit confirmation. Do not fabricate analytics
or promise views, subscribers or earnings.

### 8.6 AI-assisted moderation and platform protection

AI may help flag potential spam, scams, harassment, policy violations,
coordinated manipulation or suspicious engagement. It must be an
assistant to the established human moderation and enforcement process.

-   AI flags are not proof.
-   Human moderators retain authority over consequential decisions,
    subject to role permissions and platform policy.
-   Provide evidence, confidence/uncertainty and reason codes where
    technically supported.
-   Provide appeal/review paths consistent with existing product policy.
-   Avoid automated permanent bans or financial penalties based solely
    on an AI score.
-   Do not expose sensitive detection signals to users who could abuse
    them.
-   Keep moderation audit trails and least-privilege access.
-   Do not use AI to infer protected or sensitive personal traits.

### 8.7 AI operations and governance

Add operational controls for:

-   Feature flags and staged activation.
-   Per-user/per-task rate limits and quotas.
-   Budget ceilings and kill switches.
-   Usage, latency, error and provider-health metrics.
-   Prompt and model version traceability.
-   Evaluation datasets that contain no fabricated production claims.
-   Human review of high-impact decisions.
-   Data retention/deletion policy and provider data handling.
-   Safe fallback behavior when AI is disabled, rate-limited or
    unavailable.

AI should enhance WatchTube, not become a single point of failure.
Browsing, playback, login, uploads and core creator workflows must
remain available when AI providers are unavailable, except for the
specific optional AI task.

## 9. Background jobs, queues and media lifecycle

Preserve existing BullMQ semantics and define stable, versioned job
contracts. Verify all existing job types before changing names or
payloads.

Required behavior:

-   Job creation is idempotent where possible.
-   Job state transitions are explicit and persisted consistently.
-   Retry policy distinguishes transient and permanent failures.
-   Backoff is bounded; poison jobs are surfaced for review.
-   Worker shutdown stops accepting new work and safely completes or
    releases current work.
-   Duplicate delivery does not create duplicate media, financial events
    or moderation actions.
-   Worker restart resumes recoverable work.
-   Application API responses do not wait for transcoding to complete.
-   Users see accurate queued, processing, completed and failed states.
-   Temporary files are cleaned safely without deleting source uploads
    prematurely.
-   Logs include correlation/job IDs but never secrets or sensitive
    media contents.

Document queue dependencies and Redis hosting requirements. Do not
assume Render includes Redis. Verify the existing Redis provider,
network access, TLS requirements, availability and cost. Do not create
or purchase a new Redis service without approval.

## 10. Vercel runtime, deployment and reliability requirements

-   Use Vercel for the unified Next.js application.
-   Audit every route for serverless execution limits, request body
    limits, runtime compatibility and cold-start implications.
-   Keep long-running transcoding and persistent queue consumers out of
    Vercel request handlers.
-   Keep large media uploads direct to R2 using the established secure
    flow.
-   Avoid holding open HTTP requests while processing videos or long AI
    tasks.
-   Ensure normal app/API routes are independent of Render worker
    availability.
-   Configure health/readiness semantics that distinguish web
    application health from worker health.
-   Add clear degraded-state handling when worker, Redis, Neon or AI
    providers are unavailable.
-   Do not assume all Vercel capabilities are free. No plan upgrade or
    purchase is authorized.

**Deployment is not authorized by this specification.** Local/source
implementation and safe verification only. No production deployment,
production migrations, live configuration changes, DNS changes, traffic
cutover, credential rotation or infrastructure modification.

## 11. Security, privacy and observability

-   Validate all inputs at trust boundaries.
-   Apply authorization at the service/data boundary.
-   Use parameterized database operations and safe transaction handling.
-   Protect against IDOR, privilege escalation, CSRF, XSS, SSRF,
    injection, upload abuse and mass assignment.
-   Enforce upload size/type/ownership and safe object-key generation.
-   Keep private/raw media private.
-   Do not log passwords, tokens, signed URLs, secrets or private
    content.
-   Redact sensitive fields in errors and telemetry.
-   Use structured logs with correlation IDs.
-   Add monitoring for API latency/errors, worker health, queue
    depth/age, failed jobs, media processing latency, database
    connectivity and AI provider usage.
-   Alert on stuck queues, repeated failures and abnormal cost/usage
    where monitoring infrastructure exists.
-   Keep user-facing status truthful; never display fake uptime,
    performance or activity metrics.

## 12. Testing and evidence gates

All reported results must be generated during this implementation, with
commands, dates, environment scope and actual outputs. Historical test
counts are context only, not current evidence.

### Gate A --- discovery baseline

-   Repository inventory completed.
-   Existing worktree changes preserved.
-   Route and domain-service mapping complete.
-   Existing tests run and baseline failures documented.
-   Database and R2 inspected without modification.
-   Worker/queue architecture inspected.

### Gate B --- architecture and compatibility

-   Next.js app structure established without discarding the existing
    product.
-   Server/client/runtime boundaries verified.
-   Prisma/Neon access compatibility tested in a safe environment.
-   R2 signing/upload contract verified without changing production
    configuration.
-   Worker can build and start in a safe local/test environment.
-   Queue/job contracts documented.

### Gate C --- migrated functionality

-   Every existing API responsibility mapped to a Next.js service/route
    or worker task.
-   Authentication and role checks verified server-side.
-   One-channel rule preserved and tested.
-   Core user, creator, Studio, moderation and admin journeys tested.
-   No fake metrics or fabricated financial data.
-   Old API is not removed until parity evidence is accepted.

### Gate D --- AI foundation

-   Provider interface and no-provider fallback verified.
-   Secrets remain server-side.
-   Rate limits, timeout, retry and cost controls tested.
-   AI feature flags and kill switch tested.
-   AI outage does not break core application paths.
-   Recommendations/search/content-analysis/creator-assistant/moderation
    capabilities are labeled accurately as implemented, partial, stubbed
    or planned.
-   Human review is preserved for consequential moderation decisions.
-   No paid provider activation without approval.

### Gate E --- regression and release readiness

-   Unit, integration, security, worker and frontend tests run.
-   Production build succeeds.
-   Type checking and linting succeed or remaining failures are clearly
    documented.
-   Critical user journeys are tested end-to-end.
-   Accessibility and responsive checks completed.
-   No secrets or private owner URLs in tracked files or reports.
-   No unapproved production changes occurred.
-   Risks and remaining blockers listed honestly.

Do not claim a gate passed based on code inspection alone where runtime
evidence is required. Do not weaken tests, suppress errors or fabricate
screenshots/logs.

## 13. Required deliverables

Return:

1.  Complete updated project source in a ZIP, excluding secrets,
    dependency caches and generated build artifacts unless specifically
    needed.
2.  Technical implementation report describing architecture, migration
    mapping and decisions.
3.  Inventory of migrated routes/features with status and test evidence.
4.  List of files materially added, modified and removed, with reasons.
5.  Test/build/typecheck/lint results with exact commands and truthful
    outputs.
6.  Database compatibility report based on read-only inspection; list
    any proposed migration separately.
7.  R2 compatibility report confirming no live configuration was
    changed.
8.  Worker setup/run instructions, required environment variable **names
    only**, queue contracts and health/recovery behavior.
9.  AI architecture report identifying provider adapters, implemented
    capabilities, stubs, feature flags, data flows, privacy controls and
    cost safeguards.
10. Deployment readiness checklist for a later, separately approved
    release. Do not deploy.

## 14. Explicitly prohibited actions

Without separate, explicit owner approval, do not:

-   Deploy to Vercel, Render or any production host.
-   Run production database migrations or destructive SQL.
-   Change Neon schema/data or rotate database credentials.
-   Change Cloudflare R2 buckets, access, CORS, policies or credentials.
-   Purchase or upgrade hosting, Redis, AI or third-party services.
-   Change DNS, domains, production environment variables or traffic
    routing.
-   Delete the old API before verified migration parity.
-   Remove tests or weaken security to make builds pass.
-   Create fake production users, content, analytics, financial records
    or moderation evidence.
-   Reveal secrets, private owner URLs or privileged access details.
-   Replace existing WatchTube with a generic starter application.

## 15. Acceptance criteria

The migration is acceptable only when:

-   One principal Next.js full-stack application contains the migrated
    web product and ordinary backend responsibilities.
-   The dedicated Render Background Worker remains a separate process
    for persistent queue/video workloads.
-   Ordinary application/API requests do not rely on Render worker
    availability.
-   Existing Neon and R2 are preserved and compatible.
-   Existing business logic, security and user workflows are preserved
    or explicitly accounted for.
-   The frontend is complete against the repository's verified feature
    inventory.
-   AI foundations are provider-agnostic, optional, governed and
    failure-isolated; implemented AI features are evidenced rather than
    claimed.
-   Tests and build evidence support the completion claims.
-   No unauthorized production or infrastructure changes have occurred.
-   The owner receives the complete project ZIP and technical report.

------------------------------------------------------------------------

# SOLID.TECH --- COPY-READY IMPLEMENTATION INSTRUCTION

You are the engineering implementation team for WatchTube. Read this
entire master specification before changing code. Inspect the entire
uploaded WatchTube project ZIP and its repository structure. This
specification is the controlling instruction.

I authorize the **complete source-code migration** of the existing
WatchTube project into one unified full-stack Next.js application
targeting Vercel, with the existing Neon PostgreSQL database and
existing Cloudflare R2 storage preserved, plus a separate dedicated
Render Background Worker for persistent BullMQ, FFmpeg, FFprobe and
video-transcoding jobs.

I also authorize building an **AI-ready architectural foundation** as
specified above: provider-agnostic AI adapters, safe orchestration,
optional feature activation, cost controls, privacy protections,
fallback behavior and clear implementation status for recommendations,
intelligent search, video understanding, creator assistance and
AI-assisted moderation/platform protection. Do not incur paid AI usage
or activate paid services without separate approval.

This is not a greenfield rewrite. Preserve the existing WatchTube
product, frontend work, backend business logic, authentication,
authorization, security, tests, database compatibility, R2 integration,
worker contracts and existing user journeys. Do not replace it with a
generic template. Do not discard working code merely to simplify the
migration.

Work in disciplined phases: discover and establish a baseline; map every
existing route and responsibility; implement the Next.js migration;
preserve the separate worker; complete the actual frontend; establish
the AI foundation; run the verification gates; then deliver the complete
source ZIP and technical report. Keep all existing unrelated work and
uncommitted changes safe.

The Render worker must not serve as the ordinary API. The Next.js
application on Vercel must independently handle normal browsing,
authentication, account and Studio requests. Worker unavailability may
delay background processing, but jobs must remain recoverable and the
core application must remain usable.

Do not run production migrations, deploy, change live environment
variables, change DNS/traffic, modify live R2/Neon configuration, rotate
credentials, purchase services or change infrastructure. Do not expose
secrets or private owner URLs. These actions require separate approval.

Do not fabricate users, channels, videos, views, subscribers, watch
time, revenue, earnings, test results or operational status. Do not
weaken tests or security to claim success. Report partial work, blockers
and unverified assumptions honestly.

Deliver the complete updated project ZIP, migration mapping, technical
report, exact test/build evidence, database and R2 compatibility
findings, worker operating instructions, AI architecture/implementation
status and a deployment-readiness checklist. Production deployment and
live changes remain explicitly unauthorized.

**Begin with repository discovery and baseline evidence. Do not skip
directly to rewriting code.**
