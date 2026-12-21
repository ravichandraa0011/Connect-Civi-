import crypto from 'node:crypto';
import express from 'express';
import { and, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  cities,
  countries,
  engineerProfiles,
  licenseDocuments,
  projectPhotos,
  projects,
  regions,
  reviewReports,
  reviews,
  users,
} from '../db/schema.ts';
import { type AuthedRequest, requireAuth, requireRole } from '../lib/auth-server.ts';
import { parseEngineersCsv, parseEngineersJson } from '../lib/csvDirectory.ts';
import { slugify, type Specialty } from '../lib/domain.ts';
import { PRIVATE_LICENSE_STORAGE_DIR, resolveSafeStoragePath } from '../lib/media.ts';
import {
  recalculateAllRankings,
  recalculateEngineerPublishingAndScore,
  writeAuditLog,
} from '../lib/recalculate.ts';
import { ASSET_IMAGES } from '../lib/seed.ts';
import type { StructureId } from '../lib/studio3d.ts';
import { reasonRequiredSchema } from '../lib/validators.ts';
import { z } from 'zod';

const router = express.Router();

router.use(requireAuth, requireRole('ADMIN'));

// Verification queue
router.get('/verifications', async (_req, res) => {
  try {
    const queue = await db
      .select({
        id: engineerProfiles.id,
        userId: engineerProfiles.userId,
        fullName: users.fullName,
        email: users.email,
        slug: engineerProfiles.slug,
        licenseNumber: engineerProfiles.licenseNumber,
        licenseAuthority: engineerProfiles.licenseAuthority,
        licenseExpiresAt: engineerProfiles.licenseExpiresAt,
        verificationStatus: engineerProfiles.verificationStatus,
        isPublished: engineerProfiles.isPublished,
        suspendedAt: users.suspendedAt,
        regionName: regions.name,
        cityName: cities.name,
        updatedAt: engineerProfiles.updatedAt,
      })
      .from(engineerProfiles)
      .innerJoin(users, eq(engineerProfiles.userId, users.id))
      .innerJoin(cities, eq(engineerProfiles.primaryCityId, cities.id))
      .leftJoin(regions, eq(engineerProfiles.licenseRegionId, regions.id))
      .where(isNull(users.deletedAt))
      .orderBy(desc(engineerProfiles.updatedAt));

    res.json({
      pending: queue.filter((q) => q.verificationStatus === 'PENDING'),
      allEngineers: queue,
    });
  } catch (err) {
    console.error('GET /api/admin/verifications failed:', err);
    res.status(500).json({ error: 'Unable to load verification queue.' });
  }
});

router.get('/verifications/:engineerId', async (req, res) => {
  try {
    const [profile] = await db
      .select({
        id: engineerProfiles.id,
        userId: engineerProfiles.userId,
        fullName: users.fullName,
        email: users.email,
        slug: engineerProfiles.slug,
        headline: engineerProfiles.headline,
        yearsExperience: engineerProfiles.yearsExperience,
        licenseNumber: engineerProfiles.licenseNumber,
        licenseAuthority: engineerProfiles.licenseAuthority,
        licenseExpiresAt: engineerProfiles.licenseExpiresAt,
        verificationStatus: engineerProfiles.verificationStatus,
        verificationRejectReason: engineerProfiles.verificationRejectReason,
        verifiedAt: engineerProfiles.verifiedAt,
        isPublished: engineerProfiles.isPublished,
        suspendedAt: users.suspendedAt,
        regionName: regions.name,
        cityName: cities.name,
      })
      .from(engineerProfiles)
      .innerJoin(users, eq(engineerProfiles.userId, users.id))
      .innerJoin(cities, eq(engineerProfiles.primaryCityId, cities.id))
      .leftJoin(regions, eq(engineerProfiles.licenseRegionId, regions.id))
      .where(eq(engineerProfiles.id, req.params.engineerId));

    if (!profile) {
      res.status(404).json({ error: 'Engineer profile not found.' });
      return;
    }

    const docs = await db
      .select()
      .from(licenseDocuments)
      .where(eq(licenseDocuments.engineerId, profile.id))
      .orderBy(desc(licenseDocuments.uploadedAt));

    res.json({
      engineer: profile,
      documents: docs,
    });
  } catch (err) {
    console.error('GET /api/admin/verifications/:engineerId failed:', err);
    res.status(500).json({ error: 'Unable to load license details.' });
  }
});

// Admin-only private license document download/view
router.get('/licenses/:documentId/file', async (req, res) => {
  try {
    const [doc] = await db
      .select()
      .from(licenseDocuments)
      .where(eq(licenseDocuments.id, req.params.documentId));

    if (!doc) {
      res.status(404).json({ error: 'License document not found.' });
      return;
    }

    const filePath = resolveSafeStoragePath(PRIVATE_LICENSE_STORAGE_DIR, doc.storageKey);
    if (!filePath) {
      res.status(404).json({ error: 'License file missing from storage.' });
      return;
    }

    res.sendFile(
      filePath,
      {
        headers: {
          'Content-Type': doc.mimeType,
          'Content-Disposition': `inline; filename="${doc.originalFileName.replace(/[^A-Za-z0-9._-]/g, '_')}"`,
        },
      },
      (err) => {
        if (!err || res.headersSent) return;
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'ENOENT') {
          res.status(404).json({ error: 'License file missing from storage.' });
        } else {
          console.error('GET /api/admin/licenses/:documentId/file failed:', err);
          res.status(500).json({ error: 'Unable to serve license file.' });
        }
      }
    );
  } catch (err) {
    console.error('GET /api/admin/licenses/:documentId/file failed:', err);
    res.status(500).json({ error: 'Unable to serve license file.' });
  }
});

router.post('/verifications/:engineerId/approve', async (req: AuthedRequest, res) => {
  try {
    const [profile] = await db
      .select()
      .from(engineerProfiles)
      .where(eq(engineerProfiles.id, req.params.engineerId));

    if (!profile) {
      res.status(404).json({ error: 'Engineer profile not found.' });
      return;
    }

    const now = new Date();
    await db
      .update(engineerProfiles)
      .set({
        verificationStatus: 'VERIFIED',
        verificationRejectReason: null,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(engineerProfiles.id, profile.id));

    await recalculateEngineerPublishingAndScore(profile.id);
    await recalculateAllRankings();

    await writeAuditLog({
      actorId: req.authUser!.id,
      action: 'ADMIN_APPROVE_LICENSE',
      targetType: 'EngineerProfile',
      targetId: profile.id,
    });

    res.json({ message: 'License approved.' });
  } catch (err) {
    console.error('POST /api/admin/verifications/:engineerId/approve failed:', err);
    res.status(500).json({ error: 'Unable to approve license.' });
  }
});

router.post('/verifications/:engineerId/reject', async (req: AuthedRequest, res) => {
  try {
    const parsed = reasonRequiredSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a rejection reason.' });
      return;
    }

    const [profile] = await db
      .select()
      .from(engineerProfiles)
      .where(eq(engineerProfiles.id, req.params.engineerId));

    if (!profile) {
      res.status(404).json({ error: 'Engineer profile not found.' });
      return;
    }

    const now = new Date();
    await db
      .update(engineerProfiles)
      .set({
        verificationStatus: 'REJECTED',
        verificationRejectReason: parsed.data.reason,
        isPublished: false,
        updatedAt: now,
      })
      .where(eq(engineerProfiles.id, profile.id));

    await recalculateEngineerPublishingAndScore(profile.id);
    await recalculateAllRankings();

    await writeAuditLog({
      actorId: req.authUser!.id,
      action: 'ADMIN_REJECT_LICENSE',
      targetType: 'EngineerProfile',
      targetId: profile.id,
      reason: parsed.data.reason,
    });

    res.json({ message: 'License rejected.' });
  } catch (err) {
    console.error('POST /api/admin/verifications/:engineerId/reject failed:', err);
    res.status(500).json({ error: 'Unable to reject license.' });
  }
});

router.post('/verifications/:engineerId/suspend', async (req: AuthedRequest, res) => {
  try {
    const parsed = reasonRequiredSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a suspension reason.' });
      return;
    }

    const [profile] = await db
      .select()
      .from(engineerProfiles)
      .where(eq(engineerProfiles.id, req.params.engineerId));

    if (!profile) {
      res.status(404).json({ error: 'Engineer profile not found.' });
      return;
    }

    const now = new Date();
    await db
      .update(engineerProfiles)
      .set({
        verificationStatus: 'SUSPENDED',
        isPublished: false,
        updatedAt: now,
      })
      .where(eq(engineerProfiles.id, profile.id));

    await db
      .update(users)
      .set({ suspendedAt: now, updatedAt: now })
      .where(eq(users.id, profile.userId));

    await recalculateAllRankings();

    await writeAuditLog({
      actorId: req.authUser!.id,
      action: 'ADMIN_SUSPEND_ACCOUNT',
      targetType: 'EngineerProfile',
      targetId: profile.id,
      reason: parsed.data.reason,
    });

    res.json({ message: 'Engineer account suspended.' });
  } catch (err) {
    console.error('POST /api/admin/verifications/:engineerId/suspend failed:', err);
    res.status(500).json({ error: 'Unable to suspend account.' });
  }
});

router.post('/verifications/:engineerId/unsuspend', async (req: AuthedRequest, res) => {
  try {
    const [profile] = await db
      .select()
      .from(engineerProfiles)
      .where(eq(engineerProfiles.id, req.params.engineerId));

    if (!profile) {
      res.status(404).json({ error: 'Engineer profile not found.' });
      return;
    }

    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);

    const licenseValid =
      profile.licenseExpiresAt !== null && profile.licenseExpiresAt >= todayStart;
    const nextStatus = licenseValid ? 'VERIFIED' : 'PENDING';

    await db
      .update(users)
      .set({ suspendedAt: null, updatedAt: now })
      .where(eq(users.id, profile.userId));

    await db
      .update(engineerProfiles)
      .set({ verificationStatus: nextStatus, updatedAt: now })
      .where(eq(engineerProfiles.id, profile.id));

    await recalculateEngineerPublishingAndScore(profile.id);
    await recalculateAllRankings();

    await writeAuditLog({
      actorId: req.authUser!.id,
      action: 'ADMIN_UNSUSPEND_ACCOUNT',
      targetType: 'EngineerProfile',
      targetId: profile.id,
      details: { restoredStatus: nextStatus },
    });

    res.json({ message: `Account unsuspended (status: ${nextStatus}).` });
  } catch (err) {
    console.error('POST /api/admin/verifications/:engineerId/unsuspend failed:', err);
    res.status(500).json({ error: 'Unable to unsuspend account.' });
  }
});

// Moderation queue: pending projects, duplicate-photo pairs, reported reviews, score alerts
router.get('/moderation', async (_req, res) => {
  try {
    const pendingProjectsRaw = await db
      .select({
        id: projects.id,
        engineerId: projects.engineerId,
        engineerName: users.fullName,
        engineerSlug: engineerProfiles.slug,
        kind: projects.kind,
        title: projects.title,
        description: projects.description,
        projectType: projects.projectType,
        year: projects.year,
        cityName: cities.name,
        flags: projects.flags,
        createdAt: projects.createdAt,
      })
      .from(projects)
      .innerJoin(engineerProfiles, eq(projects.engineerId, engineerProfiles.id))
      .innerJoin(users, eq(engineerProfiles.userId, users.id))
      .innerJoin(cities, eq(projects.cityId, cities.id))
      .where(and(eq(projects.approvalStatus, 'PENDING'), isNull(projects.deletedAt)))
      .orderBy(desc(projects.createdAt));

    const pendingProjectIds = pendingProjectsRaw.map((p) => p.id);
    const allPendingPhotos =
      pendingProjectIds.length > 0
        ? await db
            .select()
            .from(projectPhotos)
            .where(inArray(projectPhotos.projectId, pendingProjectIds))
        : [];
    const photosByProject = new Map<string, typeof allPendingPhotos>();
    for (const ph of allPendingPhotos) {
      const list = photosByProject.get(ph.projectId) ?? [];
      list.push(ph);
      photosByProject.set(ph.projectId, list);
    }
    const pendingProjects = pendingProjectsRaw.map((p) => ({
      ...p,
      photos: photosByProject.get(p.id) ?? [],
    }));

    const duplicateFlagged = pendingProjects.filter((p) =>
      p.flags.includes('DUPLICATE_PHOTO')
    );

    const openReports = await db
      .select({
        reportId: reviewReports.id,
        reason: reviewReports.reason,
        createdAt: reviewReports.createdAt,
        reviewId: reviews.id,
        rating: reviews.rating,
        reviewText: reviews.text,
        visibility: reviews.visibility,
        engineerId: reviews.engineerId,
        reporterName: users.fullName,
      })
      .from(reviewReports)
      .innerJoin(reviews, eq(reviewReports.reviewId, reviews.id))
      .innerJoin(users, eq(reviewReports.reporterId, users.id))
      .where(eq(reviewReports.status, 'OPEN'))
      .orderBy(desc(reviewReports.createdAt));

    const scoreAlerts = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'SCORE_CHANGE_ALERT'))
      .orderBy(desc(auditLogs.createdAt))
      .limit(20);

    res.json({
      pendingProjects,
      duplicateFlagged,
      openReports,
      scoreAlerts,
    });
  } catch (err) {
    console.error('GET /api/admin/moderation failed:', err);
    res.status(500).json({ error: 'Unable to load moderation queue.' });
  }
});

router.post('/projects/:projectId/approve', async (req: AuthedRequest, res) => {
  try {
    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, req.params.projectId), isNull(projects.deletedAt)));

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const now = new Date();
    await db
      .update(projects)
      .set({
        approvalStatus: 'APPROVED',
        rejectReason: null,
        approvedAt: now,
        updatedAt: now,
      })
      .where(eq(projects.id, project.id));

    await recalculateEngineerPublishingAndScore(project.engineerId);
    await recalculateAllRankings();

    await writeAuditLog({
      actorId: req.authUser!.id,
      action: 'ADMIN_APPROVE_PROJECT',
      targetType: 'Project',
      targetId: project.id,
    });

    res.json({ message: 'Project approved.' });
  } catch (err) {
    console.error('POST /api/admin/projects/:projectId/approve failed:', err);
    res.status(500).json({ error: 'Unable to approve project.' });
  }
});

router.post('/projects/:projectId/reject', async (req: AuthedRequest, res) => {
  try {
    const parsed = reasonRequiredSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a rejection reason.' });
      return;
    }

    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, req.params.projectId), isNull(projects.deletedAt)));

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    await db
      .update(projects)
      .set({
        approvalStatus: 'REJECTED',
        rejectReason: parsed.data.reason,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, project.id));

    await recalculateEngineerPublishingAndScore(project.engineerId);
    await recalculateAllRankings();

    await writeAuditLog({
      actorId: req.authUser!.id,
      action: 'ADMIN_REJECT_PROJECT',
      targetType: 'Project',
      targetId: project.id,
      reason: parsed.data.reason,
    });

    res.json({ message: 'Project rejected.' });
  } catch (err) {
    console.error('POST /api/admin/projects/:projectId/reject failed:', err);
    res.status(500).json({ error: 'Unable to reject project.' });
  }
});

router.post('/reviews/:reviewId/moderate', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      action: z.enum(['HIDE', 'DISMISS_REPORT']),
      reason: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid moderation action.' });
      return;
    }

    const [review] = await db
      .select()
      .from(reviews)
      .where(eq(reviews.id, req.params.reviewId));

    if (!review) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }

    const now = new Date();
    if (parsed.data.action === 'HIDE') {
      await db
        .update(reviews)
        .set({
          visibility: 'HIDDEN',
          hiddenReason: parsed.data.reason || 'Hidden by administrator.',
          updatedAt: now,
        })
        .where(eq(reviews.id, review.id));

      await db
        .update(reviewReports)
        .set({ status: 'ACTIONED', updatedAt: now })
        .where(eq(reviewReports.reviewId, review.id));

      await recalculateEngineerPublishingAndScore(review.engineerId);
      await recalculateAllRankings();

      await writeAuditLog({
        actorId: req.authUser!.id,
        action: 'ADMIN_HIDE_REVIEW',
        targetType: 'Review',
        targetId: review.id,
        reason: parsed.data.reason || 'Hidden by administrator.',
      });
    } else {
      await db
        .update(reviewReports)
        .set({ status: 'DISMISSED', updatedAt: now })
        .where(eq(reviewReports.reviewId, review.id));

      await writeAuditLog({
        actorId: req.authUser!.id,
        action: 'ADMIN_DISMISS_REVIEW_REPORT',
        targetType: 'Review',
        targetId: review.id,
      });
    }

    res.json({ message: 'Review moderation saved.' });
  } catch (err) {
    console.error('POST /api/admin/reviews/:reviewId/moderate failed:', err);
    res.status(500).json({ error: 'Unable to moderate review.' });
  }
});

// Audit log with action and date filters
router.get('/audit', async (req, res) => {
  try {
    const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim() : '';
    const fromStr = typeof req.query.from === 'string' ? req.query.from : '';
    const toStr = typeof req.query.to === 'string' ? req.query.to : '';

    const conditions = [];
    if (actionFilter) {
      conditions.push(eq(auditLogs.action, actionFilter));
    }
    if (fromStr) {
      const fromDate = new Date(fromStr);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(auditLogs.createdAt, fromDate));
      }
    }
    if (toStr) {
      const toDate = new Date(toStr);
      if (!Number.isNaN(toDate.getTime())) {
        toDate.setHours(23, 59, 59, 999);
        conditions.push(lte(auditLogs.createdAt, toDate));
      }
    }

    const logs = await db
      .select({
        id: auditLogs.id,
        actorId: auditLogs.actorId,
        actorEmail: users.email,
        action: auditLogs.action,
        targetType: auditLogs.targetType,
        targetId: auditLogs.targetId,
        reason: auditLogs.reason,
        details: auditLogs.details,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(200);

    res.json({ logs });
  } catch (err) {
    console.error('GET /api/admin/audit failed:', err);
    res.status(500).json({ error: 'Unable to load audit log.' });
  }
});

function inferSpecialtyFromText(text: string): Specialty {
  const low = text.toLowerCase();
  if (low.includes('water') || low.includes('drain') || low.includes('coastal') || low.includes('sewage') || low.includes('irrigation')) {
    return 'WATER';
  }
  if (low.includes('road') || low.includes('highway') || low.includes('transport') || low.includes('bridge') || low.includes('viaduct')) {
    return 'ROADS';
  }
  if (low.includes('commercial') || low.includes('skyscraper') || low.includes('tower') || low.includes('campus') || low.includes('park')) {
    return 'COMMERCIAL';
  }
  if (low.includes('residential') || low.includes('home') || low.includes('house') || low.includes('green')) {
    return 'RESIDENTIAL';
  }
  return 'STRUCTURAL';
}

function inferModelAndImage(spec: Specialty, notableWork: string): {
  model3dType: StructureId;
  image: string;
} {
  const low = notableWork.toLowerCase();
  if (low.includes('metro') || low.includes('rail') || low.includes('viaduct')) {
    return { model3dType: 'metro_viaduct', image: ASSET_IMAGES.builtViaduct };
  }
  if (low.includes('flyover') || low.includes('expressway') || low.includes('interchange') || low.includes('highway')) {
    return { model3dType: 'flyover_interchange', image: ASSET_IMAGES.builtViaduct };
  }
  if (low.includes('truss')) {
    return { model3dType: 'steel_truss', image: ASSET_IMAGES.builtViaduct };
  }
  if (low.includes('tunnel') || low.includes('corridor') || low.includes('road')) {
    return { model3dType: 'tunnel_bore', image: ASSET_IMAGES.builtViaduct };
  }
  if (low.includes('bridge') || spec === 'ROADS') {
    return { model3dType: 'cable_bridge', image: ASSET_IMAGES.builtViaduct };
  }
  if (low.includes('pile') || low.includes('caisson') || low.includes('geotech')) {
    return { model3dType: 'deep_piles', image: ASSET_IMAGES.builtTower };
  }
  if (low.includes('breakwater') || low.includes('berth') || low.includes('port') || low.includes('marine')) {
    return { model3dType: 'marine_berth', image: ASSET_IMAGES.builtWater };
  }
  if (low.includes('dam') || low.includes('reservoir') || low.includes('spillway')) {
    return { model3dType: 'reservoir_dam', image: ASSET_IMAGES.builtWater };
  }
  if (spec === 'WATER' || low.includes('water') || low.includes('canal') || low.includes('sewage') || low.includes('drainage') || low.includes('treatment')) {
    return { model3dType: 'water_clarifier', image: ASSET_IMAGES.builtWater };
  }
  if (low.includes('coastal') || low.includes('stilt') || low.includes('flood')) {
    return { model3dType: 'home_coastal', image: ASSET_IMAGES.homeCoastal };
  }
  if (low.includes('cantilever') || low.includes('hillside')) {
    return { model3dType: 'home_cantilever', image: ASSET_IMAGES.homeCantilever };
  }
  if (low.includes('duplex')) {
    return { model3dType: 'home_duplex', image: ASSET_IMAGES.homeDuplex };
  }
  if (low.includes('timber') || low.includes('green') || low.includes('leed') || low.includes('campus')) {
    return { model3dType: 'mass_timber', image: ASSET_IMAGES.builtCampus };
  }
  if (low.includes('skyscraper') || low.includes('diagrid') || low.includes('tower')) {
    return { model3dType: 'diagrid_tower', image: ASSET_IMAGES.builtTower };
  }
  if (low.includes('underpin') || low.includes('retaining') || low.includes('shoring')) {
    return { model3dType: 'retention_wall', image: ASSET_IMAGES.builtTower };
  }
  if (low.includes('slope') || low.includes('nail')) {
    return { model3dType: 'slope_stabilization', image: ASSET_IMAGES.homeCantilever };
  }
  if (spec === 'RESIDENTIAL' || low.includes('home') || low.includes('house')) {
    return { model3dType: 'foundation_cutaway', image: ASSET_IMAGES.homeCourtyard };
  }
  return { model3dType: 'moment_frame', image: ASSET_IMAGES.builtTower };
}

const KNOWN_CITY_COORDINATES: Record<string, [number, number]> = {
  kolkata: [22.5726, 88.3639],
  jaipur: [26.9124, 75.7873],
  surat: [21.1702, 72.8311],
  lucknow: [26.8467, 80.9462],
  nagpur: [21.1458, 79.0882],
  indore: [22.7196, 75.8577],
  bhopal: [23.2599, 77.4126],
  visakhapatnam: [17.6868, 83.2185],
  patna: [25.5941, 85.1376],
  chandigarh: [30.7333, 76.7794],
  vadodara: [22.3072, 73.1812],
  coimbatore: [11.0168, 76.9558],
  madurai: [9.9252, 78.1198],
  guwahati: [26.1445, 91.7362],
  bhubaneswar: [20.2961, 85.8245],
  thiruvananthapuram: [8.5241, 76.9366],
  noida: [28.5355, 77.391],
  gurugram: [28.4595, 77.0266],
  thane: [19.2183, 72.9781],
  'navi-mumbai': [19.033, 73.0297],
  mangaluru: [12.9141, 74.856],
  hubballi: [15.3647, 75.124],
  'new-york': [40.7128, -74.006],
  chicago: [41.8781, -87.6298],
  'los-angeles': [34.0522, -118.2437],
  boston: [42.3601, -71.0589],
  miami: [25.7617, -80.1918],
  denver: [39.7392, -104.9903],
  sydney: [-33.8688, 151.2093],
  melbourne: [-37.8136, 144.9631],
  berlin: [52.52, 13.405],
  paris: [48.8566, 2.3522],
  zurich: [47.3769, 8.5417],
  riyadh: [24.7136, 46.6753],
  doha: [25.2854, 51.531],
  osaka: [34.6937, 135.5023],
  vancouver: [49.2827, -123.1207],
};

// Admin-only CSV / JSON bulk import
router.post('/import-csv', async (req: AuthedRequest, res) => {
  try {
    const schema = z.object({
      format: z.enum(['csv', 'json']).default('csv'),
      payload: z.string().min(5, 'Paste or upload CSV or JSON rows.'),
      countryName: z.string().trim().min(2).max(80).default('India'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid import payload.' });
      return;
    }

    const result =
      parsed.data.format === 'json'
        ? parseEngineersJson(parsed.data.payload)
        : parseEngineersCsv(parsed.data.payload);

    if (result.error || result.records.length === 0) {
      res.status(400).json({ error: result.error || 'No valid engineer records found.' });
      return;
    }

    const countryName = parsed.data.countryName;
    const countrySlug = slugify(countryName) || 'india';
    let [country] = await db.select().from(countries).where(eq(countries.slug, countrySlug));
    if (!country) {
      [country] = await db
        .insert(countries)
        .values({
          id: `country-${countrySlug}-${crypto.randomUUID().slice(0, 4)}`,
          name: countryName,
          isoCode: countryName.slice(0, 2).toUpperCase(),
          slug: countrySlug,
        })
        .returning();
    }

    const now = new Date();
    const nextYear = new Date(now.getFullYear() + 2, 5, 30);
    let importedCount = 0;
    const regionCache = new Map<string, typeof regions.$inferSelect>();
    const cityCache = new Map<string, typeof cities.$inferSelect>();

    for (let idx = 0; idx < result.records.length; idx++) {
      const rec = result.records[idx];
      const stateSlug = slugify(rec.State) || 'region';
      const citySlug = slugify(rec.City) || 'city';

      let region = regionCache.get(stateSlug);
      if (!region) {
        [region] = await db
          .select()
          .from(regions)
          .where(and(eq(regions.countryId, country.id), eq(regions.slug, stateSlug)));
        if (!region) {
          [region] = await db
            .insert(regions)
            .values({
              id: `region-${stateSlug}-${crypto.randomUUID().slice(0, 4)}`,
              countryId: country.id,
              name: rec.State,
              slug: stateSlug,
            })
            .returning();
        }
        regionCache.set(stateSlug, region);
      }

      const cityCacheKey = `${region.id}:${citySlug}`;
      let city = cityCache.get(cityCacheKey);
      if (!city) {
        [city] = await db
          .select()
          .from(cities)
          .where(and(eq(cities.regionId, region.id), eq(cities.slug, citySlug)));
        if (!city) {
          const knownCoords = KNOWN_CITY_COORDINATES[citySlug];
          const fallbackLat = country.isoCode === 'IN' ? 20.5937 : 39.8283;
          const fallbackLng = country.isoCode === 'IN' ? 78.9629 : -98.5795;
          city = (
            await db
              .insert(cities)
              .values({
                id: `city-${citySlug}-${crypto.randomUUID().slice(0, 4)}`,
                regionId: region.id,
                name: rec.City,
                slug: citySlug,
                latitude: knownCoords ? knownCoords[0] : fallbackLat,
                longitude: knownCoords ? knownCoords[1] : fallbackLng,
              })
              .returning()
          )[0];
        }
        cityCache.set(cityCacheKey, city);
      }

      const email = rec.Email.toLowerCase();
      let [existingUser] = await db.select().from(users).where(eq(users.email, email));
      const avatar =
        idx % 2 === 0 ? ASSET_IMAGES.portraitMaleSA : ASSET_IMAGES.portraitFemaleSA;

      if (!existingUser) {
        const uid = crypto.randomUUID();
        [existingUser] = await db
          .insert(users)
          .values({
            id: uid,
            uid: `csv_${uid}`,
            email,
            passwordHash: null,
            role: 'ENGINEER',
            fullName: rec.Full_Name,
            phone: rec.Phone,
            avatarUrl: avatar,
            termsAcceptedAt: now,
            emailVerifiedAt: now,
            isDemo: false,
          })
          .returning();
      }

      let [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, existingUser.id));

      const specialty = inferSpecialtyFromText(`${rec.Specialization} ${rec.Notable_Work}`);
      if (!profile) {
        const baseSlug = slugify(rec.Full_Name) || 'engineer';
        const slugCheck = await db
          .select({ id: engineerProfiles.id })
          .from(engineerProfiles)
          .where(eq(engineerProfiles.slug, baseSlug));
        const finalSlug =
          slugCheck.length > 0 ? `${baseSlug}-${rec.Engineer_ID.toLowerCase()}` : baseSlug;

        [profile] = await db
          .insert(engineerProfiles)
          .values({
            id: crypto.randomUUID(),
            userId: existingUser.id,
            slug: finalSlug,
            engineerCode: rec.Engineer_ID,
            headline: `${rec.Specialization} — ${rec.Notable_Work}`,
            bio: `Verified civil engineer specializing in ${rec.Specialization} across ${rec.City}, ${rec.State}.`,
            yearsExperience: rec.Experience_Years,
            specialties: [specialty],
            primaryCityId: city.id,
            publicLatitude: city.latitude,
            publicLongitude: city.longitude,
            licenseNumber: `${rec.Engineer_ID}-${rec.Experience_Years}Y`,
            licenseAuthority: `${rec.State} Engineering Council`,
            licenseRegionId: region.id,
            licenseExpiresAt: nextYear,
            verificationStatus: 'VERIFIED',
            verifiedAt: now,
            isPublished: true,
            score: '0.0',
            scoreYesterday: '0.0',
            isDemo: false,
          })
          .returning();
      } else {
        await db
          .update(engineerProfiles)
          .set({
            engineerCode: rec.Engineer_ID,
            headline: `${rec.Specialization} — ${rec.Notable_Work}`,
            yearsExperience: rec.Experience_Years,
            primaryCityId: city.id,
            publicLatitude: city.latitude,
            publicLongitude: city.longitude,
            verificationStatus: 'VERIFIED',
            isPublished: true,
            updatedAt: now,
          })
          .where(eq(engineerProfiles.id, profile.id));
      }

      const existingProjects = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.engineerId, profile.id), isNull(projects.deletedAt)));

      if (existingProjects.length === 0) {
        const visual = inferModelAndImage(specialty, rec.Notable_Work);
        const projId = crypto.randomUUID();
        await db.insert(projects).values({
          id: projId,
          engineerId: profile.id,
          kind: 'BUILT',
          title: rec.Notable_Work,
          description: `Built engineering delivery in ${rec.City}, ${rec.State} covering ${rec.Specialization}.`,
          projectType: specialty,
          year: now.getFullYear(),
          cityId: city.id,
          model3dType: visual.model3dType,
          approvalStatus: 'APPROVED',
          approvedAt: now,
          flags: [],
          isDemo: false,
        });

        await db.insert(projectPhotos).values({
          id: crypto.randomUUID(),
          projectId: projId,
          storageKey: visual.image,
          width: 1200,
          height: 900,
          dHash: '0000000000000099',
          sortOrder: 0,
        });
      }

      await recalculateEngineerPublishingAndScore(profile.id);
      importedCount += 1;
    }

    await recalculateAllRankings();

    await writeAuditLog({
      actorId: req.authUser!.id,
      action: 'ADMIN_IMPORT_ENGINEERS',
      targetType: 'Directory',
      targetId: country.id,
      details: { count: importedCount, format: parsed.data.format },
    });

    res.json({
      importedCount,
      message: `Imported ${importedCount} engineer profiles into the directory.`,
    });
  } catch (err) {
    console.error('POST /api/admin/import-csv failed:', err);
    res.status(500).json({ error: 'Unable to import engineer records.' });
  }
});

export default router;
