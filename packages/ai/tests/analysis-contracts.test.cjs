const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseCreatorTranscriptAnalysis,
  parseModerationSuggestion,
} = require('../dist/analysis-contracts.js');

test('creator transcript analysis accepts only timestamps present in the supplied transcript', () => {
  const transcript = '00:00 Intro. 01:24 Main topic.';
  const valid = parseCreatorTranscriptAnalysis({
    summary: 'A transcript-based summary.',
    topics: ['main topic'],
    chapters: [{ timestamp: '01:24', title: 'Main topic' }],
  }, transcript);

  assert.equal(valid.success, true);
  if (valid.success) assert.equal(valid.data.chapters[0].timestamp, '01:24');

  assert.deepEqual(parseCreatorTranscriptAnalysis({
    summary: 'A transcript-based summary.',
    topics: [],
    chapters: [{ timestamp: '02:30', title: 'Unsupported chapter' }],
  }, transcript), { success: false });
  assert.deepEqual(parseCreatorTranscriptAnalysis({
    summary: 'A transcript-based summary.',
    topics: [],
    chapters: [{ timestamp: '1:24', title: 'Partial timestamp' }],
  }, '11:24'), { success: false });
});

test('creator transcript analysis rejects malformed model output', () => {
  assert.deepEqual(parseCreatorTranscriptAnalysis({
    summary: 'Summary',
    topics: ['topic'],
    chapters: [{ timestamp: 'not-a-time', title: 'Chapter' }],
  }, '00:01 Transcript'), { success: false });
});

  test('moderation model output must reference real source text and the requested report', () => {
    const suggestion = {
      version: 1,
      subjectId: 'report-1',
      reason: 'possible-spam',
      confidence: 0.6,
      evidence: [{ reference: 'report.details#0-4' }],
      uncertainty: 'The signal may be quoted or misleading.',
      requiresHumanReview: true,
      enforcement: 'none',
      reviewStatus: 'pending',
      promptVersion: 'moderation-assistance/2',
    };

    assert.equal(parseModerationSuggestion(suggestion, 'report-1', 'spam link').success, true);
    assert.deepEqual(
      parseModerationSuggestion(suggestion, 'other-report', 'spam link'),
      { success: false },
    );
    assert.deepEqual(
      parseModerationSuggestion({ ...suggestion, evidence: [{ reference: 'report.details#0-40' }] }, 'report-1', 'spam link'),
      { success: false },
    );
    assert.deepEqual(
      parseModerationSuggestion({ ...suggestion, evidence: [{ reference: 'report.details#4-0' }] }, 'report-1', 'spam link'),
      { success: false },
    );
  });
