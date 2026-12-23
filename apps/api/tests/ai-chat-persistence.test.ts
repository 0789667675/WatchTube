import assert from 'node:assert/strict';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import express, { Request, RequestHandler } from 'express';
import { afterEach, beforeEach, test } from 'node:test';
import { createAiRouter, AiChatRepository } from '../src/routes/ai.route';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const CONVERSATION_ID = '33333333-3333-4333-8333-333333333333';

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
  (req as Request & { user?: { id: string; role: string } }).user = {
    id: userId,
    role: req.get('x-test-role') ?? 'VIEWER',
  };
  next();
};

function fakeRepository() {
  const exchanges: Array<{ userId: string; conversationId?: string | null; userContent: string; assistantContent: string }> = [];
  let deletedFor: string[] = [];
  const repository: AiChatRepository = {
    async appendExchange(input) {
      exchanges.push(input);
      return {
        conversationId: input.conversationId ?? CONVERSATION_ID,
        userMessageId: 'user-msg-1',
        assistantMessageId: 'assistant-msg-1',
      };
    },
    async listForUser(userId) {
      if (userId === OTHER_USER_ID) return [];
      return [{
        id: CONVERSATION_ID,
        createdAt: new Date('2026-12-12T00:00:00.000Z'),
        updatedAt: new Date('2026-12-12T00:01:00.000Z'),
        messages: [
          { id: 'user-msg-1', role: 'USER', content: 'How do uploads work?', createdAt: new Date('2026-12-12T00:00:00.000Z') },
          { id: 'assistant-msg-1', role: 'ASSISTANT', content: 'Use Studio > Upload.', createdAt: new Date('2026-12-12T00:01:00.000Z') },
        ],
      }];
    },
    async deleteForUser(userId) {
      deletedFor.push(userId);
      return 1;
    },
  };
  return { repository, exchanges, getDeletedFor: () => deletedFor };
}

const completeTextService = {
  async run() {
    return {
      status: 'complete' as const,
      source: 'ai' as const,
      task: 'chat-assistant' as const,
      text: 'Use Studio > Upload.',
      promptVersion: 'chat/1',
    };
  },
};

test('AI chat persists exchanges, returns conversation identifiers, and scopes history to the owner', async () => {
  const { repository, exchanges, getDeletedFor } = fakeRepository();
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    repository,
    authenticateMiddleware: headerAuth,
    hasCreatorChannel: async (userId) => userId === USER_ID,
    textService: completeTextService as never,
  }));
  const baseUrl = await startHttpServer(app);

  const chat = await fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: { 'x-test-user': USER_ID, 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'How do uploads work?' }],
      consentToExternalProcessing: true,
    }),
  });
  assert.equal(chat.status, 200);
  const chatBody = await chat.json();
  assert.equal(chatBody.text, 'Use Studio > Upload.');
  assert.equal(chatBody.conversationId, CONVERSATION_ID);
  assert.equal(chatBody.userMessageId, 'user-msg-1');
  assert.equal(exchanges.length, 1);
  assert.equal(exchanges[0].userId, USER_ID);
  assert.equal(exchanges[0].userContent, 'How do uploads work?');
  assert.equal(exchanges[0].assistantContent, 'Use Studio > Upload.');

  const history = await fetch(`${baseUrl}/api/v1/ai/chat/history`, {
    headers: { 'x-test-user': USER_ID },
  });
  assert.equal(history.status, 200);
  const historyBody = await history.json();
  assert.equal(historyBody.conversations.length, 1);
  assert.equal(historyBody.conversations[0].messages.length, 2);
  assert.equal(historyBody.conversations[0].messages[0].content, 'How do uploads work?');

  const cleared = await fetch(`${baseUrl}/api/v1/ai/chat/history`, {
    method: 'DELETE',
    headers: { 'x-test-user': USER_ID },
  });
  assert.equal(cleared.status, 200);
  assert.deepEqual(await cleared.json(), { success: true, deletedConversations: 1 });
  assert.deepEqual(getDeletedFor(), [USER_ID]);

  const unauthenticated = await fetch(`${baseUrl}/api/v1/ai/chat/history`);
  assert.equal(unauthenticated.status, 401);
});

test('AI chat does not persist or claim success when the provider is unavailable', async () => {
  const { repository, exchanges } = fakeRepository();
  const unavailableTextService = {
    async run() {
      return { status: 'unavailable' as const, source: 'none' as const, reason: 'no_provider' as const };
    },
  };
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    repository,
    authenticateMiddleware: headerAuth,
    hasCreatorChannel: async (userId) => userId === USER_ID,
    textService: unavailableTextService as never,
  }));
  const baseUrl = await startHttpServer(app);

  const response = await fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: { 'x-test-user': USER_ID, 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Hello?' }],
      consentToExternalProcessing: true,
    }),
  });
  assert.equal(response.status, 503);
  assert.equal(exchanges.length, 0);
});

test('AI chat rejects more than eight history messages and missing consent', async () => {
  const { repository, exchanges } = fakeRepository();
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    repository,
    authenticateMiddleware: headerAuth,
    hasCreatorChannel: async (userId) => userId === USER_ID,
    textService: completeTextService as never,
  }));
  const baseUrl = await startHttpServer(app);

  const tooMany = await fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: { 'x-test-user': USER_ID, 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: Array.from({ length: 9 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: `message ${index}` })),
      consentToExternalProcessing: true,
    }),
  });
  assert.equal(tooMany.status, 400);

  const noConsent = await fetch(`${baseUrl}/api/v1/ai/chat`, {
    method: 'POST',
    headers: { 'x-test-user': USER_ID, 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Hello?' }],
      consentToExternalProcessing: false,
    }),
  });
  assert.equal(noConsent.status, 400);
  assert.equal(exchanges.length, 0);
});

test('AI chat and creator assistance require channel ownership, including for staff roles', async () => {
  const { repository, exchanges, getDeletedFor } = fakeRepository();
  const app = express();
  app.use(express.json());
  app.use('/api/v1/ai', createAiRouter({
    repository,
    authenticateMiddleware: headerAuth,
    hasCreatorChannel: async () => false,
    textService: completeTextService as never,
  }));
  const baseUrl = await startHttpServer(app);

  for (const role of ['VIEWER', 'SUPER_ADMIN']) {
    const headers = { 'x-test-user': OTHER_USER_ID, 'x-test-role': role, 'content-type': 'application/json' };
    const chat = await fetch(`${baseUrl}/api/v1/ai/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Hello?' }],
        consentToExternalProcessing: true,
      }),
    });
    assert.equal(chat.status, 403);

    const history = await fetch(`${baseUrl}/api/v1/ai/chat/history`, {
      headers: { 'x-test-user': OTHER_USER_ID, 'x-test-role': role },
    });
    assert.equal(history.status, 403);

    const assistance = await fetch(`${baseUrl}/api/v1/ai/creator-assistant`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    assert.equal(assistance.status, 403);
  }

  assert.equal(exchanges.length, 0);
  assert.deepEqual(getDeletedFor(), []);
});
