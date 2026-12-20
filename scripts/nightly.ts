import 'dotenv/config';
import { and, eq, lt } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { engineerProfiles, hireRequests } from '../src/db/schema.ts';
import {
  recalculateAllRankings,
  recalculateEngineerPublishingAndScore,
  writeAuditLog,
} from '../src/lib/recalculate.ts';

async function runNightlyJobs(): Promise<void> {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  // 1. Suspend engineers with expired licenses
  const expiredProfiles = await db
    .select({ id: engineerProfiles.id })
    .from(engineerProfiles)
    .where(
      and(
        eq(engineerProfiles.verificationStatus, 'VERIFIED'),
        lt(engineerProfiles.licenseExpiresAt, startOfToday)
      )
    );

  for (const prof of expiredProfiles) {
    await db
      .update(engineerProfiles)
      .set({
        verificationStatus: 'SUSPENDED',
        isPublished: false,
        updatedAt: now,
      })
      .where(eq(engineerProfiles.id, prof.id));

    await writeAuditLog({
      actorId: null,
      action: 'SYSTEM_SUSPEND_EXPIRED',
      targetType: 'EngineerProfile',
      targetId: prof.id,
      reason: 'License expiration date passed.',
    });
  }

  // 2. Expire stale pending hire requests
  const expiredRequests = await db
    .select({ id: hireRequests.id })
    .from(hireRequests)
    .where(and(eq(hireRequests.status, 'PENDING'), lt(hireRequests.expiresAt, now)));

  for (const req of expiredRequests) {
    await db
      .update(hireRequests)
      .set({
        status: 'EXPIRED',
        updatedAt: now,
      })
      .where(eq(hireRequests.id, req.id));
  }

  // 3. Snapshot yesterday scores and recalculate all scores & rankings
  const allProfiles = await db.select({
    id: engineerProfiles.id,
    score: engineerProfiles.score,
  }).from(engineerProfiles);

  for (const p of allProfiles) {
    await db
      .update(engineerProfiles)
      .set({ scoreYesterday: p.score })
      .where(eq(engineerProfiles.id, p.id));
    await recalculateEngineerPublishingAndScore(p.id);
  }

  await recalculateAllRankings();
  console.log(
    `Nightly jobs complete. Expired licenses: ${expiredProfiles.length}, expired requests: ${expiredRequests.length}.`
  );
}

runNightlyJobs()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Nightly jobs failed:', err);
    process.exit(1);
  });
