import assert from 'node:assert/strict';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import express, { Request, RequestHandler } from 'express';
import { afterEach, beforeEach, test } from 'node:test';
import { createAiRouter } from '../src/routes/ai.route';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const MODERATOR_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const VIDEO_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_VIDEO_ID = '55555555-5555-4555-8555-555555555555';
const REPORT_ID = '66666666-6666-4666-8666-666666666666';
const INELIGIBLE_ID = '77777777-7777-4777-8777-777777777777';

let activeServers: Server[] = [];

beforeEach(() => {
  activeServers = [];
});

afterEach(async () => {
  await Promise.all(
    activeServers.map(
      (server) => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
    ),
  );
});

async function startHttpServer(app: express.Express): Promise<string> {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  activeServers.push(server);
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

const headerAuth: RequestHandler = (req, res, next) => {
  const userId = req.get('x-test-user');
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  (req as Request & { user?: { id: string; role: string } }).user = { id: userId, role: 'VIEWER' };
  next();
};

function textServiceReturning(text: string) {
  const calls: Array<{ task: string }> = [];
  return {
    calls,
    service: {
      async run(_context: unknown, request: { task: string }) {
        calls.push({ task: request.task });
        return {
          status: 'complete' as const,
          source: 'ai' as const,
          task: request.task as 'semantic-search',
          text,
          promptVersion: 'test/1',
        };
      },
    } as never,
  };
}

async function post(baseUrl: string, path: string, userId: string, body: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'x-test-user': userId, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('semantic-search ranks only eligible candidates and drops ineligible AI output', async () => {
  const { service } = textServiceReturning(JSON.stringify({ videoIds: [OTHER_VIDEO_ID, INELIGIBLE_ID, VIDEO_ID] }));
  const requestedIds: string[][] = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    authenticateMiddleware: headerAuth,
    textService: service,
    findSemanticCandidates: async () => [
      { id: VIDEO_ID, title: 'First', description: 'd1', channelName: 'Chan' },
      { id: OTHER_VIDEO_ID, title: 'Second', description: 'd2', channelName: 'Chan' },
    ],
    findPublicVideosByIds: async (ids) => {
      requestedIds.push([...ids]);
      return ids.map((id) => ({ id }));
    },
  }));
  const baseUrl = await startHttpServer(app);

  const response = await post(baseUrl, '/api/v1/ai/semantic-search', OWNER_ID, {
    query: 'first second',
    consentToExternalProcessing: true,
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.strategy, 'ai-ranked');
  assert.deepEqual(body.videos.map((video: { id: string }) => video.id), [OTHER_VIDEO_ID, VIDEO_ID]);
  assert.deepEqual(requestedIds, [[OTHER_VIDEO_ID, VIDEO_ID]]);

  const noConsent = await post(baseUrl, '/api/v1/ai/semantic-search', OWNER_ID, {
    query: 'first',
    consentToExternalProcessing: false,
  });
  assert.equal(noConsent.status, 400);
});

test('semantic-search returns empty results without calling the provider when nothing is eligible', async () => {
  const { service, calls } = textServiceReturning(JSON.stringify({ videoIds: [VIDEO_ID] }));
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    authenticateMiddleware: headerAuth,
    textService: service,
    findSemanticCandidates: async () => [],
    findPublicVideosByIds: async () => [{ id: VIDEO_ID }],
  }));
  const baseUrl = await startHttpServer(app);

  const response = await post(baseUrl, '/api/v1/ai/semantic-search', OWNER_ID, {
    query: 'nothing matches',
    consentToExternalProcessing: true,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    videos: [],
    strategy: 'ai-ranked',
    note: 'No eligible public videos matched this query.',
  });
  assert.equal(calls.length, 0);
});

test('content-understanding requires ownership and returns a reviewable analysis', async () => {
  const transcript = '0:00 Welcome back everyone, today we fix routing. 1:24 The fix is a redirect.';
  const { service } = textServiceReturning(JSON.stringify({
    summary: 'Routing fix walkthrough.',
    topics: ['routing'],
    chapters: [
      { timestamp: '0:00', title: 'Welcome' },
      { timestamp: '1:24', title: 'The fix' },
    ],
  }));
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    authenticateMiddleware: headerAuth,
    textService: service,
    findOwnedVideoTitle: async (videoId, userId) => (videoId === VIDEO_ID && userId === OWNER_ID ? 'My Video' : null),
  }));
  const baseUrl = await startHttpServer(app);

  const notOwned = await post(baseUrl, '/api/v1/ai/content-understanding', MODERATOR_ID, {
    videoId: VIDEO_ID,
    transcript,
    consentToExternalProcessing: true,
  });
  assert.equal(notOwned.status, 404);
  assert.deepEqual(await notOwned.json(), { error: 'Video not found.' });

  const owned = await post(baseUrl, '/api/v1/ai/content-understanding', OWNER_ID, {
    videoId: VIDEO_ID,
    transcript,
    consentToExternalProcessing: true,
  });
  assert.equal(owned.status, 200);
  const body = await owned.json();
  assert.equal(body.status, 'complete');
  assert.equal(body.basedOn, 'creator-supplied-transcript');
  assert.equal(body.requiresReview, true);
  assert.equal(body.chapters.length, 2);
});

test('content-understanding rejects chapters whose timestamps are not in the transcript', async () => {
  const { service } = textServiceReturning(JSON.stringify({
    summary: 'Hallucinated chapters.',
    topics: ['routing'],
    chapters: [{ timestamp: '9:99', title: 'Nope' }],
  }));
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    authenticateMiddleware: headerAuth,
    textService: service,
    findOwnedVideoTitle: async () => 'My Video',
  }));
  const baseUrl = await startHttpServer(app);

  const response = await post(baseUrl, '/api/v1/ai/content-understanding', OWNER_ID, {
    videoId: VIDEO_ID,
    transcript: '0:00 Welcome back everyone.',
    consentToExternalProcessing: true,
  });
  assert.equal(response.status, 503);
});

function moderationRouter(textService: ReturnType<typeof textServiceReturning>['service']) {
  const details = 'This comment repeats the same promotional link many times in every line of the thread.';
  const actors: Record<string, { role: string; status: string; profileStatus: string | null; permissions: string[] }> = {
    [MODERATOR_ID]: { role: 'MODERATOR', status: 'ACTIVE', profileStatus: 'ACTIVE', permissions: ['moderation.reports.view'] },
    [ADMIN_ID]: { role: 'ADMIN', status: 'ACTIVE', profileStatus: null, permissions: [] },
    [OWNER_ID]: { role: 'VIEWER', status: 'ACTIVE', profileStatus: null, permissions: [] },
  };
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    authenticateMiddleware: headerAuth,
    textService,
    findReportForAssistance: async (subjectId) => (subjectId === REPORT_ID
      ? { reason: 'spam', targetType: 'VIDEO', details, assignedModeratorId: MODERATOR_ID }
      : null),
    findModerationActor: async (userId) => actors[userId] ?? null,
  }));
  return app;
}

test('moderation-assistance is restricted to assigned moderators and staff oversight', async () => {
  const { service } = textServiceReturning('not json');
  const baseUrl = await startHttpServer(moderationRouter(service));

  const viewer = await post(baseUrl, '/api/v1/ai/moderation-assistance', OWNER_ID, {
    subjectId: REPORT_ID,
    consentToExternalProcessing: false,
  });
  assert.equal(viewer.status, 403);

  const missing = await post(baseUrl, '/api/v1/ai/moderation-assistance', ADMIN_ID, {
    subjectId: VIDEO_ID,
    consentToExternalProcessing: false,
  });
  assert.equal(missing.status, 404);
});

test('moderation-assistance falls back to local rules without consent or on invalid AI output', async () => {
  const { service } = textServiceReturning('not json');
  const baseUrl = await startHttpServer(moderationRouter(service));

  const localOnly = await post(baseUrl, '/api/v1/ai/moderation-assistance', MODERATOR_ID, {
    subjectId: REPORT_ID,
    consentToExternalProcessing: false,
  });
  assert.equal(localOnly.status, 200);
  const localBody = await localOnly.json();
  assert.equal(localBody.source, 'local-rules');
  assert.equal(localBody.subjectId, REPORT_ID);
  assert.equal(localBody.requiresHumanReview, true);
  assert.equal(localBody.enforcement, 'none');

  const withConsent = await post(baseUrl, '/api/v1/ai/moderation-assistance', ADMIN_ID, {
    subjectId: REPORT_ID,
    consentToExternalProcessing: true,
  });
  assert.equal(withConsent.status, 200);
  assert.equal((await withConsent.json()).source, 'local-rules');
});
