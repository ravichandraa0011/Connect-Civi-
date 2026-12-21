export type UserRole = 'CLIENT' | 'ENGINEER' | 'ADMIN';
export type Specialty = 'RESIDENTIAL' | 'COMMERCIAL' | 'STRUCTURAL' | 'ROADS' | 'WATER';
export type VerificationStatus =
  | 'NOT_SUBMITTED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED';
export type ProjectKind = 'BUILT' | 'SAMPLE_PLAN';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type HireRequestStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'WITHDRAWN'
  | 'EXPIRED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export const SPECIALTIES: readonly Specialty[] = [
  'RESIDENTIAL',
  'COMMERCIAL',
  'STRUCTURAL',
  'ROADS',
  'WATER',
] as const;

export const SPECIALTY_LABELS: Record<Specialty, string> = {
  RESIDENTIAL: 'Residential',
  COMMERCIAL: 'Commercial',
  STRUCTURAL: 'Structural',
  ROADS: 'Roads',
  WATER: 'Water',
};

export interface PublishingGateInput {
  verificationStatus: VerificationStatus;
  userSuspended: boolean;
  approvedBuiltCount: number;
  approvedSamplePlanCount: number;
  approvedSamplePlanPhotoCount?: number;
}

export function computeIsPublished(input: PublishingGateInput): boolean {
  if (input.verificationStatus !== 'VERIFIED') return false;
  if (input.userSuspended) return false;
  return (
    input.approvedBuiltCount >= 1 ||
    input.approvedSamplePlanCount >= 5 ||
    (input.approvedSamplePlanPhotoCount ?? 0) >= 5
  );
}

export interface ScoreInput {
  verificationStatus: VerificationStatus;
  approvedBuiltCount: number;
  approvedSamplePlanCount: number;
  completedHiresCount: number;
  averageRating: number;
  reviewCount: number;
  yearsExperience: number;
}

export function calculateEngineerScore(input: ScoreInput): number {
  const verifiedBase = input.verificationStatus === 'VERIFIED' ? 20 : 0;
  const builtPoints = Math.min(input.approvedBuiltCount, 12) * 3.5;
  const samplePoints = Math.min(input.approvedSamplePlanCount, 5) * 1.2;
  const completedPoints = Math.min(input.completedHiresCount, 20) * 1.5;
  const experiencePoints = Math.min(Math.max(input.yearsExperience, 0), 40) * 0.25;

  // Bayesian-weighted review contribution: prior 3.5 with weight 2
  const reviewWeight = input.reviewCount > 0 ? Math.min(input.reviewCount, 25) : 0;
  const bayesianAvg =
    input.reviewCount > 0
      ? (input.averageRating * input.reviewCount + 3.5 * 2) / (input.reviewCount + 2)
      : 0;
  const reviewPoints = reviewWeight > 0 ? bayesianAvg * 3.0 + Math.min(reviewWeight, 10) * 0.4 : 0;

  const total =
    verifiedBase + builtPoints + samplePoints + completedPoints + experiencePoints + reviewPoints;
  return Math.round(total * 10) / 10;
}

export interface RankableEngineer {
  id: string;
  isPublished: boolean;
  score: number;
  cityId: string;
  regionId: string;
  countryId: string;
}

export interface ComputedRanks {
  rankCity: number | null;
  rankRegion: number | null;
  rankCountry: number | null;
  rankWorld: number | null;
}

export function computeRankings(engineers: RankableEngineer[]): Map<string, ComputedRanks> {
  const published = engineers
    .filter((e) => e.isPublished)
    .slice()
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const cityCounters = new Map<string, number>();
  const regionCounters = new Map<string, number>();
  const countryCounters = new Map<string, number>();
  const result = new Map<string, ComputedRanks>();

  for (const eng of engineers) {
    if (!eng.isPublished) {
      result.set(eng.id, {
        rankCity: null,
        rankRegion: null,
        rankCountry: null,
        rankWorld: null,
      });
    }
  }

  published.forEach((eng, idx) => {
    const cityRank = (cityCounters.get(eng.cityId) ?? 0) + 1;
    cityCounters.set(eng.cityId, cityRank);

    const regionRank = (regionCounters.get(eng.regionId) ?? 0) + 1;
    regionCounters.set(eng.regionId, regionRank);

    const countryRank = (countryCounters.get(eng.countryId) ?? 0) + 1;
    countryCounters.set(eng.countryId, countryRank);

    result.set(eng.id, {
      rankCity: cityRank,
      rankRegion: regionRank,
      rankCountry: countryRank,
      rankWorld: idx + 1,
    });
  });

  return result;
}

export function validatePasswordForEmail(password: string, email: string): string | null {
  if (password.length < 10) {
    return 'Password must be at least 10 characters.';
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail && password.toLowerCase().includes(normalizedEmail)) {
    return 'Password must not contain your email address.';
  }
  return null;
}

export function canTransitionHireRequest(
  currentStatus: HireRequestStatus,
  action: 'ACCEPT' | 'DECLINE' | 'WITHDRAW' | 'START' | 'CONFIRM_COMPLETE' | 'CANCEL',
  actorRole: 'CLIENT' | 'ENGINEER'
): boolean {
  switch (action) {
    case 'ACCEPT':
      return actorRole === 'ENGINEER' && currentStatus === 'PENDING';
    case 'DECLINE':
      return actorRole === 'ENGINEER' && currentStatus === 'PENDING';
    case 'WITHDRAW':
      return actorRole === 'CLIENT' && currentStatus === 'PENDING';
    case 'START':
      return actorRole === 'ENGINEER' && currentStatus === 'ACCEPTED';
    case 'CONFIRM_COMPLETE':
      return currentStatus === 'ACCEPTED' || currentStatus === 'IN_PROGRESS';
    case 'CANCEL':
      return currentStatus === 'ACCEPTED' || currentStatus === 'IN_PROGRESS';
    default:
      return false;
  }
}

export function canViewContactDetails(status: HireRequestStatus): boolean {
  return status === 'ACCEPTED' || status === 'IN_PROGRESS' || status === 'COMPLETED';
}

export function canLeaveReview(status: HireRequestStatus, hasExistingReview: boolean): boolean {
  return status === 'COMPLETED' && !hasExistingReview;
}

const POPCOUNT4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function hammingDistanceHex(hexA: string, hexB: string): number {
  if (hexA.length !== 16 || hexB.length !== 16) return 64;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    const xor = (parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16)) & 0x0f;
    dist += POPCOUNT4[xor];
  }
  return dist;
}

export function isDuplicatePhotoHash(hexA: string, hexB: string, threshold = 6): boolean {
  return hammingDistanceHex(hexA, hexB) <= threshold;
}

export function normalizeGeocodeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CE';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
