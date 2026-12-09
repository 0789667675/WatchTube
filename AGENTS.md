# WatchTube Monorepo Architecture & Guidelines

## Architecture Breakdown
- **Turborepo** + **pnpm workspaces** for monorepo management.
- `apps/app`: principal Next.js App Router application; same-origin Node route handlers.
- `apps/web`: retained React product components and legacy Vite verification host.
- `apps/api`: shared domain services and Express composition consumed in-process by Next; legacy listener retained for parity.
- `apps/worker`: separate persistent BullMQ/FFmpeg/email worker.
- `packages/ai`: governed optional server-only provider boundary and browser-safe contracts.
- `packages/database`: Prisma schema and PostgreSQL configuration.
- `packages/types`: Shared TypeScript interfaces and DTOs.
- `packages/config`: Shared ESLint, Prettier, and TypeScript configurations.

## Command Reference
- `pnpm install`: Install dependencies across all workspaces.
- `pnpm build`: Generate Prisma and build database, AI, shared API, principal Next app and worker in dependency order.
- `pnpm dev`: Start the principal Next app after building its shared dependencies.
- `pnpm lint`: Run linting across the monorepo.
- `pnpm test`: Run tests across the monorepo.

## Coding Standards
- **Strict TypeScript**: All apps and packages must have `strict: true` in their `tsconfig.json`.
- **Validation**: Zod validation must be used on all API boundaries (requests and responses).
- **Styling**: No inline styles in `apps/web`. Use Tailwind CSS utility classes exclusively.

## Cloudflare R2 Integration Guidelines
- Implement zero-egress storage patterns.
- Use presigned URLs (`@aws-sdk/s3-request-presigner`) for client uploads and downloads.
- Direct object reads should be cached via Cloudflare CDN to avoid egress costs.

The uploaded unified master specification controls this source migration. Production deployment, migrations and service changes require separate authorization. Never load secret.env into tests or distribute private staff URLs. Current evidence is under reports; historical root reports are retained context only.
