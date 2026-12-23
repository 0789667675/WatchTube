import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test } from 'node:test';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

async function withVite(run) {
  const vite = await createServer({
    configFile: false,
    root: process.cwd(),
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  });

  try {
    await run(vite);
  } finally {
    await vite.close();
  }
}

function mockAuth(overrides = {}) {
  return {
    state: {
      status: 'authenticated',
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'creator@watchtube.com',
        role: 'CREATOR',
        status: 'GOOD_STANDING',
        permissions: [],
        channel: { id: 'channel-1', name: 'Creator Channel' },
        channels: [{ id: 'channel-1', name: 'Creator Channel' }],
      },
    },
    login: async () => {},
    logout: async () => {},
    refresh: async () => {},
    addChannel: () => {},
    updateChannel: () => {},
    ...overrides,
  };
}

async function renderWithProviders(vite, element, authValue = mockAuth()) {
  const { AuthContext } = await vite.ssrLoadModule('/src/auth/authContext.ts');
  const { ThemeContext } = await vite.ssrLoadModule('/src/components/theme/ThemeProvider.tsx');
  return renderToStaticMarkup(
    createElement(
      ThemeContext.Provider,
      { value: { theme: 'dark', toggleTheme: () => {} } },
      createElement(
        MemoryRouter,
        { initialEntries: ['/studio/assistant'] },
        createElement(AuthContext.Provider, { value: authValue }, element),
      ),
    ),
  );
}

test('AI Assistant is absent from public navigation, Home, and the public viewer route', async () => {
  const [header, sidebar, appRoutes, home, nextViewerAssistant, nextHome, studioAssistantPage] = await Promise.all([
    readFile(new URL('../src/components/layout/Header.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/HomePage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../app/app/(viewer)/assistant/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../app/app/(viewer)/page.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../app/app/studio/assistant/page.tsx', import.meta.url), 'utf8'),
  ]);

  assert.doesNotMatch(header, /\/assistant/);
  assert.doesNotMatch(header, /AI assistant/i);
  assert.doesNotMatch(sidebar, /to="\/assistant"/);
  assert.doesNotMatch(sidebar, /WatchTube AI assistant/);

  // Any legacy public URL forwards into protected Studio; it never renders the
  // assistant inside the public viewer layout.
  assert.doesNotMatch(appRoutes, /WatchTubeAssistantPage/);
  assert.match(appRoutes, /path="assistant" element=\{<Navigate to="\/studio\/assistant" replace \/>\}/);
  assert.match(nextViewerAssistant, /status: 307, headers: \{ Location: '\/studio\/assistant' \}/);
  assert.doesNotMatch(nextViewerAssistant, /WatchTubeAssistantPage/);

  assert.doesNotMatch(home, /assistant/i);
  assert.doesNotMatch(nextHome, /assistant/i);

  // Studio remains the only AI surface and still reuses the real chat backend.
  assert.match(appRoutes, /path="assistant" element=\{<RequireCreatorChannel><AssistantPage \/><\/RequireCreatorChannel>\}/);
  assert.match(studioAssistantPage, /AssistantPage as default/);
});

test('Profile and security live inside protected Studio settings, not global navigation', async () => {
  const [sidebar, accountControls, appRoutes, profilePage, settingsPage, legacyProfileRoute, accountRoute] = await Promise.all([
    readFile(new URL('../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/account/AccountControls.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/ProfilePage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/studio/SettingsPage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../app/app/(viewer)/profile/page.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../app/app/studio/settings/account/page.tsx', import.meta.url), 'utf8'),
  ]);

  assert.doesNotMatch(sidebar, /to="\/profile"|label:\s*'Profile'/);
  assert.doesNotMatch(accountControls, /\/profile|ChannelAvatar/);
  assert.match(appRoutes, /path="profile" element=\{<Navigate to="\/studio\/settings\/account" replace \/>}/);
  assert.match(appRoutes, /path="settings\/account" element=\{<ProfilePage \/>}/);
  assert.match(appRoutes, /path="settings" element=\{<SettingsPage \/>}/);
  assert.match(settingsPage, /to="\/studio\/settings\/account"/);
  assert.match(profilePage, /AccountSecurityPanel/);
  assert.match(profilePage, /Email verification/);
  assert.match(legacyProfileRoute, /redirect\('\/studio\/settings\/account'\)/);
  assert.match(accountRoute, /ProfilePage as default/);
});

test('Studio navigation always shows the AI Assistant entry for creators', async () => {
  await withVite(async (vite) => {
    const { StudioLayout } = await vite.ssrLoadModule('/src/pages/studio/StudioLayout.tsx');
    const html = await renderWithProviders(vite, createElement(StudioLayout));
    assert.match(html, /AI Assistant/);
    assert.match(html, /\/studio\/assistant/);
    assert.match(html, /Overview/);
  });
});

test('viewers without a channel see onboarding and account settings but not creator tools or AI Assistant', async () => {
  await withVite(async (vite) => {
    const { StudioLayout } = await vite.ssrLoadModule('/src/pages/studio/StudioLayout.tsx');
    const auth = mockAuth({
      state: {
        ...mockAuth().state,
        user: { ...mockAuth().state.user, role: 'VIEWER', channels: [] },
      },
    });
    const html = await renderWithProviders(vite, createElement(StudioLayout), auth);
    assert.match(html, /Content/);
    assert.match(html, /Settings/);
    assert.doesNotMatch(html, /AI Assistant|Monetization|Comments|Overview/);
    assert.doesNotMatch(html, /Upload video/);
  });
});

test('Studio AI Assistant page embeds the WatchTube assistant chat', async () => {
  await withVite(async (vite) => {
    const { AssistantPage } = await vite.ssrLoadModule('/src/pages/studio/AssistantPage.tsx');
    const html = await renderWithProviders(vite, createElement(AssistantPage));
    assert.match(html, /AI Assistant/);
    assert.match(html, /Ask a general question/);
    assert.match(html, /Human Support/);
  });
});

test('UI cleanup preserves account security, AI consent, notification security, and financial disclosures', async () => {
  const [security, assistant, notifications, monetization] = await Promise.all([
    readFile(new URL('../src/components/account/AccountSecurityPanel.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/WatchTubeAssistantPage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/NotificationsPage.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/studio/MonetizationPage.tsx', import.meta.url), 'utf8'),
  ]);

  assert.match(security, /revoke sessions you do not recognize/);
  assert.match(security, /Changing your password signs out every device/);
  assert.match(assistant, /operator-configured AI inference service/);
  assert.match(assistant, /Messages are saved to your account/);
  assert.match(notifications, /Security alerts are always delivered/);
  assert.match(notifications, /emailSecurityAlerts.*locked: true/);
  assert.match(monetization, /applying does not guarantee approval/);
  assert.match(monetization, /No fees or payout schedule are provided here/);
});

test('Account security panel renders sessions and change-password controls', async () => {
  await withVite(async (vite) => {
    const { AccountSecurityPanel } = await vite.ssrLoadModule('/src/components/account/AccountSecurityPanel.tsx');
    const html = await renderWithProviders(vite, createElement(AccountSecurityPanel));
    assert.match(html, /Active sessions/);
    assert.match(html, /Change password/);
    assert.match(html, /Loading active sessions/);
  });
});

test('Moderator portal source wires notifications, history, audit, and escalation', async () => {
  const source = await readFile(new URL('../src/pages/admin/ModeratorPortal.tsx', import.meta.url), 'utf8');
  assert.match(source, /\/api\/v1\/notifications/);
  assert.match(source, /\/api\/v1\/admin\/moderation\/history/);
  assert.match(source, /\/api\/v1\/notifications\/read-all/);
  assert.match(source, /\/escalate/);
  assert.match(source, /Escalate to Founder/);
  assert.match(source, /Your review history/);
  assert.match(source, /Your moderation audit activity/);
  assert.match(source, /Mark all read/);
});

test('PWA manifest icons match their declared dimensions in both apps', async () => {
  for (const appRoot of ['../public', '../../app/public']) {
    const base = new URL(appRoot + '/', import.meta.url);
    const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', base), 'utf8'));
    assert.equal(manifest.id, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.background_color, '#000000');
    assert.equal(manifest.theme_color, '#000000');
    assert.ok(manifest.description.length > 0);
    for (const icon of manifest.icons) {
      assert.equal(icon.type, 'image/png');
      const png = await readFile(new URL('.' + icon.src, base));
      assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
      const [width, height] = icon.sizes.split('x').map(Number);
      assert.equal(png.readUInt32BE(16), width, `${icon.src} width`);
      assert.equal(png.readUInt32BE(20), height, `${icon.src} height`);
    }
  }
});

test('PWA manifest, icons, offline page, and service worker ship in both apps', async () => {
  for (const appRoot of ['../public', '../../app/public']) {
    const base = new URL(appRoot + '/', import.meta.url);
    const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', base), 'utf8'));
    assert.equal(manifest.name, 'WatchTube');
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, '/');
    const purposes = manifest.icons.map((icon) => icon.purpose);
    assert.ok(purposes.includes('any'));
    assert.ok(purposes.includes('maskable'));
    for (const icon of manifest.icons) {
      await access(new URL('.' + icon.src, base));
    }
    const worker = await readFile(new URL('sw.js', base), 'utf8');
    assert.match(worker, /watchtube-static-\$\{CACHE_VERSION\}/);
    assert.match(worker, /const CACHE_VERSION = 'v\d+'/);
    assert.match(worker, /url\.pathname\.startsWith\('\/api\/'\)/);
    assert.match(worker, /offline\.html/);
    // Documents are network-only: no navigation response may be stored, so
    // Studio, AI, support and account pages are never replayed from cache.
    assert.doesNotMatch(worker, /cache\.put\('\/index\.html'/);
    const navigationBlock = worker.slice(worker.indexOf('if (isNavigation)'), worker.indexOf('if (isStaticAsset)'));
    assert.doesNotMatch(navigationBlock, /cache\.put/);
    assert.match(worker, /request\.mode === 'navigate'/);
    assert.match(worker, /caches\.delete/);
    assert.match(worker, /Response\.error\(\)/);
    await access(new URL('offline.html', base));
  }

  const webIndex = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(webIndex, /rel="manifest" href="\/manifest\.webmanifest"/);
  const main = await readFile(new URL('../src/main.tsx', import.meta.url), 'utf8');
  assert.match(main, /import\.meta\.env\.PROD/);
  assert.match(main, /registerWatchTubeServiceWorker/);
  const appLayout = await readFile(new URL('../../app/app/layout.tsx', import.meta.url), 'utf8');
  assert.match(appLayout, /manifest: '\/manifest\.webmanifest'/);
  assert.match(appLayout, /PwaRegister/);
});
