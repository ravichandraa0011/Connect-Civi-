import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { and, count, desc, eq, gte, inArray, isNull, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cities,
  engineerProfiles,
  engineerServiceCities,
  licenseDocuments,
  projectPhotos,
  projects,
  regions,
  users,
} from '../db/schema.ts';
import {
  type AuthedRequest,
  requireAuth,
  requireRole,
  requireVerifiedEmail,
} from '../lib/auth-server.ts';
import { isDuplicatePhotoHash, slugify } from '../lib/domain.ts';
import {
  processAndSaveAvatar,
  processAndSaveProjectPhoto,
  savePrivateLicenseDocument,
} from '../lib/media.ts';
import {
  recalculateAllRankings,
  recalculateEngineerPublishingAndScore,
  writeAuditLog,
} from '../lib/recalculate.ts';
import {
  clientAccountUpdateSchema,
  engineerProfileSchema,
  licenseSubmissionSchema,
  projectSchema,
} from '../lib/validators.ts';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 20,
  },
});

// Upload profile picture (for both customers and engineers)
router.post(
  '/avatar',
  requireAuth,
  upload.single('avatar'),
  async (req: AuthedRequest, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Select a JPG, PNG, or WEBP image.' });
        return;
      }
      const { avatarUrl } = await processAndSaveAvatar(req.file.buffer);
      await db
        .update(users)
        .set({ avatarUrl, updatedAt: new Date() })
        .where(eq(users.id, req.authUser!.id));
      res.json({ avatarUrl, message: 'Profile picture updated.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload profile picture.';
      res.status(400).json({ error: msg });
    }
  }
);

// Client account routes
router.patch(
  '/client',
  requireAuth,
  requireRole('CLIENT'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = clientAccountUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid account data.' });
        return;
      }

      const updateValues: Record<string, unknown> = {
        fullName: parsed.data.fullName,
        phone: parsed.data.phone ?? null,
        updatedAt: new Date(),
      };
      if (parsed.data.avatarUrl !== undefined) {
        updateValues.avatarUrl = parsed.data.avatarUrl;
      }

      const [updated] = await db
        .update(users)
        .set(updateValues)
        .where(eq(users.id, req.authUser!.id))
        .returning();

      res.json({
        user: {
          id: updated.id,
          email: updated.email,
          role: updated.role,
          fullName: updated.fullName,
          phone: updated.phone,
          avatarUrl: updated.avatarUrl,
          emailVerified: updated.emailVerifiedAt !== null,
        },
      });
    } catch (err) {
      console.error('PATCH /api/account/client failed:', err);
      res.status(500).json({ error: 'Unable to update account.' });
    }
  }
);

router.delete(
  '/client',
  requireAuth,
  requireRole('CLIENT'),
  async (req: AuthedRequest, res) => {
    try {
      const now = new Date();
      await db
        .update(users)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(users.id, req.authUser!.id));

      await writeAuditLog({
        actorId: req.authUser!.id,
        action: 'CLIENT_DELETE_ACCOUNT',
        targetType: 'User',
        targetId: req.authUser!.id,
      });

      res.json({ message: 'Account deleted.' });
    } catch (err) {
      console.error('DELETE /api/account/client failed:', err);
      res.status(500).json({ error: 'Unable to delete account.' });
    }
  }
);

// Engineer profile routes
router.get(
  '/engineer/profile',
  requireAuth,
  requireRole('ENGINEER'),
  async (req: AuthedRequest, res) => {
    try {
      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));

      const serviceCities = profile
        ? await db
            .select({ cityId: engineerServiceCities.cityId })
            .from(engineerServiceCities)
            .where(eq(engineerServiceCities.engineerId, profile.id))
        : [];

      const allCities = await db
        .select({
          id: cities.id,
          name: cities.name,
          regionName: regions.name,
        })
        .from(cities)
        .innerJoin(regions, eq(cities.regionId, regions.id));

      res.json({
        fullName: req.authUser!.fullName,
        profile: profile
          ? {
              ...profile,
              score: Number(profile.score),
              serviceCityIds: serviceCities.map((s) => s.cityId),
            }
          : null,
        cities: allCities,
      });
    } catch (err) {
      console.error('GET /api/account/engineer/profile failed:', err);
      res.status(500).json({ error: 'Unable to load engineer profile.' });
    }
  }
);

router.put(
  '/engineer/profile',
  requireAuth,
  requireRole('ENGINEER'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = engineerProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
        return;
      }

      const [primaryCity] = await db
        .select()
        .from(cities)
        .where(eq(cities.id, parsed.data.primaryCityId));
      if (!primaryCity) {
        res.status(400).json({ error: 'Selected primary city was not found.' });
        return;
      }

      const now = new Date();
      const userPatch: Record<string, unknown> = {
        fullName: parsed.data.fullName,
        updatedAt: now,
      };
      if (parsed.data.avatarUrl !== undefined) {
        userPatch.avatarUrl = parsed.data.avatarUrl;
      }
      await db
        .update(users)
        .set(userPatch)
        .where(eq(users.id, req.authUser!.id));

      let [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));

      if (!profile) {
        const id = crypto.randomUUID();
        const slug = `${slugify(parsed.data.fullName) || 'engineer'}-${id.slice(0, 6)}`;
        [profile] = await db
          .insert(engineerProfiles)
          .values({
            id,
            userId: req.authUser!.id,
            slug,
            headline: parsed.data.headline,
            bio: parsed.data.bio ?? null,
            yearsExperience: parsed.data.yearsExperience,
            specialties: parsed.data.specialties,
            primaryCityId: primaryCity.id,
            publicLatitude: primaryCity.latitude,
            publicLongitude: primaryCity.longitude,
            verificationStatus: 'NOT_SUBMITTED',
            isPublished: false,
          })
          .returning();
      } else {
        [profile] = await db
          .update(engineerProfiles)
          .set({
            headline: parsed.data.headline,
            bio: parsed.data.bio ?? null,
            yearsExperience: parsed.data.yearsExperience,
            specialties: parsed.data.specialties,
            primaryCityId: primaryCity.id,
            publicLatitude: primaryCity.latitude,
            publicLongitude: primaryCity.longitude,
            updatedAt: now,
          })
          .where(eq(engineerProfiles.id, profile.id))
          .returning();
      }

      await db
        .delete(engineerServiceCities)
        .where(eq(engineerServiceCities.engineerId, profile.id));

      const uniqueServiceCities = Array.from(
        new Set(parsed.data.serviceCityIds.filter((id) => id !== primaryCity.id))
      );
      for (const cityId of uniqueServiceCities) {
        await db
          .insert(engineerServiceCities)
          .values({ engineerId: profile.id, cityId })
          .onConflictDoNothing();
      }

      await recalculateEngineerPublishingAndScore(profile.id);
      await recalculateAllRankings();

      res.json({ message: 'Profile saved.', slug: profile.slug });
    } catch (err) {
      console.error('PUT /api/account/engineer/profile failed:', err);
      res.status(500).json({ error: 'Unable to save engineer profile.' });
    }
  }
);

// Engineer license verification routes
router.get(
  '/engineer/verification',
  requireAuth,
  requireRole('ENGINEER'),
  async (req: AuthedRequest, res) => {
    try {
      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));

      const allRegions = await db.select().from(regions);
      const docs = profile
        ? await db
            .select({
              id: licenseDocuments.id,
              originalFileName: licenseDocuments.originalFileName,
              mimeType: licenseDocuments.mimeType,
              sizeBytes: licenseDocuments.sizeBytes,
              uploadedAt: licenseDocuments.uploadedAt,
            })
            .from(licenseDocuments)
            .where(eq(licenseDocuments.engineerId, profile.id))
            .orderBy(desc(licenseDocuments.uploadedAt))
        : [];

      res.json({
        profile: profile
          ? {
              verificationStatus: profile.verificationStatus,
              verificationRejectReason: profile.verificationRejectReason,
              licenseNumber: profile.licenseNumber,
              licenseAuthority: profile.licenseAuthority,
              licenseRegionId: profile.licenseRegionId,
              licenseExpiresAt: profile.licenseExpiresAt,
              verifiedAt: profile.verifiedAt,
            }
          : null,
        documents: docs,
        regions: allRegions,
      });
    } catch (err) {
      console.error('GET /api/account/engineer/verification failed:', err);
      res.status(500).json({ error: 'Unable to load license verification status.' });
    }
  }
);

router.post(
  '/engineer/verification',
  requireAuth,
  requireRole('ENGINEER'),
  requireVerifiedEmail,
  upload.single('licenseFile'),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = licenseSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid license details.' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'Upload a PDF, JPG, or PNG license file.' });
        return;
      }

      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));

      if (!profile) {
        res.status(400).json({ error: 'Complete your engineer profile before submitting a license.' });
        return;
      }

      const [duplicateLicense] = await db
        .select({ id: engineerProfiles.id })
        .from(engineerProfiles)
        .where(
          and(
            eq(engineerProfiles.licenseNumber, parsed.data.licenseNumber),
            ne(engineerProfiles.id, profile.id)
          )
        );

      if (duplicateLicense) {
        res.status(409).json({ error: 'This license number is already registered.' });
        return;
      }

      const savedDoc = await savePrivateLicenseDocument(
        req.file.buffer,
        req.file.originalname
      );

      const now = new Date();
      await db.insert(licenseDocuments).values({
        id: crypto.randomUUID(),
        engineerId: profile.id,
        storageKey: savedDoc.storageKey,
        mimeType: savedDoc.mimeType,
        originalFileName: req.file.originalname.slice(0, 120),
        sizeBytes: savedDoc.sizeBytes,
        uploadedAt: now,
      });

      await db
        .update(engineerProfiles)
        .set({
          licenseNumber: parsed.data.licenseNumber,
          licenseAuthority: parsed.data.licenseAuthority,
          licenseRegionId: parsed.data.licenseRegionId,
          licenseExpiresAt: new Date(parsed.data.licenseExpiresAt),
          verificationStatus: 'PENDING',
          verificationRejectReason: null,
          updatedAt: now,
        })
        .where(eq(engineerProfiles.id, profile.id));

      await recalculateEngineerPublishingAndScore(profile.id);
      await recalculateAllRankings();

      await writeAuditLog({
        actorId: req.authUser!.id,
        action: 'LICENSE_SUBMITTED',
        targetType: 'EngineerProfile',
        targetId: profile.id,
      });

      res.json({ message: 'License submitted for review.' });
    } catch (err) {
      console.error('POST /api/account/engineer/verification failed:', err);
      const msg = err instanceof Error ? err.message : 'Unable to submit license.';
      res.status(400).json({ error: msg });
    }
  }
);

// Engineer projects CRUD
router.get(
  '/engineer/projects',
  requireAuth,
  requireRole('ENGINEER'),
  async (req: AuthedRequest, res) => {
    try {
      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));

      if (!profile) {
        res.json({ projects: [], availableCities: [] });
        return;
      }

      const serviceCityRows = await db
        .select({ cityId: engineerServiceCities.cityId })
        .from(engineerServiceCities)
        .where(eq(engineerServiceCities.engineerId, profile.id));

      const allowedCityIds = Array.from(
        new Set([profile.primaryCityId, ...serviceCityRows.map((s) => s.cityId)])
      );
      const allCities = await db.select().from(cities);
      const availableCities = allCities.filter((c) => allowedCityIds.includes(c.id));

      const list = await db
        .select({
          id: projects.id,
          kind: projects.kind,
          title: projects.title,
          description: projects.description,
          projectType: projects.projectType,
          year: projects.year,
          cityId: projects.cityId,
          cityName: cities.name,
          model3dType: projects.model3dType,
          approvalStatus: projects.approvalStatus,
          rejectReason: projects.rejectReason,
          flags: projects.flags,
          createdAt: projects.createdAt,
        })
        .from(projects)
        .innerJoin(cities, eq(projects.cityId, cities.id))
        .where(and(eq(projects.engineerId, profile.id), isNull(projects.deletedAt)))
        .orderBy(desc(projects.createdAt));

      const projectIds = list.map((p) => p.id);
      const allPhotos =
        projectIds.length > 0
          ? await db
              .select()
              .from(projectPhotos)
              .where(inArray(projectPhotos.projectId, projectIds))
          : [];
      const photosByProject = new Map<string, typeof allPhotos>();
      for (const ph of allPhotos) {
        const arr = photosByProject.get(ph.projectId) ?? [];
        arr.push(ph);
        photosByProject.set(ph.projectId, arr);
      }
      const result = list.map((p) => ({ ...p, photos: photosByProject.get(p.id) ?? [] }));

      res.json({
        projects: result,
        availableCities,
        isPublished: profile.isPublished,
        verificationStatus: profile.verificationStatus,
      });
    } catch (err) {
      console.error('GET /api/account/engineer/projects failed:', err);
      res.status(500).json({ error: 'Unable to load projects.' });
    }
  }
);

router.post(
  '/engineer/projects',
  requireAuth,
  requireRole('ENGINEER'),
  requireVerifiedEmail,
  upload.array('photos', 20),
  async (req: AuthedRequest, res) => {
    try {
      const parsed = projectSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data.' });
        return;
      }

      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length < 1 || files.length > 20) {
        res.status(400).json({ error: 'Upload between 1 and 20 photos.' });
        return;
      }

      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));

      if (!profile) {
        res.status(400).json({ error: 'Save your engineer profile before uploading a project.' });
        return;
      }

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [serviceCityRows, samplePlanAgg, todaysProjectAgg, todaysPhotoAgg] =
        await Promise.all([
          db
            .select({ cityId: engineerServiceCities.cityId })
            .from(engineerServiceCities)
            .where(eq(engineerServiceCities.engineerId, profile.id)),
          parsed.data.kind === 'SAMPLE_PLAN'
            ? db
                .select({ value: count() })
                .from(projects)
                .where(
                  and(
                    eq(projects.engineerId, profile.id),
                    eq(projects.kind, 'SAMPLE_PLAN'),
                    isNull(projects.deletedAt)
                  )
                )
            : Promise.resolve([{ value: 0 }]),
          db
            .select({ value: count() })
            .from(projects)
            .where(and(eq(projects.engineerId, profile.id), gte(projects.createdAt, startOfDay))),
          db
            .select({ value: count() })
            .from(projectPhotos)
            .innerJoin(projects, eq(projectPhotos.projectId, projects.id))
            .where(and(eq(projects.engineerId, profile.id), gte(projectPhotos.createdAt, startOfDay))),
        ]);

      // Check city belongs to primary or service cities
      const allowedCityIds = new Set([
        profile.primaryCityId,
        ...serviceCityRows.map((s) => s.cityId),
      ]);
      if (!allowedCityIds.has(parsed.data.cityId)) {
        res.status(400).json({ error: 'Choose your primary city or one of your service cities.' });
        return;
      }

      // Check 5 SAMPLE_PLAN limit
      if (parsed.data.kind === 'SAMPLE_PLAN' && Number(samplePlanAgg[0]?.value ?? 0) >= 5) {
        res.status(400).json({
          error: 'You have reached the maximum of 5 sample plan projects. Remove one or upload a built project.',
        });
        return;
      }

      // Check daily limits: 20 projects/day, 100 photos/day
      if (Number(todaysProjectAgg[0]?.value ?? 0) >= 20) {
        res.status(429).json({ error: 'Daily limit of 20 new projects reached. Try again tomorrow.' });
        return;
      }

      if (Number(todaysPhotoAgg[0]?.value ?? 0) + files.length > 100) {
        res.status(429).json({ error: 'Daily limit of 100 new photos reached. Try again tomorrow.' });
        return;
      }

      // Process photos with sharp and check dHash duplicates
      const existingHashes = await db
        .select({ dHash: projectPhotos.dHash })
        .from(projectPhotos);

      const processedPhotos: Array<{
        storageKey: string;
        width: number;
        height: number;
        dHash: string;
      }> = [];
      let hasDuplicatePhoto = false;

      for (const file of files) {
        const processed = await processAndSaveProjectPhoto(file.buffer);
        for (const existing of existingHashes) {
          if (isDuplicatePhotoHash(processed.dHash, existing.dHash)) {
            hasDuplicatePhoto = true;
            break;
          }
        }
        processedPhotos.push(processed);
      }

      const projectId = crypto.randomUUID();
      await db.insert(projects).values({
        id: projectId,
        engineerId: profile.id,
        kind: parsed.data.kind,
        title: parsed.data.title,
        description: parsed.data.description,
        projectType: parsed.data.projectType,
        year: parsed.data.year,
        cityId: parsed.data.cityId,
        model3dType: parsed.data.model3dType ?? null,
        approvalStatus: 'PENDING',
        flags: hasDuplicatePhoto ? ['DUPLICATE_PHOTO'] : [],
        isDemo: false,
      });

      for (let i = 0; i < processedPhotos.length; i++) {
        const photo = processedPhotos[i];
        await db.insert(projectPhotos).values({
          id: crypto.randomUUID(),
          projectId,
          storageKey: photo.storageKey,
          width: photo.width,
          height: photo.height,
          dHash: photo.dHash,
          sortOrder: i,
        });
      }

      await writeAuditLog({
        actorId: req.authUser!.id,
        action: 'PROJECT_SUBMITTED',
        targetType: 'Project',
        targetId: projectId,
        details: { duplicateFlag: hasDuplicatePhoto },
      });

      res.status(201).json({
        id: projectId,
        message: 'Project submitted for moderation.',
      });
    } catch (err) {
      console.error('POST /api/account/engineer/projects failed:', err);
      const msg = err instanceof Error ? err.message : 'Unable to upload project.';
      res.status(400).json({ error: msg });
    }
  }
);

router.put(
  '/engineer/projects/:projectId',
  requireAuth,
  requireRole('ENGINEER'),
  requireVerifiedEmail,
  async (req: AuthedRequest, res) => {
    try {
      const parsed = projectSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data.' });
        return;
      }

      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));
      if (!profile) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(projects)
        .where(
          and(
            eq(projects.id, req.params.projectId),
            eq(projects.engineerId, profile.id),
            isNull(projects.deletedAt)
          )
        );
      if (!existing) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const serviceCityRows = await db
        .select({ cityId: engineerServiceCities.cityId })
        .from(engineerServiceCities)
        .where(eq(engineerServiceCities.engineerId, profile.id));
      const allowedCityIds = new Set([
        profile.primaryCityId,
        ...serviceCityRows.map((s) => s.cityId),
      ]);
      if (!allowedCityIds.has(parsed.data.cityId)) {
        res.status(400).json({ error: 'Choose your primary city or one of your service cities.' });
        return;
      }

      if (parsed.data.kind === 'SAMPLE_PLAN' && existing.kind !== 'SAMPLE_PLAN') {
        const samplePlans = await db
          .select({ id: projects.id })
          .from(projects)
          .where(
            and(
              eq(projects.engineerId, profile.id),
              eq(projects.kind, 'SAMPLE_PLAN'),
              isNull(projects.deletedAt)
            )
          );
        if (samplePlans.length >= 5) {
          res.status(400).json({
            error: 'You have reached the maximum of 5 sample plan projects. Remove one before converting this post.',
          });
          return;
        }
      }

      await db
        .update(projects)
        .set({
          kind: parsed.data.kind,
          title: parsed.data.title,
          description: parsed.data.description,
          projectType: parsed.data.projectType,
          year: parsed.data.year,
          cityId: parsed.data.cityId,
          model3dType: parsed.data.model3dType ?? null,
          approvalStatus: 'PENDING',
          rejectReason: null,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, existing.id));

      await recalculateEngineerPublishingAndScore(profile.id);
      await recalculateAllRankings();

      res.json({ message: 'Project updated and resubmitted for review.' });
    } catch (err) {
      console.error('PUT /api/account/engineer/projects/:projectId failed:', err);
      res.status(500).json({ error: 'Unable to update project.' });
    }
  }
);

router.delete(
  '/engineer/projects/:projectId',
  requireAuth,
  requireRole('ENGINEER'),
  async (req: AuthedRequest, res) => {
    try {
      const [profile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser!.id));
      if (!profile) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(projects)
        .where(
          and(
            eq(projects.id, req.params.projectId),
            eq(projects.engineerId, profile.id),
            isNull(projects.deletedAt)
          )
        );
      if (!existing) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      await db
        .update(projects)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(projects.id, existing.id));

      await recalculateEngineerPublishingAndScore(profile.id);
      await recalculateAllRankings();

      res.json({ message: 'Project deleted.' });
    } catch (err) {
      console.error('DELETE /api/account/engineer/projects/:projectId failed:', err);
      res.status(500).json({ error: 'Unable to delete project.' });
    }
  }
);

export default router;
