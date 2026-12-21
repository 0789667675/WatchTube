import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeRouteParams } from '../lib/navigation';

test('dynamic route params are percent-decoded once like React Router', () => {
  assert.deepEqual(
    decodeRouteParams({ handle: '%40wt-upload-test-20261218-1924' }),
    { handle: '@wt-upload-test-20261218-1924' },
  );
  assert.deepEqual(
    decodeRouteParams({ handle: '%2540already-encoded' }),
    { handle: '%40already-encoded' },
  );
  assert.deepEqual(
    decodeRouteParams({ handle: '@plain', tags: ['a%20b', 'c'] }),
    { handle: '@plain', tags: ['a b', 'c'] },
  );
  assert.deepEqual(
    decodeRouteParams({ handle: '%E0%A4%A' }),
    { handle: '%E0%A4%A' },
  );
});
