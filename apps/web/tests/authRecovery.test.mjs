import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { test } from 'node:test';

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

test('email verification succeeds only when the backend confirms success', async () => {
  await withVite(async (vite) => {
    const { createAuthApi } = await vite.ssrLoadModule('/src/auth/authApi.ts');
    const accepted = createAuthApi({
      get: async () => ({ data: {} }),
      post: async () => ({ data: { success: true, message: 'Email verified.' } }),
    });
    await assert.doesNotReject(() => accepted.confirmEmailVerification('x'.repeat(40)));

    const rejected = createAuthApi({
      get: async () => ({ data: {} }),
      post: async () => ({ data: { success: false, message: 'Email verified.' } }),
    });
    await assert.rejects(
      () => rejected.confirmEmailVerification('x'.repeat(40)),
      /did not confirm email verification/,
    );

    const unavailable = createAuthApi({
      get: async () => ({ data: {} }),
      post: async () => {
        throw new Error('Email verification is temporarily unavailable.');
      },
    });
    await assert.rejects(
      () => unavailable.confirmEmailVerification('x'.repeat(40)),
      /temporarily unavailable/,
    );
  });
});

test('account verification surfaces the actual backend response instead of a false success', async () => {
  await withVite(async (vite) => {
    const { getApiErrorMessage } = await vite.ssrLoadModule('/src/api/apiClient.ts');
    assert.equal(
      getApiErrorMessage({
        isAxiosError: true,
        config: { url: '/api/v1/auth/email-verification/confirm' },
        response: {
          status: 503,
          data: { error: 'Email verification is temporarily unavailable.', code: 'SERVICE_UNAVAILABLE' },
        },
      }, 'Email verification could not be completed.'),
      'Email verification is temporarily unavailable.',
    );
    assert.equal(
      getApiErrorMessage({
        isAxiosError: true,
        config: { url: '/api/v1/auth/email-verification/confirm' },
        response: { status: 400, data: { error: 'The verification token is invalid or expired.' } },
      }, 'Email verification could not be completed.'),
      'The verification token is invalid or expired.',
    );
  });

  const [authProvider, verificationPage] = await Promise.all([
    readFile(new URL('../src/auth/AuthProvider.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/auth/EmailVerificationPage.tsx', import.meta.url), 'utf8'),
  ]);
  // A 401 means signed out; any other failure must remain an explicit
  // unavailable state rather than being treated as unverified or verified.
  assert.match(authProvider, /error\.response\?\.status === 401/);
  assert.match(authProvider, /status: 'unavailable'/);
  assert.match(verificationPage, /await authApi\.confirmEmailVerification\(token\)/);
  assert.match(verificationPage, /setMessage\('Email verified\.'\)/);
  assert.ok(
    verificationPage.indexOf('await authApi.confirmEmailVerification(token)')
      < verificationPage.indexOf("setMessage('Email verified.')"),
    'success must only be shown after the backend confirms verification',
  );
});
