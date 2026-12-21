import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OPEN_SUPPORT_CASE_STATUSES, unassignOpenSupportCases } from '../src/services/adminManagement.service';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const FOUNDER_ID = '22222222-2222-4222-8222-222222222222';

function fakeTransaction(rows: Array<{ id: string; status: string }>) {
  const calls = {
    findMany: [] as unknown[],
    updateMany: [] as unknown[],
    createMany: [] as unknown[],
  };
  const tx = {
    supportCase: {
      async findMany(args: unknown) {
        calls.findMany.push(args);
        return rows;
      },
      async updateMany(args: unknown) {
        calls.updateMany.push(args);
        return { count: rows.length };
      },
    },
    supportCaseActivity: {
      async createMany(args: unknown) {
        calls.createMany.push(args);
        return { count: rows.length };
      },
    },
  };
  return { tx: tx as never, calls };
}

test('open support statuses exclude resolved, closed, escalated, and already-open cases', () => {
  assert.deepEqual([...OPEN_SUPPORT_CASE_STATUSES], ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_USER']);
});

test('unassignOpenSupportCases returns open cases to the queue with UNASSIGNED activity', async () => {
  const rows = [
    { id: 'case-1', status: 'ASSIGNED' },
    { id: 'case-2', status: 'IN_PROGRESS' },
    { id: 'case-3', status: 'WAITING_FOR_USER' },
  ];
  const { tx, calls } = fakeTransaction(rows);

  const count = await unassignOpenSupportCases(tx, {
    adminUserId: ADMIN_ID,
    actorId: FOUNDER_ID,
    details: 'Admin position revoked; case returned to the available queue.',
  });

  assert.equal(count, 3);
  assert.deepEqual(calls.findMany, [{
    where: {
      assignedAdminId: ADMIN_ID,
      status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_USER'] },
    },
    select: { id: true, status: true },
  }]);
  assert.deepEqual(calls.updateMany, [{
    where: { id: { in: ['case-1', 'case-2', 'case-3'] } },
    data: { assignedAdminId: null, assignedPositionNumber: null, status: 'OPEN' },
  }]);
  const activity = calls.createMany[0] as { data: Array<Record<string, string>> };
  assert.equal(activity.data.length, 3);
  assert.deepEqual(activity.data[1], {
    caseId: 'case-2',
    actorId: FOUNDER_ID,
    action: 'UNASSIGNED',
    details: 'Admin position revoked; case returned to the available queue.',
    previousValue: 'IN_PROGRESS',
    newValue: 'OPEN',
  });
});

test('unassignOpenSupportCases is a no-op when the admin has no open cases', async () => {
  const { tx, calls } = fakeTransaction([]);

  const count = await unassignOpenSupportCases(tx, {
    adminUserId: ADMIN_ID,
    actorId: FOUNDER_ID,
    details: 'Admin suspended.',
  });

  assert.equal(count, 0);
  assert.equal(calls.updateMany.length, 0);
  assert.equal(calls.createMany.length, 0);
});
