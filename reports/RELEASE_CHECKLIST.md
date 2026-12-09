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
