import assert from 'node:assert/strict';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import express, { Request, RequestHandler } from 'express';
import { afterEach, beforeEach, test } from 'node:test';
import { createModeratorModerationRouter, ModeratorModerationService } from '../src/routes/moderator-moderation.route';

const MODERATOR_ID = '11111111-1111-4111-8111-111111111111';
const REPORT_ID = '22222222-2222-4222-8222-222222222222';
const APPROVAL_ID = '33333333-3333-4333-8333-333333333333';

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

// SUPER_ADMIN takes the RBAC fast-path, so these tests exercise route
// validation and service delegation without a database.
const headerAuth: RequestHandler = (req, res, next) => {
  const role = req.get('x-test-role');
  if (!role) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  (req as Request & { user?: { id: string; role: string } }).user = { id: MODERATOR_ID, role };
  next();
};

function fakeService(overrides: Partial<ModeratorModerationService> = {}) {
  const calls: { escalate?: Array<{ userId: string; reportId: string; note: string; actorRole: string }> } = {};
  const service: ModeratorModerationService = {
    async listAssignedModeratorReports() { return []; },
    async resolveAssignedModeratorReport() { return {}; },
    async escalateAssignedModeratorReport(input) {
      (calls.escalate ??= []).push(input);
      return { approvalRequestId: APPROVAL_ID, reportId: input.reportId };
    },
    async listModeratorReportHistory() {
      return [{
        id: REPORT_ID,
        targetType: 'VIDEO',
        targetId: 'video-1',
        reason: 'spam',
        status: 'ACTION_TAKEN',
        resolvedAt: new Date('2026-12-12T00:00:00.000Z'),
        createdAt: new Date('2026-12-11T00:00:00.000Z'),
      }];
    },
    async listModeratorAuditHistory() {
      return [{
        id: 'audit-1',
        action: 'MODERATOR_REPORT_ESCALATED',
        targetResource: 'REPORT',
        targetId: REPORT_ID,
        metadata: { approvalRequestId: APPROVAL_ID },
        createdAt: new Date('2026-12-12T00:00:00.000Z'),
      }];
    },
    ...overrides,
  };
  return { service, calls };
}

async function startRouter(service: ModeratorModerationService): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(headerAuth);
  app.use('/api/v1/admin/moderation', createModeratorModerationRouter(service));
  return startHttpServer(app);
}

test('moderator escalation creates a Founder approval request with a trimmed note', async () => {
  const { service, calls } = fakeService();
  const baseUrl = await startRouter(service);

  const response = await fetch(`${baseUrl}/api/v1/admin/moderation/reports/${REPORT_ID}/escalate`, {
    method: 'POST',
    headers: { 'x-test-role': 'SUPER_ADMIN', 'content-type': 'application/json' },
    body: JSON.stringify({ note: '  This needs Founder review because it targets a minor.  ' }),
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { approvalRequestId: APPROVAL_ID, reportId: REPORT_ID });
  assert.deepEqual(calls.escalate, [{
    userId: MODERATOR_ID,
    reportId: REPORT_ID,
    note: 'This needs Founder review because it targets a minor.',
    actorRole: 'SUPER_ADMIN',
  }]);
});

test('moderator escalation rejects short notes and invalid report ids before calling the service', async () => {
  const { service, calls } = fakeService();
  const baseUrl = await startRouter(service);

  const short = await fetch(`${baseUrl}/api/v1/admin/moderation/reports/${REPORT_ID}/escalate`, {
    method: 'POST',
    headers: { 'x-test-role': 'SUPER_ADMIN', 'content-type': 'application/json' },
    body: JSON.stringify({ note: 'help' }),
  });
  assert.equal(short.status, 400);

  const badId = await fetch(`${baseUrl}/api/v1/admin/moderation/reports/not-a-uuid/escalate`, {
    method: 'POST',
    headers: { 'x-test-role': 'SUPER_ADMIN', 'content-type': 'application/json' },
    body: JSON.stringify({ note: 'This clearly needs Founder review now.' }),
  });
  assert.equal(badId.status, 400);
  assert.equal(calls.escalate, undefined);
});

test('moderator escalation maps unassigned reports to 403 and hides history from viewers', async () => {
  const { service } = fakeService({
    async escalateAssignedModeratorReport() {
      throw new Error('Moderator access is inactive or this report is not assigned to you.');
    },
  });
  const baseUrl = await startRouter(service);

  const forbidden = await fetch(`${baseUrl}/api/v1/admin/moderation/reports/${REPORT_ID}/escalate`, {
    method: 'POST',
    headers: { 'x-test-role': 'SUPER_ADMIN', 'content-type': 'application/json' },
    body: JSON.stringify({ note: 'This clearly needs Founder review now.' }),
  });
  assert.equal(forbidden.status, 403);

  const viewerHistory = await fetch(`${baseUrl}/api/v1/admin/moderation/history`, {
    headers: { 'x-test-role': 'VIEWER' },
  });
  assert.equal(viewerHistory.status, 403);
});

test('moderator history returns resolved reports and audit entries for the actor', async () => {
  const { service } = fakeService();
  const baseUrl = await startRouter(service);

  const response = await fetch(`${baseUrl}/api/v1/admin/moderation/history`, {
    headers: { 'x-test-role': 'SUPER_ADMIN' },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.reports.length, 1);
  assert.equal(body.reports[0].status, 'ACTION_TAKEN');
  assert.equal(body.audit.length, 1);
  assert.equal(body.audit[0].action, 'MODERATOR_REPORT_ESCALATED');
});
