# WatchTube unified application

The principal web product now runs in **apps/app**, a Next.js App Router application. It imports the existing WatchTube React screens and runs the existing API/domain services inside Node route handlers. The BullMQ/FFmpeg/email worker remains a separate process. No Render API call is needed for ordinary requests.

This delivery is source only. No deployment, production migration, infrastructure purchase, DNS change or AI provider activation is authorized. The single controlling specification is [the uploaded master specification](WATCHTUBE_UNIFIED_NEXTJS_AI_READY_MASTER_SPEC_AND_SOLID_PROMPT.md). Start the review with [reports/IMPLEMENTATION_REPORT.md](reports/IMPLEMENTATION_REPORT.md), then the evidence and release checklist it links.

## Local setup

Use Node 22 and pnpm 10.30.3. Install FFmpeg/FFprobe and local PostgreSQL/Redis only when running media/database/queue integration tests. Supply local loopback configuration through environment variables; do not load production credentials or the historical secret environment. The delivery excludes credentials, private path values, dependencies and generated output.

```sh
pnpm install --frozen-lockfile
pnpm build:api
pnpm dev
```

Set local database connection variables, distinct JWT_SECRET and ADS_TRACKING_SECRET values of at least 32 characters, WATCHTUBE_PUBLIC_ORIGIN matching the local browser origin, and WATCHTUBE_LOCAL_ONLY for local runtime. Prisma generation does not migrate a database. Prepare a disposable local schema explicitly using the included migrations before attempting account workflows. See apps/app/.env.example for names and reports/DATABASE_AND_R2.md for the pending production schema review. Configure the existing R2 integration only in an approved environment; core browsing and account screens remain usable without media processing.

Tracked `.env.example` files intentionally contain no database credentials or non-placeholder secret values. For deployment, provide the existing Neon pooled `DATABASE_URL` and direct maintenance `DATABASE_URL_UNPOOLED` through the approved secret store; the database package maps these to Prisma's `WATCHTUBE_DATABASE_URL` and `WATCHTUBE_DIRECT_URL`. Local PostgreSQL URLs are for explicitly isolated local tests only and must never be used as a production fallback.

## Initial local Founder account

Initial Founder provisioning is a local CLI operation, not an HTTP endpoint. From an interactive terminal, run:

```powershell
pnpm founder:bootstrap:local
```

The command reads only the root `.env` setting `WATCHTUBE_LOCAL_DATABASE_URL` and refuses any non-loopback PostgreSQL target; it never falls back to deployment URLs or `secret.env`. It prints the sanitized local host/database target before proceeding. Enter the Founder email, type `OWNER` to confirm that you are the platform owner, then enter and confirm the password using the hidden terminal prompts. Do not pass credentials as command-line arguments or environment variables. Use a password of at least 12 characters.

The operation does not run migrations or mark the email verified. It creates a `GOOD_STANDING` `SUPER_ADMIN`, hashes the password using the existing bcrypt policy, and writes the security audit record in the same transaction. A database containing any existing `SUPER_ADMIN` or a prior `FOUNDER_INITIALIZED` audit event is permanently ineligible for initial bootstrap; the command will not reset, replace, or add another Founder account. If the schema is missing, stop and obtain approval for the required migration rather than running one through this command.

```sh
pnpm build        # database + AI + API + Next + worker
pnpm build:app    # deployment artifact build only; does not deploy
pnpm --filter @watchtube/app start
pnpm test:next
pnpm --filter @watchtube/api test
pnpm --filter @watchtube/web test
pnpm --filter @watchtube/ai test
pnpm --filter @watchtube/worker test
```

Tests that require a database must receive a dedicated loopback test connection. They create disposable data and databases; never point them at shared or production data. Run compilers/tests serially on small machines. The root pnpm test command retains the legacy Turbo task surface; the recorded per-package commands in reports are the authoritative verified workflow.

For a later approved Vercel release, the project root is apps/app and its configuration builds dependencies from the monorepo root. Keep the private staff path values server-side. The old API and Vite packages are retained for parity review, not as separate principal deployments. The AI assistant ships disabled and returns an honest unavailable result until an approved provider, durable controls and budget are explicitly integrated. Worker setup and remaining delivery guarantees are documented in reports/WORKER_REPORT.md.

---

## Retained pre-migration documentation

The content below and other historical root reports describe the earlier architecture. They are preserved for context; current decisions and current verification evidence are in reports and the controlling specification.

# WatchTube

WatchTube is a pnpm monorepo with a Vite/React viewer, an Express API, a
background media worker, and shared Prisma/database packages.

## Local development

Use Node.js compatible with Vite 8 and pnpm 10.30.3. Create
`apps/api/.env` from `apps/api/.env.example` only when you have safe local
configuration to add. The local API can start without PostgreSQL or Redis:
database-backed routes then return HTTP 503, while liveness remains available.
Never copy production credentials into a local development environment.

For the verified local PostgreSQL instance in this workspace, set the
loopback-only connection in the current PowerShell session, then start the
viewer and API:

```powershell
$env:DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/watchtube?schema=public'
$env:DATABASE_URL_UNPOOLED = $env:DATABASE_URL
pnpm dev:app
```

These environment settings are process-local and do not modify an `.env` file.
If you use another local PostgreSQL role or authentication method, substitute
its local-only connection URL. Do not use a production URL.

By default, Vite serves the viewer on port 5173 and the API listens on
`API_PORT=3001`. In local-only mode, the API ignores `PORT`; Vite uses the same
`API_PORT` and always proxies to `127.0.0.1`. `pnpm dev:app` runs the API in
local-only mode. The API loads `apps/api/.env`, not the root `.env`, and refuses
non-loopback database or Redis hosts before opening connections. The Vite
development client ignores `VITE_API_BASE_URL` in local-only mode so requests go
through its local proxy. Vite's normal development proxy also rejects
non-loopback targets.

The API liveness routes are `http://127.0.0.1:3001/health` and
`http://localhost:5173/api/v1/health`. `/api/v1/ready` reports database,
Redis, and storage readiness; it returns 503 when PostgreSQL or the WatchTube
schema is unavailable. Redis and R2 are optional for basic feed and watch
requests; video processing and uploads requiring storage report service errors
instead of claiming success. Missing R2 configuration is reported by variable
name only.

The currently running Windows Redis service was verified as Redis 3.0.504,
which is too old for BullMQ video-worker integration tests. A free Memurai
Developer package (Redis API 7.0 compatible) is available through `winget`, but
the extracted server binary can be run locally without installing or replacing
the existing service. The full-stack integration test requires
`WATCHTUBE_TEST_REDIS_URL` to point to a dedicated loopback Redis instance; it
flushes database 15. The financial integration test uses database 14, and the
distributed replay test accepts `REDIS_HOST`/`REDIS_PORT`. Do not point these
tests at a shared Redis service. Do not treat basic Redis-backed API tests as
evidence that uploads or transcoding work with BullMQ.

```powershell
& 'C:\Program Files\Memurai\memurai-cli.exe' -h 127.0.0.1 -p 6379 ping
```

The applications can also be started independently:

```powershell
pnpm --filter @watchtube/web dev
pnpm --filter @watchtube/api dev
```

For background video processing, first configure a local database, Redis,
Cloudflare R2 credentials, public media URL, and FFmpeg. Then start the worker
separately:

```powershell
pnpm --filter @watchtube/worker dev
```

The worker also requires FFmpeg and the configured storage services. API
database-backed routes require a reachable PostgreSQL database with the
WatchTube schema. Development scripts do not create databases or apply
migrations. The API can serve basic routes without Redis; queue-dependent
operations return 503 until Redis reconnects. Worker local development loads
only `apps/worker/.env` and refuses non-loopback database/Redis endpoints. A
separately started built API or web dev server may use non-loopback services
only when `WATCHTUBE_ALLOW_EXTERNAL_SERVICES=1` is explicitly set after
verifying the target identity. Never use that override for isolated smoke tests.

The API environment example contains placeholders only. Treat any real
credentials previously committed there as exposed and rotate them.

To run only the API and inspect dependency readiness:

```powershell
pnpm --filter @watchtube/api dev
Invoke-RestMethod http://127.0.0.1:3001/health
Invoke-RestMethod http://127.0.0.1:3001/ready
```

Set `API_PORT` in the shell or `apps/api/.env` if port 3001 is occupied; use
the same value for both the API and Vite proxy. Do not start a second server on
an occupied port.

## Checks

```powershell
pnpm build
pnpm --filter @watchtube/api test
pnpm --filter @watchtube/web test
pnpm --filter @watchtube/web lint
node --test tools\backup-system\tests\core.test.mjs tools\backup-system\tests\queue-recovery.test.mjs tools\backup-system\tests\storage.test.mjs tools\backup-system\tests\postgres.test.mjs
```

The backup-system tests are synthetic and local-only; they do not verify a
production backup or restore.
#   W a t c h T u b e  
 # WatchTube
