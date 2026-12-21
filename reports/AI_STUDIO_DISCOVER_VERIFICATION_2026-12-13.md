# AI Studio, Discover, Verification, and PWA Verification Report

Date: 2026-12-13
Scope: local-only verification. No migrations were applied, no deployment or commit was performed, and no production service was changed.

## Root causes

1. **Every local API request returned a generic 503.**
   `apps/app/scripts/with-root-env.cjs --local` selected the loopback database and set `WATCHTUBE_LOCAL_ONLY=1`, but left the hosted root `REDIS_URL` in place. The API endpoint safety guard rejected the mixed configuration while the API module was being imported. `apps/app/server/dispatch.ts` then returned `This service is temporarily unavailable` for Discover, account verification, and every other API call.

2. **Account verification depended on Redis.**
   The distributed auth limiter was applied to session and token-confirmation routes as well as credential entry. When local Redis was unavailable, those routes failed before reaching the verification handler, producing the same generic 503 instead of the real token result.

3. **The public AI destination still existed.**
   `/assistant` was reachable in the public viewer shell. A page-level `redirect()` also streamed a 200 shell under the root loading boundary before redirecting on the client, so it was not a reliable HTTP redirect.

4. **The service worker could replay private documents offline.**
   Navigation responses were eligible for caching. A cached Studio, AI, support, or account document could be shown offline, exposing stale private UI.

## Corrections

- Local launchers now force a validated loopback Redis URL:
  - `apps/app/scripts/with-root-env.cjs`
  - `apps/app/scripts/local-endpoint-safety.cjs` (new)
  - `apps/api/scripts/dev-local.cjs`
- The API safety guard was not weakened. Only the local endpoint selection changed.
- API initialization and dispatch failures now log a bounded, URL/credential-redacted cause:
  - `apps/app/server/dispatch.ts`
  - `apps/app/server/startup-error.ts` (new)
- The distributed auth limiter is scoped to credential-entry and email-dispatch paths (`/login`, `/register`, `/password-reset/request`, `/email-verification/request`, `/auth/login`, `/setup`). Session restoration, sign-out, and token confirmation no longer depend on Redis:
  - `apps/api/src/runtime/abuse.ts`
- The public `/assistant` page was replaced with a route handler that returns a real `307` and a relative `Location: /studio/assistant`. It never renders assistant content:
  - `apps/app/app/(viewer)/assistant/route.ts` (new; previous page removed)
  - `apps/web/src/App.tsx` public route redirects to `/studio/assistant`
- Public navigation, Home, and the browser DOM contain no AI assistant entry. Studio remains the only AI surface, behind `RequireAuth`:
  - `apps/web/tests/aiStudioPwa.test.mjs`
  - Browser verification listed below
- Service workers in both apps are identical `v2` workers:
  - Navigation documents are network-only and fall back to `/offline.html`
  - `/api/` and cross-origin traffic are never intercepted
  - Non-current caches are deleted on activation
  - `apps/app/public/sw.js`, `apps/web/public/sw.js`

## Verification results

### Package tests

| Suite | Result |
| --- | --- |
| `@watchtube/app` | 15/15 passed |
| `@watchtube/web` | 133/133 passed |
| `@watchtube/ai` | 62/62 passed |
| `@watchtube/mobile` | 23/23 passed |
| `@watchtube/database` | 17/17 passed |
| `@watchtube/api` | 478 passed, 1 failed, 2 skipped (481 total) |

The single API failure is the **Phase 7.1 Integrated Stack** test. It failed because no Redis server is available at `127.0.0.1:6379` (`MaxRetriesPerRequestError`, `ECONNREFUSED`). It is an environment dependency, not a code failure. The two skips include the live-Redis advertising integration, skipped for the same reason.

### Typecheck, lint, build

- `@watchtube/app` typecheck: passed (re-run after the production build regenerated route types)
- `@watchtube/api` typecheck: passed
- `@watchtube/mobile` typecheck: passed
- `pnpm lint`: 0 errors; web reported 37 pre-existing warnings, app 0 warnings
- `pnpm build`: passed for database, AI, API, Next app, and worker
- Next build produced 24 static pages and listed `/assistant` as a dynamic route

### Production-mode HTTP checks (`127.0.0.1:4000`)

| Check | Result |
| --- | --- |
| `GET /api/v1/videos?page=1&limit=3` | `200` with real local database rows |
| `GET /api/v1/auth/me` (anonymous) | `401` |
| `GET /api/v1/health` | `200` |
| `GET /api/v1/ready` | `200` degraded: database connected, Redis unavailable, storage configured |
| `POST /api/v1/auth/email-verification/confirm` (invalid token) | `400` with `The verification token is invalid or expired.` |
| `GET /api/v1/ai/chat/history` (anonymous) | `401` |
| `GET /assistant` | `307`, `Location: /studio/assistant`, empty body |
| `GET /` | `200`, no assistant link or AI label |

### Real headless Chrome checks

Chrome was launched through `playwright-core` against the production build:

- Home rendered the **Discover** heading and the real local video `WSC Escrow Held Video`.
- Home had zero links containing `/assistant` and zero `AI Assistant` text.
- Anonymous `/studio/assistant` redirected to `/auth/login`; the login page rendered its heading, email field, and password field. No consent copy or Human Support control was present.
- Anonymous `/assistant` redirected through Studio to `/auth/login`; no assistant content was rendered.
- Submitting an invalid email-verification token displayed the backend message `The verification token is invalid or expired.` rather than a generic unavailable message.

### PWA offline check

- Only `watchtube-static-v2` existed in Cache Storage.
- It held 8 precached shell assets; no `/`, `/assistant`, `/studio`, or private document paths were cached.
- With the browser offline:
  - `/studio/assistant` displayed the `WatchTube is offline` page.
  - `/watch/<uuid>` displayed the `WatchTube is offline` page.
- The private Studio document was not replayed from cache.

## Blockers and limitations

- **Redis is unavailable locally.** No `redis-server`, Docker, or WSL distribution is installed. Redis-dependent integration tests and queue features remain degraded. This is why the Phase 7.1 API test fails.
- **Live AI responses were not verified.** `WATCHTUBE_AI_ENABLED` is unset and no approved provider is configured. The UI correctly reports unavailable/disabled states.
- **AI conversation persistence is not active locally.** The three pending migrations were not applied, as required:
  - `20261211114921_support_case_ai_context_and_attachments`
  - `20261212120000_viewer_hidden_videos`
  - `20261212120100_ai_conversations`
  Migration status reports 16 migrations found and these 3 unapplied. `AiConversation`, `AiMessage`, `ViewerHiddenVideo`, and `SupportCaseAttachment` remain absent from the local database.
- **Successful account verification was not exercised.** Only the invalid-token path was tested because no valid verification email/token was available.
- **Real PWA installation and standalone launch were not performed.** Offline navigation and cache behavior were verified in headless Chrome; the install prompt and installed-app launch remain untested.
- **Node version mismatch.** The repository requires Node 22.x; the verification environment used Node 26.4.0, which emits an unsupported-engine warning.
- **`next start` warns about `output: 'standalone'`.** The local production server worked for verification, but the warning indicates the standalone server entry should be used for a self-hosted launch. This does not affect a Vercel deployment.

## Task-relevant files

New or replaced:

- `apps/app/app/(viewer)/assistant/route.ts`
- `apps/app/server/startup-error.ts`
- `apps/app/scripts/with-root-env.cjs`
- `apps/app/scripts/local-endpoint-safety.cjs`
- `apps/app/public/sw.js`
- `apps/web/public/sw.js`
- `apps/web/src/pages/WatchTubeAssistantPage.tsx`
- `apps/web/src/pages/studio/AssistantPage.tsx`
- `packages/ai/src/local-assistant.ts`
- `packages/ai/tests/local-assistant.test.cjs`
- `apps/web/tests/aiStudioPwa.test.mjs`
- `apps/web/tests/authRecovery.test.mjs`
- `apps/app/tests/local-environment.test.ts`
- `apps/app/tests/startup-diagnostics.test.ts`

Modified:

- `apps/app/server/dispatch.ts`
- `apps/app/app/studio/assistant/page.tsx`
- `apps/app/scripts/with-root-env.cjs`
- `apps/api/scripts/dev-local.cjs`
- `apps/api/src/runtime/abuse.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/components/layout/Header.tsx`
- `apps/web/src/components/layout/Sidebar.tsx`

The working tree already contained substantial unrelated uncommitted and untracked work before this task. It was preserved; no reset, clean, commit, or deployment was performed.

## Launch readiness

**Not launch-ready for live AI or AI conversation persistence.** The public AI exposure, Discover API failure, account-verification failure, and PWA private-document caching defects are corrected and verified. Studio AI remains auth-gated with its history and Human Support handoff intact, but live model calls require an approved provider and the persistence tables require the pending migrations. Redis-dependent API integration also remains unverified in this environment.

Recommended next steps, each requiring separate authorization:

1. Apply the three pending migrations in a controlled environment and re-run the AI persistence tests.
2. Configure an approved AI provider and verify one real Studio conversation end to end.
3. Run the Redis-dependent API suite with a live loopback Redis instance.
4. Perform a real PWA install/standalone offline launch on a supported browser.
