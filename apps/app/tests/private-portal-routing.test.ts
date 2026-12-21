import assert from 'node:assert/strict';
import { Module } from 'node:module';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { ReactElement } from 'react';
import { FounderEntry } from '../../web/src/pages/admin/FounderEntry';
import { PartnerAdminPortal } from '../../web/src/pages/admin/PartnerAdminPortal';
import { ModeratorPortal } from '../../web/src/pages/admin/ModeratorPortal';
import { PrivatePortal, canAccessPrivatePortal } from '../components/private-portal';

test('the configured Next catch-all route dispatches to the role-specific private portal', async () => {
  const routeSource = await readFile(new URL('../app/[...privatePortal]/page.tsx', import.meta.url), 'utf8');
  assert.ok(routeSource.includes('resolvePrivatePortal(`/${privatePortal.join(\'/\')}`)'));
  assert.ok(routeSource.includes('<PrivatePortal kind={kind} />'));

  const previous = {
    founder: process.env.WATCHTUBE_FOUNDER_PORTAL_PATH,
    legacyFounder: process.env.FOUNDER_PORTAL_PATH,
    admin: process.env.WATCHTUBE_ADMIN_PORTAL_PATH,
    legacyAdmin: process.env.ADMIN_PORTAL_PATH,
    moderator: process.env.WATCHTUBE_MODERATOR_PORTAL_PATH,
    legacyModerator: process.env.MODERATOR_PORTAL_PATH,
  };
  const fixtures = {
    founder: '/founder-route-fixture-123456789012',
    legacyFounder: '/legacy-founder-fixture-123456789012',
    admin: '/admin-route-fixture-12345678901234',
    moderator: '/moderator-route-fixture-123456789012',
  };
  process.env.WATCHTUBE_FOUNDER_PORTAL_PATH = fixtures.founder;
  process.env.FOUNDER_PORTAL_PATH = fixtures.legacyFounder;
  delete process.env.WATCHTUBE_ADMIN_PORTAL_PATH;
  process.env.ADMIN_PORTAL_PATH = fixtures.admin;
  process.env.WATCHTUBE_MODERATOR_PORTAL_PATH = fixtures.moderator;
  delete process.env.MODERATOR_PORTAL_PATH;
  const require = createRequire(import.meta.url);
  const serverOnlyPath = require.resolve('server-only');
  const originalServerOnly = require.cache[serverOnlyPath];
  const serverOnlyStub = new Module(serverOnlyPath);
  serverOnlyStub.exports = {};
  serverOnlyStub.loaded = true;
  require.cache[serverOnlyPath] = serverOnlyStub;

  try {
    const [{ default: Page }, { resolvePrivatePortal }] = await Promise.all([
      import('../app/[...privatePortal]/page'),
      import('../server/private-portals'),
    ]);
    for (const [kind, path] of Object.entries({
      founder: fixtures.founder,
      admin: fixtures.admin,
      moderator: fixtures.moderator,
    })) {
      const element = await Page({
        params: Promise.resolve({ privatePortal: path.slice(1).split('/') }),
      }) as ReactElement<{ kind: string }>;
      assert.equal(element.type, PrivatePortal);
      assert.equal(element.props.kind, kind);
    }
    assert.equal(resolvePrivatePortal(fixtures.legacyFounder), null);
    process.env.WATCHTUBE_ADMIN_PORTAL_PATH = fixtures.founder;
    assert.equal(resolvePrivatePortal(fixtures.founder), null);
    assert.equal(resolvePrivatePortal(fixtures.admin), null);
  } finally {
    if (originalServerOnly) require.cache[serverOnlyPath] = originalServerOnly;
    else delete require.cache[serverOnlyPath];
    if (previous.founder === undefined) delete process.env.WATCHTUBE_FOUNDER_PORTAL_PATH;
    else process.env.WATCHTUBE_FOUNDER_PORTAL_PATH = previous.founder;
    if (previous.legacyFounder === undefined) delete process.env.FOUNDER_PORTAL_PATH;
    else process.env.FOUNDER_PORTAL_PATH = previous.legacyFounder;
    if (previous.admin === undefined) delete process.env.WATCHTUBE_ADMIN_PORTAL_PATH;
    else process.env.WATCHTUBE_ADMIN_PORTAL_PATH = previous.admin;
    if (previous.legacyAdmin === undefined) delete process.env.ADMIN_PORTAL_PATH;
    else process.env.ADMIN_PORTAL_PATH = previous.legacyAdmin;
    if (previous.moderator === undefined) delete process.env.WATCHTUBE_MODERATOR_PORTAL_PATH;
    else process.env.WATCHTUBE_MODERATOR_PORTAL_PATH = previous.moderator;
    if (previous.legacyModerator === undefined) delete process.env.MODERATOR_PORTAL_PATH;
    else process.env.MODERATOR_PORTAL_PATH = previous.legacyModerator;
  }

  const founder = PrivatePortal({ kind: 'founder' }) as ReactElement;
  assert.equal(founder.type, FounderEntry);

  const admin = PrivatePortal({ kind: 'admin' }) as ReactElement<{ children: ReactElement<{ kind: string; children: ReactElement }> }>;
  assert.equal(admin.props.children.props.kind, 'admin');
  assert.equal(admin.props.children.props.children.type, PartnerAdminPortal);

  const moderator = PrivatePortal({ kind: 'moderator' }) as ReactElement<{ children: ReactElement<{ kind: string; children: ReactElement }> }>;
  assert.equal(moderator.props.children.props.kind, 'moderator');
  assert.equal(moderator.props.children.props.children.type, ModeratorPortal);
});

test('each private entry admits only its active matching staff role', () => {
  const active = (role: string) => ({ role, status: 'GOOD_STANDING' });
  assert.equal(canAccessPrivatePortal('founder', active('SUPER_ADMIN')), true);
  assert.equal(canAccessPrivatePortal('founder', active('ADMIN')), false);
  assert.equal(canAccessPrivatePortal('admin', active('ADMIN')), true);
  assert.equal(canAccessPrivatePortal('admin', active('SUPER_ADMIN')), false);
  assert.equal(canAccessPrivatePortal('moderator', active('MODERATOR')), true);
  assert.equal(canAccessPrivatePortal('moderator', active('ADMIN')), false);
  assert.equal(canAccessPrivatePortal('founder', { role: 'SUPER_ADMIN', status: 'SUSPENDED' }), false);
  assert.equal(canAccessPrivatePortal('admin', { role: 'ADMIN', status: 'RESTRICTED' }), false);
});
