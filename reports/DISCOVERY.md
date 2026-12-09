# Discovery baseline

Source archive contains no .git directory; branch/history/uncommitted status cannot be recovered. Original SHA-256 checksums retained outside the source tree for the file-change manifest.

## Existing structure

| Area | Existing implementation |
|---|---|
| Web | React 19, Vite 8, React Router, Tailwind 3; existing product components retained |
| API | Express 4, Zod, JWT/revocable DB sessions, role policies and domain services |
| Database | Prisma 5.22; PostgreSQL/Neon; 13 source migrations |
| Worker | BullMQ 4, ioredis 5, FFmpeg/FFprobe, R2, email outbox |
| Mobile | Expo client retained; API contracts must remain compatible |

## API responsibility inventory

Full mount-aware route inventory is in API_ROUTE_INVENTORY.json. Entries include router-relative paths; combine with mounts in the composition root. No private owner UI URLs are included.

| Existing responsibility | Current location | Target | Status | Evidence / remaining risk |
|---|---|---|---|---|---|
| admin-management (12 routes/mounts) | `apps/api/src/routes/admin-management.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| admin-users (6 routes/mounts) | `apps/api/src/routes/admin-users.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| admin (17 routes/mounts) | `apps/api/src/routes/admin.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| analytics (2 routes/mounts) | `apps/api/src/routes/analytics.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| approval-requests (3 routes/mounts) | `apps/api/src/routes/approval-requests.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| auth (11 routes/mounts) | `apps/api/src/routes/auth.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| ceo-dashboard (10 routes/mounts) | `apps/api/src/routes/ceo-dashboard.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| channel-image-upload (0 routes/mounts) | `apps/api/src/routes/channel-image-upload.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| channel (4 routes/mounts) | `apps/api/src/routes/channel.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| creator-comments (0 routes/mounts) | `apps/api/src/routes/creator-comments.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| feed (4 routes/mounts) | `apps/api/src/routes/feed.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| founder (4 routes/mounts) | `apps/api/src/routes/founder.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| health (2 routes/mounts) | `apps/api/src/routes/health.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| interaction (9 routes/mounts) | `apps/api/src/routes/interaction.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| invitation-public (2 routes/mounts) | `apps/api/src/routes/invitation-public.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| moderator-invitation-public (2 routes/mounts) | `apps/api/src/routes/moderator-invitation-public.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| moderator-management (12 routes/mounts) | `apps/api/src/routes/moderator-management.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| moderator-moderation (1 routes/mounts) | `apps/api/src/routes/moderator-moderation.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| monetization (2 routes/mounts) | `apps/api/src/routes/monetization.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| notifications (6 routes/mounts) | `apps/api/src/routes/notifications.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| payments (6 routes/mounts) | `apps/api/src/routes/payments.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| settlements (11 routes/mounts) | `apps/api/src/routes/settlements.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| shorts-monetization-admin (2 routes/mounts) | `apps/api/src/routes/shorts-monetization-admin.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| studio (1 routes/mounts) | `apps/api/src/routes/studio.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| support-cases (7 routes/mounts) | `apps/api/src/routes/support-cases.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| trust (4 routes/mounts) | `apps/api/src/routes/trust.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| video-upload (11 routes/mounts) | `apps/api/src/routes/video-upload.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| wallet (5 routes/mounts) | `apps/api/src/routes/wallet.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| wtpp-applications (2 routes/mounts) | `apps/api/src/routes/wtpp-applications.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| wtpp-oversight (2 routes/mounts) | `apps/api/src/routes/wtpp-oversight.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |
| wtpp-review (1 routes/mounts) | `apps/api/src/routes/wtpp-review.route.ts` | Next Node route adapter → same domain router/service | Shared implementation migrated | Existing route/security suite; transport and browser evidence in IMPLEMENTATION_REPORT.md |

## Product screens

| Source screen | Target route group | Status |
|---|---|---|
| `apps/web/src/pages/ChannelPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/ForYouPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/HomePage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/NotFoundPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/ProfilePage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/SearchPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/ShortsPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/SubscriptionsPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/TrendingPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/WatchPage.tsx` | Public/viewer | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/AdminDashboard.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/AdminEntryGate.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/FounderEntry.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/FounderPortal.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/ModeratorPortal.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/PartnerAdminPortal.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/RevenuePage.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/admin/ShortsRateSettings.tsx` | private staff server-resolved routes | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/auth/AcceptInvitationPage.tsx` | Auth | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/auth/EmailVerificationPage.tsx` | Auth | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/auth/LoginPage.tsx` | Auth | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/auth/PasswordResetPage.tsx` | Auth | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/auth/RegisterPage.tsx` | Auth | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/studio/CommentsPage.tsx` | Studio | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/studio/ContentPage.tsx` | Studio | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/studio/DashboardPage.tsx` | Studio | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/studio/MonetizationPage.tsx` | Studio | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/studio/SettingsPage.tsx` | Studio | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/studio/StudioChannelSelect.tsx` | Studio | Integrated in Next; see MIGRATION_MAP.md |
| `apps/web/src/pages/studio/StudioLayout.tsx` | Studio | Integrated in Next; see MIGRATION_MAP.md |

## Dependencies and environment

ENVIRONMENT_INVENTORY.json contains variable names only, grouped by source. secret.env and .neon are private input and excluded from delivery. Original tests are retained. Baseline commands and outputs are in evidence/baseline-*.log. No production configuration was loaded into builds/tests.

## Integrations

Neon metadata was queried in an explicit READ ONLY transaction. R2 live check is blocked by missing account endpoint/public media settings; source signing and loopback storage tests remain verifiable. Redis/worker tests use loopback or dependency injection. Existing deterministic recommendations already include diversity and interaction signals. No existing external AI provider integration was identified.
