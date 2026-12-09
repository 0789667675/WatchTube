const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rankDiscoveryCandidates, searchCandidates, moderationSuggestionSchema, analysisJobSchema, canTransitionAnalysis } = require('../dist');
const now = Date.parse('2026-12-08T00:00:00Z');
function candidate(id, extra = {}) {
  return { id, creatorId: `fixture-creator-${id}`, title: 'Test fixture paper folding', tags: ['paper'], publishedAt: now,
    authorized: true, safe: true, ageEligible: true, ...extra };
}
global.fetch = async () => { throw new Error('Network disabled in AI unit tests'); };

test('recommendations never bypass eligibility and explicit negative feedback', () => {
  const candidates = [candidate('allowed'), candidate('private', { authorized: false }), candidate('unsafe', { safe: false }),
    candidate('age', { ageEligible: false }), candidate('blocked-video'), candidate('blocked-creator'), candidate('nan', { spamRisk: NaN })];
  assert.deepEqual(rankDiscoveryCandidates(candidates, { excludedVideoIds: ['blocked-video'], excludedCreatorIds: ['fixture-creator-blocked-creator'] }, { now }).map((item) => item.id), ['allowed']);
});

test('declared interests are opt-in, ties deterministic, duplicate IDs removed, creators diverse', () => {
  const candidates = [candidate('b'), candidate('a'), candidate('a'), candidate('music', { title: 'Test fixture music', tags: ['music'] })];
  assert.equal(rankDiscoveryCandidates(candidates, { declaredInterests: ['music'] }, { now })[0].id, 'a');
  assert.equal(rankDiscoveryCandidates(candidates, { personalizationEnabled: true, declaredInterests: ['music'] }, { now })[0].id, 'music');
  assert.equal(rankDiscoveryCandidates(candidates, {}, { now }).length, 3);
  const many = [candidate('a', { creatorId: 'same' }), candidate('b', { creatorId: 'same' }), candidate('c', { creatorId: 'same' }), candidate('d')];
  assert.deepEqual(rankDiscoveryCandidates(many, {}, { now }).map((item) => item.id), ['a', 'b', 'd']);
});

test('keyword fallback survives no adapter, errors, hanging adapters and invalid semantic scores', async () => {
  const candidates = [candidate('paper'), candidate('music', { title: 'Music', tags: ['song'] })];
  const adapters = [undefined,
    { external: false, score: async () => { throw new Error('fixture outage'); } },
    { external: false, score: async () => new Promise(() => {}) },
    { external: false, score: async () => [{ id: 'music', score: NaN }] },
  ];
  for (const semantic of adapters) {
    const result = await searchCandidates({ query: 'paper', candidates, semanticEnabled: true, semantic, timeoutMs: 10, now });
    assert.equal(result.strategy, 'keyword');
    assert.deepEqual(result.items.map((item) => item.id), ['paper']);
  }
});

test('semantic results are restricted to authorized candidates and cannot mutate source candidates', async () => {
  const candidates = [candidate('paper'), candidate('music', { title: 'Music', tags: ['song'] }), candidate('private', { authorized: false })];
  let sent;
  const semantic = { external: false, score: async (input) => {
    sent = input.candidates.map((item) => item.id);
    input.candidates[0].authorized = false;
    return [{ id: 'music', score: 1 }, { id: 'private', score: 1 }, { id: 'unknown', score: 1 }];
  } };
  const result = await searchCandidates({ query: 'paper', candidates, semanticEnabled: true, semantic, now });
  assert.equal(result.strategy, 'hybrid');
  assert.deepEqual(sent, ['paper', 'music']);
  assert.deepEqual(result.items.map((item) => item.id), ['paper', 'music']);
  assert.equal(candidates[0].authorized, true);
});

test('external semantic adapters and invalid queries cannot dispatch', async () => {
  let calls = 0;
  const semantic = { external: true, score: async () => { calls += 1; return []; } };
  assert.equal((await searchCandidates({ query: 'paper', candidates: [candidate('a')], semanticEnabled: true, semantic })).strategy, 'keyword');
  assert.deepEqual((await searchCandidates({ query: 'x\u0000', candidates: [], semanticEnabled: true, semantic })).items, []);
  assert.equal(calls, 0);
});

test('moderation requires evidence, uncertainty, human review and no enforcement', () => {
  const suggestion = { version: 1, subjectId: 'fixture-video', reason: 'possible-spam', confidence: null,
    evidence: [{ reference: 'fixture-evidence' }], uncertainty: 'Synthetic test classification is uncertain.',
    requiresHumanReview: true, enforcement: 'none', reviewStatus: 'pending', promptVersion: 'fixture/1' };
  assert.equal(moderationSuggestionSchema.safeParse(suggestion).success, true);
  for (const patch of [{ enforcement: 'permanent-ban' }, { requiresHumanReview: false }, { evidence: [] },
    { inferredReligion: 'fixture' }, { confidence: 2 }, { evidence: [{ reference: 'fixture', startSeconds: 5, endSeconds: 1 }] }]) {
    assert.equal(moderationSuggestionSchema.safeParse({ ...suggestion, ...patch }).success, false);
  }
});

test('analysis contract uses opaque authorized references and explicit terminal states', () => {
  const job = { version: 1, id: 'fixture-job', videoId: 'fixture-video', requestedBy: 'fixture-user', task: 'transcription',
    state: 'queued', attempt: 0, consentReference: 'fixture-consent', mediaReference: 'fixture-media', promptVersion: 'fixture/1' };
  assert.equal(analysisJobSchema.safeParse(job).success, true);
  assert.equal(analysisJobSchema.safeParse({ ...job, mediaReference: 'https://raw.example.test/private?token=fixture' }).success, false);
  assert.equal(analysisJobSchema.safeParse({ ...job, consentReference: '' }).success, false);
  assert.equal(canTransitionAnalysis('queued', 'processing'), true);
  assert.equal(canTransitionAnalysis('processing', 'completed'), true);
  assert.equal(canTransitionAnalysis('completed', 'queued'), false);
  assert.equal(canTransitionAnalysis('queued', 'completed'), false);
});
