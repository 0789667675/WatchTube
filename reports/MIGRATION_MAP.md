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
