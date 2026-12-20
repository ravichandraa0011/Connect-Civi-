import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEngineerScore,
  canLeaveReview,
  canTransitionHireRequest,
  canViewContactDetails,
  computeIsPublished,
  computeRankings,
  hammingDistanceHex,
  isDuplicatePhotoHash,
  normalizeGeocodeQuery,
  validatePasswordForEmail,
} from './domain.ts';
import { computeExplodedOffset, computeStructuralMetrics } from './studio3d.ts';
import { extractGroundingSources, formatGeminiError } from './ai-helpers.ts';

test('publishing gate requires VERIFIED, not suspended, and >=1 built OR >=5 sample plans', () => {
  assert.equal(
    computeIsPublished({
      verificationStatus: 'VERIFIED',
      userSuspended: false,
      approvedBuiltCount: 1,
      approvedSamplePlanCount: 0,
    }),
    true
  );

  assert.equal(
    computeIsPublished({
      verificationStatus: 'VERIFIED',
      userSuspended: false,
      approvedBuiltCount: 0,
      approvedSamplePlanCount: 5,
    }),
    true
  );

  assert.equal(
    computeIsPublished({
      verificationStatus: 'VERIFIED',
      userSuspended: false,
      approvedBuiltCount: 0,
      approvedSamplePlanCount: 4,
    }),
    false
  );

  assert.equal(
    computeIsPublished({
      verificationStatus: 'PENDING',
      userSuspended: false,
      approvedBuiltCount: 3,
      approvedSamplePlanCount: 5,
    }),
    false
  );

  assert.equal(
    computeIsPublished({
      verificationStatus: 'VERIFIED',
      userSuspended: true,
      approvedBuiltCount: 3,
      approvedSamplePlanCount: 0,
    }),
    false
  );
});

test('engineer scoring and scope rankings assign dense city/region/country/world ranks', () => {
  const highScore = calculateEngineerScore({
    verificationStatus: 'VERIFIED',
    approvedBuiltCount: 4,
    approvedSamplePlanCount: 2,
    completedHiresCount: 5,
    averageRating: 4.8,
    reviewCount: 5,
    yearsExperience: 12,
  });
  const lowScore = calculateEngineerScore({
    verificationStatus: 'VERIFIED',
    approvedBuiltCount: 1,
    approvedSamplePlanCount: 0,
    completedHiresCount: 0,
    averageRating: 0,
    reviewCount: 0,
    yearsExperience: 3,
  });
  assert.ok(highScore > lowScore);

  const ranks = computeRankings([
    { id: 'e1', isPublished: true, score: highScore, cityId: 'c1', regionId: 'r1', countryId: 'us' },
    { id: 'e2', isPublished: true, score: lowScore, cityId: 'c1', regionId: 'r1', countryId: 'us' },
    { id: 'e3', isPublished: false, score: 99, cityId: 'c1', regionId: 'r1', countryId: 'us' },
  ]);

  assert.deepEqual(ranks.get('e1'), { rankCity: 1, rankRegion: 1, rankCountry: 1, rankWorld: 1 });
  assert.deepEqual(ranks.get('e2'), { rankCity: 2, rankRegion: 2, rankCountry: 2, rankWorld: 2 });
  assert.deepEqual(ranks.get('e3'), { rankCity: null, rankRegion: null, rankCountry: null, rankWorld: null });
});

test('password validation checks length and rejects email substring', () => {
  assert.equal(validatePasswordForEmail('short', 'a@b.com'), 'Password must be at least 10 characters.');
  assert.equal(
    validatePasswordForEmail('prefix-USER@example.com-99', 'user@example.com'),
    'Password must not contain your email address.'
  );
  assert.equal(validatePasswordForEmail('StrongBridge2026!', 'user@example.com'), null);
});

test('hire request state transitions, contact visibility, and review gating enforce rules', () => {
  assert.equal(canTransitionHireRequest('PENDING', 'ACCEPT', 'ENGINEER'), true);
  assert.equal(canTransitionHireRequest('PENDING', 'ACCEPT', 'CLIENT'), false);
  assert.equal(canTransitionHireRequest('PENDING', 'WITHDRAW', 'CLIENT'), true);
  assert.equal(canViewContactDetails('PENDING'), false);
  assert.equal(canViewContactDetails('ACCEPTED'), true);
  assert.equal(canViewContactDetails('COMPLETED'), true);
  assert.equal(canLeaveReview('IN_PROGRESS', false), false);
  assert.equal(canLeaveReview('COMPLETED', false), true);
  assert.equal(canLeaveReview('COMPLETED', true), false);
});

test('dHash Hamming distance detects near-duplicate images and geocode normalizes spaces', () => {
  assert.equal(hammingDistanceHex('0000000000000000', '000000000000000f'), 4);
  assert.equal(isDuplicatePhotoHash('0000000000000000', '000000000000000f'), true);
  assert.equal(isDuplicatePhotoHash('0000000000000000', 'ffffffffffffffff'), false);
  assert.equal(normalizeGeocodeQuery('  Austin,   Texas  '), 'austin, texas');
});

test('3D structural load calculations and exploded offsets clamp cleanly', () => {
  const nominal = computeStructuralMetrics('cable_bridge', 1.0);
  assert.equal(nominal.status, 'OPTIMAL');
  assert.equal(nominal.effectiveSafetyFactor, 2.35);

  const overloaded = computeStructuralMetrics('cable_bridge', 1.9);
  assert.equal(overloaded.status, 'CRITICAL');
  assert.ok(overloaded.midspanDeflectionMm > nominal.midspanDeflectionMm);

  assert.deepEqual(computeExplodedOffset([0, 4, 0], 0.5), [0, 2, 0]);
  assert.deepEqual(computeExplodedOffset([0, 4, 0], 2.0), [0, 4, 0]);
});

test('Gemini grounding chunk extraction deduplicates web and maps citations', () => {
  const sources = extractGroundingSources([
    { web: { uri: 'https://example.org/ibc', title: 'IBC 2024' } },
    { web: { uri: 'https://example.org/ibc', title: 'Duplicate' } },
    {
      maps: {
        uri: 'https://maps.google.com/?cid=123',
        title: 'Austin Development Services',
        placeAnswerSources: { reviewSnippets: [{ content: 'Permitting office' }] },
      },
    },
  ]);

  assert.equal(sources.length, 2);
  assert.equal(sources[0].kind, 'web');
  assert.equal(sources[1].kind, 'maps');
  assert.equal(sources[1].snippet, 'Permitting office');

  const err429 = formatGeminiError(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(err429.status, 429);

  const err503 = formatGeminiError(
    new Error('{"error":{"code":503,"message":"High demand","status":"UNAVAILABLE"}}')
  );
  assert.equal(err503.status, 503);
  assert.ok(!err503.message.startsWith('{'));
});

