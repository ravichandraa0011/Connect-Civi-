import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAR_RATING_LABELS,
  computeRatingSummary,
  getMinimumFeedbackLength,
  validateReviewDraft,
} from './reviews.ts';

test('computeRatingSummary handles empty and populated review arrays accurately', () => {
  const empty = computeRatingSummary([]);
  assert.equal(empty.averageRating, null);
  assert.equal(empty.totalCount, 0);
  assert.equal(empty.distribution.length, 5);
  assert.equal(empty.distribution[0].pct, 0);

  const summary = computeRatingSummary([
    { rating: 5 },
    { rating: 5 },
    { rating: 4 },
    { rating: 3 },
  ]);
  assert.equal(summary.totalCount, 4);
  assert.equal(summary.averageRating, 4.3);
  assert.deepEqual(summary.distribution, [
    { star: 5, count: 2, pct: 50 },
    { star: 4, count: 1, pct: 25 },
    { star: 3, count: 1, pct: 25 },
    { star: 2, count: 0, pct: 0 },
    { star: 1, count: 0, pct: 0 },
  ]);
});

test('validateReviewDraft enforces project selection, star range, and feedback length', () => {
  assert.equal(
    validateReviewDraft({ requestId: '', rating: 5, text: 'Great structural engineering.' }),
    'Select a completed project to review.'
  );

  assert.equal(
    validateReviewDraft({ requestId: 'req-1', rating: 0, text: 'Great structural engineering.' }),
    'Choose a star rating from 1 to 5.'
  );

  assert.equal(
    validateReviewDraft({ requestId: 'req-1', rating: 5, text: 'Too short' }),
    'Written feedback must be at least 10 characters.'
  );

  assert.equal(
    validateReviewDraft({ requestId: 'req-1', rating: 2, text: 'Needs clearer schedule.' }),
    'Reviews with 1 or 2 stars require at least 30 characters of feedback.'
  );

  assert.equal(
    validateReviewDraft({
      requestId: 'req-1',
      rating: 5,
      text: 'Thorough foundation calculations and responsive permitting support.',
    }),
    null
  );

  // Direct review on profile without prior requestId
  assert.equal(
    validateReviewDraft({
      rating: 5,
      text: 'Exceptional structural analysis and responsive on-site coordination.',
    }),
    null
  );

  assert.equal(getMinimumFeedbackLength(5), 10);
  assert.equal(getMinimumFeedbackLength(2), 30);
  assert.equal(STAR_RATING_LABELS[5], 'Excellent');
});
