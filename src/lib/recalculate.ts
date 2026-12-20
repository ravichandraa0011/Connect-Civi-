import crypto from 'node:crypto';
import { eq, isNull, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  cities,
  countries,
  engineerProfiles,
  hireRequests,
  projectPhotos,
  projects,
  regions,
  reviews,
  users,
} from '../db/schema.ts';
import {
  calculateEngineerScore,
  computeIsPublished,
  computeRankings,
  type RankableEngineer,
  type VerificationStatus,
} from './domain.ts';

export async function writeAuditLog(params: {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string | null;
  details?: Record<string, unknown> | null;
}): Promise<void> {
  await db.insert(auditLogs).values({
    id: crypto.randomUUID(),
    actorId: params.actorId ?? null,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    reason: params.reason ?? null,
    details: params.details ?? null,
  });
}

export async function recalculateEngineerPublishingAndScore(engineerId: string): Promise<void> {
  const [profile] = await db
    .select({
      id: engineerProfiles.id,
      userId: engineerProfiles.userId,
      verificationStatus: engineerProfiles.verificationStatus,
      yearsExperience: engineerProfiles.yearsExperience,
      score: engineerProfiles.score,
      userSuspendedAt: users.suspendedAt,
    })
    .from(engineerProfiles)
    .innerJoin(users, eq(engineerProfiles.userId, users.id))
    .where(eq(engineerProfiles.id, engineerId));

  if (!profile) return;

  const engineerProjects = await db
    .select({
      id: projects.id,
      kind: projects.kind,
      approvalStatus: projects.approvalStatus,
    })
    .from(projects)
    .where(and(eq(projects.engineerId, engineerId), isNull(projects.deletedAt)));

  const approvedBuiltCount = engineerProjects.filter(
    (p) => p.kind === 'BUILT' && p.approvalStatus === 'APPROVED'
  ).length;
  const approvedSamplePlans = engineerProjects.filter(
    (p) => p.kind === 'SAMPLE_PLAN' && p.approvalStatus === 'APPROVED'
  );
  const approvedSamplePlanCount = approvedSamplePlans.length;

  let approvedSamplePlanPhotoCount = 0;
  for (const sp of approvedSamplePlans) {
    const ph = await db
      .select({ id: projectPhotos.id })
      .from(projectPhotos)
      .where(eq(projectPhotos.projectId, sp.id));
    approvedSamplePlanPhotoCount += ph.length;
  }

  const isPublished = computeIsPublished({
    verificationStatus: profile.verificationStatus as VerificationStatus,
    userSuspended: profile.userSuspendedAt !== null,
    approvedBuiltCount,
    approvedSamplePlanCount,
    approvedSamplePlanPhotoCount,
  });

  const completedHires = await db
    .select({ id: hireRequests.id })
    .from(hireRequests)
    .where(and(eq(hireRequests.engineerId, engineerId), eq(hireRequests.status, 'COMPLETED')));

  const visibleReviews = await db
    .select({ rating: reviews.rating })
    .from(reviews)
    .where(and(eq(reviews.engineerId, engineerId), eq(reviews.visibility, 'VISIBLE')));

  const reviewCount = visibleReviews.length;
  const averageRating =
    reviewCount > 0
      ? visibleReviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount
      : 0;

  const newScore = calculateEngineerScore({
    verificationStatus: profile.verificationStatus as VerificationStatus,
    approvedBuiltCount,
    approvedSamplePlanCount,
    completedHiresCount: completedHires.length,
    averageRating,
    reviewCount,
    yearsExperience: profile.yearsExperience,
  });

  const previousScore = Number(profile.score);
  await db
    .update(engineerProfiles)
    .set({
      isPublished,
      score: newScore.toFixed(1),
      updatedAt: new Date(),
    })
    .where(eq(engineerProfiles.id, engineerId));

  if (Math.abs(newScore - previousScore) >= 5.0) {
    await writeAuditLog({
      actorId: null,
      action: 'SCORE_CHANGE_ALERT',
      targetType: 'EngineerProfile',
      targetId: engineerId,
      reason: 'Significant score shift detected during recalculation.',
      details: { previousScore, newScore },
    });
  }
}

export async function recalculateAllRankings(): Promise<void> {
  const rows = await db
    .select({
      id: engineerProfiles.id,
      isPublished: engineerProfiles.isPublished,
      score: engineerProfiles.score,
      cityId: engineerProfiles.primaryCityId,
      regionId: regions.id,
      countryId: countries.id,
    })
    .from(engineerProfiles)
    .innerJoin(cities, eq(engineerProfiles.primaryCityId, cities.id))
    .innerJoin(regions, eq(cities.regionId, regions.id))
    .innerJoin(countries, eq(regions.countryId, countries.id));

  const rankable: RankableEngineer[] = rows.map((r) => ({
    id: r.id,
    isPublished: r.isPublished,
    score: Number(r.score),
    cityId: r.cityId,
    regionId: r.regionId,
    countryId: r.countryId,
  }));

  const ranksMap = computeRankings(rankable);

  for (const row of rows) {
    const computed = ranksMap.get(row.id);
    if (!computed) continue;
    await db
      .update(engineerProfiles)
      .set({
        rankCity: computed.rankCity,
        rankRegion: computed.rankRegion,
        rankCountry: computed.rankCountry,
        rankWorld: computed.rankWorld,
        updatedAt: new Date(),
      })
      .where(eq(engineerProfiles.id, row.id));
  }
}
