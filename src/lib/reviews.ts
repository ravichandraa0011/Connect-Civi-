export const STAR_RATING_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Unsatisfactory',
  2: 'Below expectations',
  3: 'Acceptable',
  4: 'Good',
  5: 'Excellent',
};

export interface RatingBucket {
  star: 5 | 4 | 3 | 2 | 1;
  count: number;
  pct: number;
}

export interface RatingSummary {
  averageRating: number | null;
  totalCount: number;
  distribution: RatingBucket[];
}

export function computeRatingSummary(
  reviews: ReadonlyArray<{ rating: number }>
): RatingSummary {
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let validCount = 0;
  let sum = 0;

  for (const r of reviews) {
    const rounded = Math.round(Number(r.rating));
    if (rounded >= 1 && rounded <= 5) {
      const star = rounded as 1 | 2 | 3 | 4 | 5;
      counts[star] += 1;
      sum += star;
      validCount += 1;
    }
  }

  const stars: Array<5 | 4 | 3 | 2 | 1> = [5, 4, 3, 2, 1];
  const distribution: RatingBucket[] = stars.map((star) => ({
    star,
    count: counts[star],
    pct: validCount > 0 ? Math.round((counts[star] / validCount) * 100) : 0,
  }));

  return {
    averageRating: validCount > 0 ? Math.round((sum / validCount) * 10) / 10 : null,
    totalCount: validCount,
    distribution,
  };
}

export function getMinimumFeedbackLength(rating: number): number {
  return rating <= 2 ? 30 : 10;
}

export function validateReviewDraft(input: {
  requestId?: string | null;
  rating: number;
  text: string;
}): string | null {
  if (input.requestId !== undefined && input.requestId !== null && input.requestId.trim() === '') {
    return 'Select a completed project to review.';
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    return 'Choose a star rating from 1 to 5.';
  }
  const trimmed = input.text.trim();
  const minLen = getMinimumFeedbackLength(input.rating);
  if (trimmed.length < minLen) {
    if (input.rating <= 2) {
      return 'Reviews with 1 or 2 stars require at least 30 characters of feedback.';
    }
    return 'Written feedback must be at least 10 characters.';
  }
  if (trimmed.length > 1000) {
    return 'Written feedback must be 1000 characters or fewer.';
  }
  return null;
}
