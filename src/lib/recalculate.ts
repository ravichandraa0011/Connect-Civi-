import crypto from 'node:crypto';
import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';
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

let directoryCacheInvalidator: (() => void) | null = null;

export function registerDirectoryCacheInvalidator(fn: () => void): void {
  directoryCacheInvalidator = fn;
}

function notifyDirectoryCacheInvalidated(): void {
  directoryCacheInvalidator?.();
}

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

  const [engineerProjects, completedAgg, reviewAgg] = await Promise.all([
    db
      .select({
        id: projects.id,
        kind: projects.kind,
        approvalStatus: projects.approvalStatus,
      })
      .from(projects)
      .where(and(eq(projects.engineerId, engineerId), isNull(projects.deletedAt))),
    db
      .select({ value: count() })
      .from(hireRequests)
      .where(and(eq(hireRequests.engineerId, engineerId), eq(hireRequests.status, 'COMPLETED'))),
    db
      .select({
        cnt: count(),
        sum: sql<number>`coalesce(sum(${reviews.rating}), 0)`,
      })
      .from(reviews)
      .where(and(eq(reviews.engineerId, engineerId), eq(reviews.visibility, 'VISIBLE'))),
  ]);

  const approvedBuiltCount = engineerProjects.filter(
    (p) => p.kind === 'BUILT' && p.approvalStatus === 'APPROVED'
  ).length;
  const approvedSamplePlans = engineerProjects.filter(
    (p) => p.kind === 'SAMPLE_PLAN' && p.approvalStatus === 'APPROVED'
  );
  const approvedSamplePlanCount = approvedSamplePlans.length;

  let approvedSamplePlanPhotoCount = 0;
  if (approvedSamplePlans.length > 0) {
    const [{ value }] = await db
      .select({ value: count() })
      .from(projectPhotos)
      .where(
        inArray(
          projectPhotos.projectId,
          approvedSamplePlans.map((sp) => sp.id)
        )
      );
    approvedSamplePlanPhotoCount = Number(value ?? 0);
  }

  const isPublished = computeIsPublished({
    verificationStatus: profile.verificationStatus as VerificationStatus,
    userSuspended: profile.userSuspendedAt !== null,
    approvedBuiltCount,
    approvedSamplePlanCount,
    approvedSamplePlanPhotoCount,
  });

  const completedHiresCount = Number(completedAgg[0]?.value ?? 0);
  const reviewCount = Number(reviewAgg[0]?.cnt ?? 0);
  const ratingSum = Number(reviewAgg[0]?.sum ?? 0);
  const averageRating = reviewCount > 0 ? ratingSum / reviewCount : 0;

  const newScore = calculateEngineerScore({
    verificationStatus: profile.verificationStatus as VerificationStatus,
    approvedBuiltCount,
    approvedSamplePlanCount,
    completedHiresCount,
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

  notifyDirectoryCacheInvalidated();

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
      rankCity: engineerProfiles.rankCity,
      rankRegion: engineerProfiles.rankRegion,
      rankCountry: engineerProfiles.rankCountry,
      rankWorld: engineerProfiles.rankWorld,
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

  const updates: Array<{
    id: string;
    rankCity: number | null;
    rankRegion: number | null;
    rankCountry: number | null;
    rankWorld: number | null;
  }> = [];

  for (const row of rows) {
    const computed = ranksMap.get(row.id);
    if (!computed) continue;
    if (
      row.rankCity === computed.rankCity &&
      row.rankRegion === computed.rankRegion &&
      row.rankCountry === computed.rankCountry &&
      row.rankWorld === computed.rankWorld
    ) {
      continue;
    }
    updates.push({
      id: row.id,
      rankCity: computed.rankCity,
      rankRegion: computed.rankRegion,
      rankCountry: computed.rankCountry,
      rankWorld: computed.rankWorld,
    });
  }

  if (updates.length > 0) {
    const valueTuples = updates.map(
      (u) =>
        sql`(${u.id}::text, ${u.rankCity}::integer, ${u.rankRegion}::integer, ${u.rankCountry}::integer, ${u.rankWorld}::integer)`
    );
    await db.execute(sql`
      UPDATE engineer_profiles AS ep
      SET
        rank_city = v.rank_city,
        rank_region = v.rank_region,
        rank_country = v.rank_country,
        rank_world = v.rank_world,
        updated_at = NOW()
      FROM (VALUES ${sql.join(valueTuples, sql`, `)}) AS v(id, rank_city, rank_region, rank_country, rank_world)
      WHERE ep.id = v.id
    `);
  }

  notifyDirectoryCacheInvalidated();
}
