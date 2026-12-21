const test = require('node:test');
const assert = require('node:assert/strict');
const { rankEligibleVideosByAiOrder } = require('../dist/recommendation-ranking.js');

test('AI recommendation ordering only returns supplied candidates and keeps omitted candidates', () => {
  const candidates = [{ id: 'one' }, { id: 'two' }, { id: 'three' }];

  assert.deepEqual(
    rankEligibleVideosByAiOrder(candidates, { videoIds: ['three', 'unknown', 'three', 'one'] }),
    [{ id: 'three' }, { id: 'one' }, { id: 'two' }],
  );
});

test('AI recommendation ordering rejects malformed or wholly fabricated output', () => {
  const candidates = [{ id: 'one' }];

  assert.equal(rankEligibleVideosByAiOrder(candidates, { videoIds: ['unknown'] }), undefined);
  assert.equal(rankEligibleVideosByAiOrder(candidates, { videoIds: [] }), undefined);
  assert.equal(rankEligibleVideosByAiOrder(candidates, ['one']), undefined);
});
