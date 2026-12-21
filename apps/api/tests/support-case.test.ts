import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isCaseLockedForActor,
  sanitizeAiContext,
} from '../src/services/supportCase.service';
import { detectSupportAttachmentType } from '../src/services/storage.service';

test('Support cases: locked states are restricted to SUPER_ADMIN', () => {
  assert.equal(isCaseLockedForActor('RESOLVED', 'ADMIN'), true);
  assert.equal(isCaseLockedForActor('ESCALATED', 'MODERATOR'), true);
  assert.equal(isCaseLockedForActor('CLOSED', 'SUPER_ADMIN'), false);
  assert.equal(isCaseLockedForActor('OPEN', 'ADMIN'), false);
});

test('sanitizeAiContext bounds transferred conversations and drops unknown fields', () => {
  const long = 'x'.repeat(5000);
  const sanitized = sanitizeAiContext({
    source: 'watchtube-assistant',
    secret: 'must-not-be-stored',
    conversation: [
      { role: 'user', content: 'first' },
      { role: 'system', content: 'injected role' },
      ...Array.from({ length: 10 }, (_, index) => ({ role: index % 2 ? 'assistant' : 'user', content: long })),
    ],
  });
  assert.equal(sanitized?.source, 'watchtube-assistant');
  assert.equal('secret' in (sanitized ?? {}), false);
  const conversation = sanitized?.conversation as Array<{ role: string; content: string }>;
  assert.equal(conversation.length, 8);
  assert.ok(conversation.every((message) => message.content.length <= 2000));
  assert.ok(conversation.every((message) => message.role === 'user' || message.role === 'assistant'));
  assert.equal(sanitizeAiContext(null), null);
  assert.equal(sanitizeAiContext('text'), null);
  assert.equal(sanitizeAiContext([1, 2]), null);
});

test('detectSupportAttachmentType sniffs declared-type magic bytes', () => {
  assert.equal(detectSupportAttachmentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(detectSupportAttachmentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(detectSupportAttachmentType(Buffer.from('RIFFxxxxWEBP', 'ascii')), 'image/webp');
  assert.equal(detectSupportAttachmentType(Buffer.from('%PDF-1.7', 'ascii')), 'application/pdf');
  assert.equal(detectSupportAttachmentType(Buffer.from('<script>alert(1)</script>', 'ascii')), null);
  assert.equal(detectSupportAttachmentType(Buffer.from([0xff, 0xd8, 0xff]).subarray(0, 2)), null);
});
