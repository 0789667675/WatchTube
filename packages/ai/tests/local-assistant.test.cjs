const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  draftLocalCreatorSuggestions,
  creatorAssistantResultSchema,
  assessModerationReport,
  moderationSuggestionSchema,
} = require('../dist');

// Synthetic fixtures only. These functions are pure and never call a network.
const request = {
  title: 'Paper folding for beginners',
  description: 'A step-by-step paper folding demonstration. You need one sheet of paper.',
  tags: ['paper', 'craft'],
  consentToExternalProcessing: false,
};

test('local creator drafts are deterministic, editable and schema-valid', () => {
  const first = draftLocalCreatorSuggestions(request);
  const second = draftLocalCreatorSuggestions(request);
  assert.deepEqual(first, second);
  assert.equal(creatorAssistantResultSchema.safeParse(first).success, true);
  assert.equal(first.status, 'suggestions');
  assert.equal(first.source, 'local');
  assert.equal(first.requiresReview, true);
  assert.equal(first.cached, false);
  assert.ok(first.suggestions.titles.length >= 1 && first.suggestions.titles.length <= 5);
  assert.ok(first.suggestions.tags.includes('paper'));
  assert.ok(first.suggestions.description.includes('Paper folding for beginners'));
  assert.ok(first.suggestions.accessibilityNotes.length > 0);
  assert.doesNotMatch(JSON.stringify(first.suggestions), /<\/?[a-z][^>]*>/iu);
});

test('local creator drafts work without external-processing consent and reject invalid input', () => {
  assert.equal(draftLocalCreatorSuggestions(request).status, 'suggestions');
  assert.equal(draftLocalCreatorSuggestions({ title: '' }).reason, 'invalid_request');
  assert.equal(draftLocalCreatorSuggestions({ ...request, forged: true }).reason, 'invalid_request');
});

test('local creator drafts never invent analytics, transcripts or guarantees', () => {
  const result = draftLocalCreatorSuggestions(request);
  const text = JSON.stringify(result.suggestions);
  assert.doesNotMatch(text, /guaranteed? (?:views|subscribers|earnings|income)/iu);
  assert.doesNotMatch(text, /transcript(?:ion)? (?:of|from) the (?:video|audio)/iu);
  assert.doesNotMatch(text, /we (?:watched|analysed|analyzed)/iu);
});

test('moderation assistance stays advisory and schema-valid', () => {
  const suggestion = assessModerationReport({
    subjectId: 'synthetic-report-1',
    targetType: 'COMMENT',
    reason: 'SPAM',
    details: 'CLICK HERE https://example.invalid and send money to claim your prize!!!',
  });
  assert.equal(moderationSuggestionSchema.safeParse(suggestion).success, true);
  assert.equal(suggestion.requiresHumanReview, true);
  assert.equal(suggestion.enforcement, 'none');
  assert.equal(suggestion.reviewStatus, 'pending');
  assert.equal(suggestion.reason, 'possible-spam');
  assert.ok(suggestion.confidence !== null && suggestion.confidence > 0 && suggestion.confidence <= 0.75);
  assert.ok(suggestion.evidence.length >= 1);
  assert.match(suggestion.uncertainty, /inspect/i);
});

test('moderation assistance is honest when no details were supplied', () => {
  const suggestion = assessModerationReport({
    subjectId: 'synthetic-report-2',
    targetType: 'VIDEO',
    reason: 'OTHER',
    details: null,
  });
  assert.equal(suggestion.confidence, null);
  assert.equal(suggestion.reason, 'uncertain');
  assert.equal(suggestion.evidence.length, 1);
  assert.equal(suggestion.enforcement, 'none');
  assert.match(suggestion.uncertainty, /no report details/i);
});
