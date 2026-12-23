import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { HomePage } from './pages/HomePage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { SearchPage } from './pages/SearchPage';
import { TrendingPage } from './pages/TrendingPage';
import { ShortsPage } from './pages/ShortsPage';
import { ForYouPage } from './pages/ForYouPage';
import { WatchPage } from './pages/WatchPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { AcceptInvitationPage } from './pages/auth/AcceptInvitationPage';
import { StudioLayout } from './pages/studio/StudioLayout';
import { ContentPage } from './pages/studio/ContentPage';
import { MonetizationPage } from './pages/studio/MonetizationPage';
import { FounderEntry } from './pages/admin/FounderEntry';
import { PartnerAdminPortal } from './pages/admin/PartnerAdminPortal';
import { ModeratorPortal } from './pages/admin/ModeratorPortal';
import { ADMIN_ROUTES } from './config/adminRoutes';
import { DashboardPage } from './pages/studio/DashboardPage';
import { ChannelPage } from './pages/ChannelPage';
import { SettingsPage } from './pages/studio/SettingsPage';
import { CommentsPage } from './pages/studio/CommentsPage';
import { AuthProvider } from './auth/AuthProvider';
import { RequireAuth, RequireCreatorChannel } from './auth/RequireAuth';
import { ProfilePage } from './pages/ProfilePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { AssistantPage } from './pages/studio/AssistantPage';
import { PasswordResetPage } from './pages/auth/PasswordResetPage';
import { EmailVerificationPage } from './pages/auth/EmailVerificationPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PwaInstallPrompt, PwaUpdatePrompt } from './components/pwa/PwaInstall';
import { SupportCenterPage } from './pages/support/SupportCenterPage';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="feed/subscriptions" element={<SubscriptionsPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="feed/trending" element={<TrendingPage />} />
            <Route path="feed/for-you" element={<ForYouPage />} />
            <Route path="feed/shorts" element={<ShortsPage />} />
            <Route path="shorts" element={<ShortsPage />} />
            <Route path="channel/:handle" element={<ChannelPage />} />
            <Route path="watch/:id" element={<WatchPage />} />
            <Route path="profile" element={<Navigate to="/studio/settings/account" replace />} />
            <Route path="notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
            {/* AI is available only inside Creator Studio. Public bookmarks are
                redirected into the protected Studio experience, never shown here. */}
            <Route path="assistant" element={<Navigate to="/studio/assistant" replace />} />
            <Route path="support" element={<RequireAuth><SupportCenterPage channelId="" /></RequireAuth>} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route path="/auth">
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="accept-invite" element={<AcceptInvitationPage />} />
            <Route path="accept-moderator-invite" element={<AcceptInvitationPage />} />
            <Route path="reset-password" element={<PasswordResetPage />} />
            <Route path="verify-email" element={<EmailVerificationPage />} />
          </Route>

          <Route path="/studio" element={<RequireAuth><StudioLayout /></RequireAuth>}>
            <Route index element={<RequireCreatorChannel><DashboardPage /></RequireCreatorChannel>} />
            <Route path="content" element={<ContentPage />} />
            <Route path="monetization" element={<RequireCreatorChannel><MonetizationPage /></RequireCreatorChannel>} />
            <Route path="comments" element={<RequireCreatorChannel><CommentsPage /></RequireCreatorChannel>} />
            <Route path="assistant" element={<RequireCreatorChannel><AssistantPage /></RequireCreatorChannel>} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="settings/account" element={<ProfilePage />} />
          </Route>
          {ADMIN_ROUTES.FOUNDER_PORTAL && <Route path={ADMIN_ROUTES.FOUNDER_PORTAL} element={<FounderEntry />} />}
          {ADMIN_ROUTES.PARTNER_ADMIN_PORTAL && <Route path={ADMIN_ROUTES.PARTNER_ADMIN_PORTAL} element={<RequireAuth><PartnerAdminPortal /></RequireAuth>} />}
          {ADMIN_ROUTES.MODERATOR_PORTAL && <Route path={ADMIN_ROUTES.MODERATOR_PORTAL} element={<RequireAuth><ModeratorPortal /></RequireAuth>} />}
        </Routes>
        <PwaInstallPrompt />
        <PwaUpdatePrompt />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
