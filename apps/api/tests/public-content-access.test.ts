import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  publicDiscoveryVideoWhere,
  publicRepliesWhere,
  publicShortDiscoveryVideoWhere,
  publicTopLevelCommentsWhere,
  publicVideoWhere,
} from '../src/security/publicContent';

const VIDEO_ID = '11111111-1111-4111-8111-111111111111';
const COMMENT_ID = '22222222-2222-4222-8222-222222222222';
const PUBLIC_VIDEO = {
  status: 'PUBLISHED',
  publishedAt: { not: null },
  visibility: { in: ['PUBLIC', 'UNLISTED'] },
  copyrightReviewStatus: { not: 'BLOCKED' },
  variants: { some: { playlistUrl: { startsWith: 'https://' } } },
  copyrightClaims: {
    none: { status: { in: ['OPEN', 'UNDER_REVIEW', 'APPROVED_TAKEDOWN', 'DISPUTED'] } },
  },
  channel: { user: { status: { notIn: ['RESTRICTED', 'SUSPENDED'] } } },
};

test('public video lookup excludes unpublished, unplayable, and actively claimed videos', () => {
  assert.deepEqual(publicVideoWhere(VIDEO_ID), {
    id: VIDEO_ID,
    ...PUBLIC_VIDEO,
  });
});

test('public top-level comments require a published, playable, public or unlisted video', () => {
  assert.deepEqual(publicTopLevelCommentsWhere(VIDEO_ID), {
    videoId: VIDEO_ID,
    parentId: null,
    video: { is: PUBLIC_VIDEO },
  });
});

test('public discovery accepts titles by eligibility rather than title text', () => {
  assert.deepEqual(publicDiscoveryVideoWhere, {
    ...PUBLIC_VIDEO,
    visibility: 'PUBLIC',
    isShort: false,
  });
  assert.equal('title' in publicDiscoveryVideoWhere, false);
});

test('public Shorts require playable published media and a valid duration', () => {
  assert.deepEqual(publicShortDiscoveryVideoWhere, {
    ...PUBLIC_VIDEO,
    visibility: 'PUBLIC',
    isShort: true,
    duration: { gt: 0, lte: 180 },
  });
});

test('public replies require both the reply and parent videos to be accessible', () => {
  assert.deepEqual(publicRepliesWhere(COMMENT_ID), {
    parentId: COMMENT_ID,
    video: { is: PUBLIC_VIDEO },
    parent: { is: { video: { is: PUBLIC_VIDEO } } },
  });
});
