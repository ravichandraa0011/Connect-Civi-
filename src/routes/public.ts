import crypto from 'node:crypto';
import express from 'express';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cities,
  countries,
  engineerProfiles,
  engineerServiceCities,
  geocodeCache,
  hireRequests,
  projectPhotos,
  projects,
  regions,
  reviewReplies,
  reviews,
  users,
} from '../db/schema.ts';
import { type AuthedRequest, optionalAuth, requireAuth, requireRole } from '../lib/auth-server.ts';
import { normalizeGeocodeQuery } from '../lib/domain.ts';
import {
  PUBLIC_AVATAR_STORAGE_DIR,
  PUBLIC_PROJECT_STORAGE_DIR,
  resolveSafeStoragePath,
} from '../lib/media.ts';
import {
  recalculateAllRankings,
  recalculateEngineerPublishingAndScore,
  registerDirectoryCacheInvalidator,
} from '../lib/recalculate.ts';
import { validateReviewDraft } from '../lib/reviews.ts';
import { ensureDemoDataSeeded } from '../lib/seed.ts';

const router = express.Router();

let lastNominatimCallMs = 0;

const DIRECTORY_CACHE_TTL_MS = 30_000;

async function loadDirectoryData() {
  await ensureDemoDataSeeded();

  const [
    allCountries,
    allRegions,
    allCities,
    publishedRows,
    reviewStatsRows,
    allApprovedProjects,
    serviceCityRows,
  ] = await Promise.all([
    db.select().from(countries).orderBy(asc(countries.name)),
    db.select().from(regions).orderBy(asc(regions.name)),
    db.select().from(cities).orderBy(asc(cities.name)),
    db
      .select({
        id: engineerProfiles.id,
        userId: engineerProfiles.userId,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        slug: engineerProfiles.slug,
        engineerCode: engineerProfiles.engineerCode,
        headline: engineerProfiles.headline,
        bio: engineerProfiles.bio,
        yearsExperience: engineerProfiles.yearsExperience,
        specialties: engineerProfiles.specialties,
        primaryCityId: engineerProfiles.primaryCityId,
        publicLatitude: engineerProfiles.publicLatitude,
        publicLongitude: engineerProfiles.publicLongitude,
        verificationStatus: engineerProfiles.verificationStatus,
        score: engineerProfiles.score,
        scoreYesterday: engineerProfiles.scoreYesterday,
        rankCity: engineerProfiles.rankCity,
        rankRegion: engineerProfiles.rankRegion,
        rankCountry: engineerProfiles.rankCountry,
        rankWorld: engineerProfiles.rankWorld,
        cityName: cities.name,
        citySlug: cities.slug,
        regionId: regions.id,
        regionName: regions.name,
        regionSlug: regions.slug,
        countryId: countries.id,
        countryName: countries.name,
        countrySlug: countries.slug,
        countryIso: countries.isoCode,
      })
      .from(engineerProfiles)
      .innerJoin(users, eq(engineerProfiles.userId, users.id))
      .innerJoin(cities, eq(engineerProfiles.primaryCityId, cities.id))
      .innerJoin(regions, eq(cities.regionId, regions.id))
      .innerJoin(countries, eq(regions.countryId, countries.id))
      .where(and(eq(engineerProfiles.isPublished, true), isNull(users.deletedAt)))
      .orderBy(desc(engineerProfiles.score), asc(users.fullName)),
    db
      .select({
        engineerId: reviews.engineerId,
        cnt: count(),
        sum: sql<number>`coalesce(sum(${reviews.rating}), 0)`,
      })
      .from(reviews)
      .where(eq(reviews.visibility, 'VISIBLE'))
      .groupBy(reviews.engineerId),
    db
      .select({
        id: projects.id,
        engineerId: projects.engineerId,
        kind: projects.kind,
        title: projects.title,
        model3dType: projects.model3dType,
      })
      .from(projects)
      .where(and(eq(projects.approvalStatus, 'APPROVED'), isNull(projects.deletedAt)))
      .orderBy(desc(projects.year), desc(projects.createdAt)),
    db.select().from(engineerServiceCities),
  ]);

  const reviewStats = new Map<string, { count: number; sum: number }>();
  for (const r of reviewStatsRows) {
    reviewStats.set(r.engineerId, { count: Number(r.cnt), sum: Number(r.sum) });
  }

  const approvedProjectIds = allApprovedProjects.map((p) => p.id);
  const firstPhotoRows =
    approvedProjectIds.length > 0
      ? await db
          .selectDistinctOn([projectPhotos.projectId], {
            projectId: projectPhotos.projectId,
            storageKey: projectPhotos.storageKey,
          })
          .from(projectPhotos)
          .where(
            and(
              inArray(projectPhotos.projectId, approvedProjectIds),
              ne(projectPhotos.storageKey, '')
            )
          )
          .orderBy(projectPhotos.projectId, asc(projectPhotos.sortOrder))
      : [];

  const firstPhotoByProject = new Map<string, string>();
  for (const ph of firstPhotoRows) {
    firstPhotoByProject.set(ph.projectId, ph.storageKey);
  }

  const projectCounts = new Map<string, number>();
  const builtCounts = new Map<string, number>();
  const primaryProjectId = new Map<string, string>();
  const primaryProjectTitle = new Map<string, string>();
  const primaryModel3d = new Map<string, string | null>();
  const coverPhotoKey = new Map<string, string | null>();
  for (const p of allApprovedProjects) {
    projectCounts.set(p.engineerId, (projectCounts.get(p.engineerId) ?? 0) + 1);
    if (p.kind === 'BUILT') {
      builtCounts.set(p.engineerId, (builtCounts.get(p.engineerId) ?? 0) + 1);
    }
    const pPhoto = firstPhotoByProject.get(p.id) ?? null;
    if (!primaryProjectId.has(p.engineerId)) {
      primaryProjectId.set(p.engineerId, p.id);
      primaryProjectTitle.set(p.engineerId, p.title);
      primaryModel3d.set(p.engineerId, p.model3dType);
      coverPhotoKey.set(p.engineerId, pPhoto);
    } else if (!coverPhotoKey.get(p.engineerId) && pPhoto) {
      coverPhotoKey.set(p.engineerId, pPhoto);
    }
  }

  const serviceCitiesMap = new Map<string, string[]>();
  for (const sc of serviceCityRows) {
    const arr = serviceCitiesMap.get(sc.engineerId) ?? [];
    arr.push(sc.cityId);
    serviceCitiesMap.set(sc.engineerId, arr);
  }

  const searchByEngineerId = new Map<string, { haystack: string; codeAlpha: string }>();

  const engineers = publishedRows.map((row) => {
    const stats = reviewStats.get(row.id) ?? { count: 0, sum: 0 };
    const avgRating = stats.count > 0 ? Math.round((stats.sum / stats.count) * 10) / 10 : null;
    const rawKey = coverPhotoKey.get(row.id) ?? null;
    const coverPhotoUrl = rawKey
      ? rawKey.startsWith('/') ||
        rawKey.startsWith('http://') ||
        rawKey.startsWith('https://') ||
        rawKey.startsWith('data:')
        ? rawKey
        : `/api/media/projects/${rawKey}`
      : null;
    const notableWork = primaryProjectTitle.get(row.id) ?? row.headline;
    const code = (row.engineerCode || '').toLowerCase();
    const codeAlpha = code.replace(/[^a-z0-9]/g, '');
    searchByEngineerId.set(row.id, {
      codeAlpha,
      haystack: `${row.fullName} ${code} ${codeAlpha} ${row.headline} ${notableWork} ${row.cityName} ${row.regionName} ${row.countryName} ${row.specialties.join(' ')}`.toLowerCase(),
    });
    return {
      ...row,
      score: Number(row.score),
      scoreYesterday: Number(row.scoreYesterday),
      reviewCount: stats.count,
      averageRating: avgRating,
      projectCount: projectCounts.get(row.id) ?? 0,
      builtCount: builtCounts.get(row.id) ?? 0,
      notableWork,
      has3dModel: Boolean(primaryModel3d.get(row.id)),
      primaryProjectId: primaryProjectId.get(row.id) ?? null,
      primaryModel3dType: primaryModel3d.get(row.id) ?? null,
      coverPhotoUrl,
      serviceCityIds: serviceCitiesMap.get(row.id) ?? [row.primaryCityId],
    };
  });

  return {
    countries: allCountries,
    regions: allRegions,
    cities: allCities,
    engineers,
    searchByEngineerId,
  };
}

type DirectoryData = Awaited<ReturnType<typeof loadDirectoryData>>;
let directoryCache: { data: DirectoryData; expiresAt: number } | null = null;
let directoryInFlight: Promise<DirectoryData> | null = null;
let directoryCacheVersion = 0;

export function invalidateDirectoryCache(): void {
  directoryCacheVersion += 1;
  directoryCache = null;
  directoryInFlight = null;
}

registerDirectoryCacheInvalidator(invalidateDirectoryCache);

async function buildDirectoryData(): Promise<DirectoryData> {
  const now = Date.now();
  if (directoryCache && directoryCache.expiresAt > now) {
    return directoryCache.data;
  }
  if (directoryInFlight) {
    return directoryInFlight;
  }

  const versionAtStart = directoryCacheVersion;
  const promise = loadDirectoryData()
    .then((data) => {
      if (directoryCacheVersion === versionAtStart) {
        directoryCache = { data, expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS };
      }
      return data;
    })
    .finally(() => {
      if (directoryInFlight === promise) {
        directoryInFlight = null;
      }
    });

  directoryInFlight = promise;
  return promise;
}

router.get('/maps-config', (_req, res) => {
  const rawKey = (
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
  const apiKey = /^(?:MY_|YOUR_|PLACEHOLDER|REPLACE)/i.test(rawKey) ? '' : rawKey;
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.json({ apiKey });
});

router.get('/locations', async (_req, res) => {
  try {
    const { countries: cList, regions: rList, cities: cityList, engineers } =
      await buildDirectoryData();

    const cityCounts = new Map<string, number>();
    const regionCounts = new Map<string, number>();
    const countryCounts = new Map<string, number>();

    for (const eng of engineers) {
      cityCounts.set(eng.primaryCityId, (cityCounts.get(eng.primaryCityId) ?? 0) + 1);
      regionCounts.set(eng.regionId, (regionCounts.get(eng.regionId) ?? 0) + 1);
      countryCounts.set(eng.countryId, (countryCounts.get(eng.countryId) ?? 0) + 1);
    }

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    res.json({
      countries: cList.map((c) => ({ ...c, engineerCount: countryCounts.get(c.id) ?? 0 })),
      regions: rList.map((r) => ({ ...r, engineerCount: regionCounts.get(r.id) ?? 0 })),
      cities: cityList.map((city) => ({ ...city, engineerCount: cityCounts.get(city.id) ?? 0 })),
    });
  } catch (err) {
    console.error('GET /api/locations failed:', err);
    res.status(500).json({ error: 'Unable to load locations.' });
  }
});

router.get('/home', async (_req, res) => {
  try {
    const { countries: cList, regions: rList, cities: cityList, engineers } =
      await buildDirectoryData();
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    res.json({
      countries: cList,
      regions: rList,
      cities: cityList,
      topFive: engineers.slice(0, 5),
      featuredEngineers: engineers,
      totalEngineers: engineers.length,
    });
  } catch (err) {
    console.error('GET /api/home failed:', err);
    res.status(500).json({ error: 'Unable to load directory overview.' });
  }
});

router.get('/browse', async (req, res) => {
  try {
    const countrySlug = typeof req.query.country === 'string' ? req.query.country : undefined;
    const regionSlug = typeof req.query.region === 'string' ? req.query.region : undefined;
    const citySlug = typeof req.query.city === 'string' ? req.query.city : undefined;
    const specialty = typeof req.query.specialty === 'string' ? req.query.specialty : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : undefined;

    const {
      countries: cList,
      regions: rList,
      cities: cityList,
      engineers,
      searchByEngineerId,
    } = await buildDirectoryData();

    const matchedCity = citySlug
      ? cityList.find(
          (c) =>
            c.slug === citySlug &&
            rList.some((r) => r.id === c.regionId && (!regionSlug || r.slug === regionSlug))
        ) ?? null
      : null;

    const queryTerms = q ? q.split(/\s+/).filter(Boolean) : [];

    const filteredEngineers = engineers.filter((eng) => {
      if (countrySlug && eng.countrySlug !== countrySlug) return false;
      if (regionSlug && eng.regionSlug !== regionSlug) return false;
      if (citySlug) {
        if (!matchedCity) return false;
        if (eng.primaryCityId !== matchedCity.id && !eng.serviceCityIds.includes(matchedCity.id)) {
          return false;
        }
      }
      if (specialty && !eng.specialties.includes(specialty)) return false;
      if (queryTerms.length > 0) {
        const entry = searchByEngineerId.get(eng.id);
        const hay = entry?.haystack ?? '';
        const codeAlpha = entry?.codeAlpha ?? '';
        const matches = queryTerms.every((term) => {
          const termAlpha = term.replace(/[^a-z0-9]/g, '');
          return hay.includes(term) || (termAlpha.length > 1 && codeAlpha.includes(termAlpha));
        });
        if (!matches) return false;
      }
      return true;
    });

    const countryCounts = new Map<string, number>();
    const regionCounts = new Map<string, number>();
    const cityCounts = new Map<string, number>();

    for (const eng of engineers) {
      countryCounts.set(eng.countryId, (countryCounts.get(eng.countryId) ?? 0) + 1);
      regionCounts.set(eng.regionId, (regionCounts.get(eng.regionId) ?? 0) + 1);
      cityCounts.set(eng.primaryCityId, (cityCounts.get(eng.primaryCityId) ?? 0) + 1);
    }

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    res.json({
      countries: cList.map((c) => ({ ...c, engineerCount: countryCounts.get(c.id) ?? 0 })),
      regions: rList.map((r) => ({ ...r, engineerCount: regionCounts.get(r.id) ?? 0 })),
      cities: cityList.map((city) => ({ ...city, engineerCount: cityCounts.get(city.id) ?? 0 })),
      engineers: filteredEngineers,
    });
  } catch (err) {
    console.error('GET /api/browse failed:', err);
    res.status(500).json({ error: 'Unable to load directory listing.' });
  }
});

router.get('/rankings', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const scope =
      req.query.scope === 'city' ||
      req.query.scope === 'region' ||
      req.query.scope === 'country' ||
      req.query.scope === 'world'
        ? req.query.scope
        : 'world';
    const filterId = typeof req.query.id === 'string' ? req.query.id : '';

    const { countries: cList, regions: rList, cities: cityList, engineers } =
      await buildDirectoryData();

    let scoped = engineers;
    let activeFilterId = filterId;
    if (scope === 'city' && filterId) {
      scoped = engineers.filter((e) => e.primaryCityId === filterId);
    } else if (scope === 'city' && cityList.length > 0) {
      activeFilterId = cityList[0].id;
      scoped = engineers.filter((e) => e.primaryCityId === activeFilterId);
    } else if (scope === 'region' && filterId) {
      scoped = engineers.filter((e) => e.regionId === filterId);
    } else if (scope === 'region' && rList.length > 0) {
      activeFilterId = rList[0].id;
      scoped = engineers.filter((e) => e.regionId === activeFilterId);
    } else if (scope === 'country' && filterId) {
      scoped = engineers.filter((e) => e.countryId === filterId);
    } else if (scope === 'country' && cList.length > 0) {
      activeFilterId = cList[0].id;
      scoped = engineers.filter((e) => e.countryId === activeFilterId);
    } else {
      activeFilterId = '';
    }

    let ownRank: {
      rank: number | null;
      score: number;
      fullName: string;
      slug: string;
    } | null = null;

    if (req.authUser?.role === 'ENGINEER') {
      const [myProfile] = await db
        .select()
        .from(engineerProfiles)
        .where(eq(engineerProfiles.userId, req.authUser.id));
      if (myProfile) {
        const rankValue =
          scope === 'city'
            ? myProfile.rankCity
            : scope === 'region'
              ? myProfile.rankRegion
              : scope === 'country'
                ? myProfile.rankCountry
                : myProfile.rankWorld;
        ownRank = {
          rank: rankValue,
          score: Number(myProfile.score),
          fullName: req.authUser.fullName,
          slug: myProfile.slug,
        };
      }
    }

    res.setHeader(
      'Cache-Control',
      req.authUser ? 'private, no-cache' : 'public, max-age=30, stale-while-revalidate=60'
    );
    res.json({
      scope,
      activeFilterId,
      topFive: scoped.slice(0, 5),
      countries: cList,
      regions: rList,
      cities: cityList,
      ownRank,
    });
  } catch (err) {
    console.error('GET /api/rankings failed:', err);
    res.status(500).json({ error: 'Unable to load rankings.' });
  }
});

router.get('/engineers/:slug', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    await ensureDemoDataSeeded();
    const { slug } = req.params;

    const [row] = await db
      .select({
        id: engineerProfiles.id,
        userId: engineerProfiles.userId,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        slug: engineerProfiles.slug,
        engineerCode: engineerProfiles.engineerCode,
        headline: engineerProfiles.headline,
        bio: engineerProfiles.bio,
        yearsExperience: engineerProfiles.yearsExperience,
        specialties: engineerProfiles.specialties,
        primaryCityId: engineerProfiles.primaryCityId,
        publicLatitude: engineerProfiles.publicLatitude,
        publicLongitude: engineerProfiles.publicLongitude,
        licenseNumber: engineerProfiles.licenseNumber,
        licenseAuthority: engineerProfiles.licenseAuthority,
        licenseExpiresAt: engineerProfiles.licenseExpiresAt,
        verificationStatus: engineerProfiles.verificationStatus,
        verifiedAt: engineerProfiles.verifiedAt,
        isPublished: engineerProfiles.isPublished,
        score: engineerProfiles.score,
        rankCity: engineerProfiles.rankCity,
        rankRegion: engineerProfiles.rankRegion,
        rankCountry: engineerProfiles.rankCountry,
        rankWorld: engineerProfiles.rankWorld,
        cityName: cities.name,
        citySlug: cities.slug,
        regionName: regions.name,
        regionSlug: regions.slug,
        countryName: countries.name,
        countrySlug: countries.slug,
      })
      .from(engineerProfiles)
      .innerJoin(users, eq(engineerProfiles.userId, users.id))
      .innerJoin(cities, eq(engineerProfiles.primaryCityId, cities.id))
      .innerJoin(regions, eq(cities.regionId, regions.id))
      .innerJoin(countries, eq(regions.countryId, countries.id))
      .where(and(eq(engineerProfiles.slug, slug), isNull(users.deletedAt)));

    if (!row || !row.isPublished) {
      res.status(404).json({ error: 'Engineer profile not found.' });
      return;
    }

    const [serviceRows, projectRows, reviewRows, completedAgg] = await Promise.all([
      db
        .select({ id: cities.id, name: cities.name, slug: cities.slug })
        .from(engineerServiceCities)
        .innerJoin(cities, eq(engineerServiceCities.cityId, cities.id))
        .where(eq(engineerServiceCities.engineerId, row.id)),
      db
        .select({
          id: projects.id,
          kind: projects.kind,
          title: projects.title,
          description: projects.description,
          projectType: projects.projectType,
          year: projects.year,
          cityId: projects.cityId,
          cityName: cities.name,
          citySlug: cities.slug,
          regionName: regions.name,
          countryName: countries.name,
          countrySlug: countries.slug,
          latitude: cities.latitude,
          longitude: cities.longitude,
          model3dType: projects.model3dType,
        })
        .from(projects)
        .innerJoin(cities, eq(projects.cityId, cities.id))
        .innerJoin(regions, eq(cities.regionId, regions.id))
        .innerJoin(countries, eq(regions.countryId, countries.id))
        .where(
          and(
            eq(projects.engineerId, row.id),
            eq(projects.approvalStatus, 'APPROVED'),
            isNull(projects.deletedAt)
          )
        )
        .orderBy(desc(projects.year), desc(projects.createdAt)),
      db
        .select({
          id: reviews.id,
          requestId: reviews.requestId,
          rating: reviews.rating,
          text: reviews.text,
          createdAt: reviews.createdAt,
          clientName: users.fullName,
          clientAvatarUrl: users.avatarUrl,
          projectType: hireRequests.projectType,
          projectCityName: cities.name,
          projectCompletedAt: hireRequests.completedAt,
          engagementDescription: hireRequests.description,
        })
        .from(reviews)
        .innerJoin(users, eq(reviews.clientId, users.id))
        .leftJoin(hireRequests, eq(reviews.requestId, hireRequests.id))
        .leftJoin(cities, eq(hireRequests.cityId, cities.id))
        .where(and(eq(reviews.engineerId, row.id), eq(reviews.visibility, 'VISIBLE')))
        .orderBy(desc(reviews.createdAt)),
      db
        .select({ value: count() })
        .from(hireRequests)
        .where(and(eq(hireRequests.engineerId, row.id), eq(hireRequests.status, 'COMPLETED'))),
    ]);

    const projectIds = projectRows.map((p) => p.id);
    const reviewIds = reviewRows.map((r) => r.id);

    const [allPhotos, allReplies] = await Promise.all([
      projectIds.length > 0
        ? db
            .select({
              id: projectPhotos.id,
              projectId: projectPhotos.projectId,
              storageKey: projectPhotos.storageKey,
              width: projectPhotos.width,
              height: projectPhotos.height,
            })
            .from(projectPhotos)
            .where(inArray(projectPhotos.projectId, projectIds))
            .orderBy(asc(projectPhotos.sortOrder))
        : Promise.resolve([]),
      reviewIds.length > 0
        ? db
            .select({
              reviewId: reviewReplies.reviewId,
              text: reviewReplies.text,
              createdAt: reviewReplies.createdAt,
            })
            .from(reviewReplies)
            .where(inArray(reviewReplies.reviewId, reviewIds))
        : Promise.resolve([]),
    ]);

    const photosByProject = new Map<
      string,
      Array<{ id: string; storageKey: string; width: number; height: number }>
    >();
    for (const ph of allPhotos) {
      const list = photosByProject.get(ph.projectId) ?? [];
      list.push({
        id: ph.id,
        storageKey: ph.storageKey,
        width: ph.width,
        height: ph.height,
      });
      photosByProject.set(ph.projectId, list);
    }

    const repliesMap = new Map<string, { text: string; createdAt: Date }>();
    for (const rep of allReplies) {
      repliesMap.set(rep.reviewId, { text: rep.text, createdAt: rep.createdAt });
    }

    const completedHiresCount = Number(completedAgg[0]?.value ?? 0);

    let reviewEligibility: {
      isAuthenticated: boolean;
      isClient: boolean;
      emailVerified: boolean;
      completedCount: number;
      reviewedCount: number;
      canSubmitDirect?: boolean;
      eligibleProjects: Array<{
        requestId: string;
        projectType: string;
        cityName: string;
        description: string;
        completedAt: Date | null;
      }>;
    } = {
      isAuthenticated: Boolean(req.authUser),
      isClient: req.authUser?.role === 'CLIENT',
      emailVerified: Boolean(req.authUser?.emailVerifiedAt),
      completedCount: 0,
      reviewedCount: 0,
      eligibleProjects: [],
    };

    if (req.authUser && req.authUser.role === 'CLIENT') {
      const clientCompletedHires = await db
        .select({
          requestId: hireRequests.id,
          projectType: hireRequests.projectType,
          cityName: cities.name,
          description: hireRequests.description,
          completedAt: hireRequests.completedAt,
        })
        .from(hireRequests)
        .innerJoin(cities, eq(hireRequests.cityId, cities.id))
        .where(
          and(
            eq(hireRequests.clientId, req.authUser.id),
            eq(hireRequests.engineerId, row.id),
            eq(hireRequests.status, 'COMPLETED')
          )
        )
        .orderBy(desc(hireRequests.completedAt), desc(hireRequests.createdAt));

      const clientExistingReviews = await db
        .select({ requestId: reviews.requestId })
        .from(reviews)
        .where(and(eq(reviews.clientId, req.authUser.id), eq(reviews.engineerId, row.id)));

      const reviewedIds = new Set(clientExistingReviews.map((r) => r.requestId));
      const unreviewed = clientCompletedHires.filter((h) => !reviewedIds.has(h.requestId));

      reviewEligibility = {
        isAuthenticated: true,
        isClient: true,
        emailVerified: Boolean(req.authUser.emailVerifiedAt),
        completedCount: clientCompletedHires.length,
        reviewedCount: clientCompletedHires.length - unreviewed.length,
        canSubmitDirect: req.authUser.id !== row.userId,
        eligibleProjects: req.authUser.emailVerifiedAt ? unreviewed : [],
      };
    } else {
      reviewEligibility.canSubmitDirect = Boolean(
        req.authUser && req.authUser.role === 'CLIENT' && req.authUser.id !== row.userId
      );
    }

    res.setHeader(
      'Cache-Control',
      req.authUser ? 'private, no-cache' : 'public, max-age=30, stale-while-revalidate=60'
    );
    res.json({
      engineer: {
        ...row,
        score: Number(row.score),
        completedHiresCount,
        serviceCities: serviceRows,
      },
      projects: projectRows.map((p) => ({
        ...p,
        photos: photosByProject.get(p.id) ?? [],
      })),
      reviews: reviewRows.map((r) => {
        const match = r.engagementDescription?.match(/^\[Project:\s*(.+?)\]/);
        const { engagementDescription: _ignored, ...rest } = r;
        return {
          ...rest,
          projectTitle: match ? match[1].trim() : null,
          reply: repliesMap.get(r.id) ?? null,
        };
      }),
      reviewEligibility,
    });
  } catch (err) {
    console.error('GET /api/engineers/:slug failed:', err);
    res.status(500).json({ error: 'Unable to load engineer profile.' });
  }
});

router.post(
  '/engineers/:slug/reviews',
  requireAuth,
  requireRole('CLIENT'),
  async (req: AuthedRequest, res) => {
    try {
      await ensureDemoDataSeeded();
      const { slug } = req.params;
      const [engineer] = await db
        .select({
          id: engineerProfiles.id,
          userId: engineerProfiles.userId,
          slug: engineerProfiles.slug,
          primaryCityId: engineerProfiles.primaryCityId,
          specialties: engineerProfiles.specialties,
          isPublished: engineerProfiles.isPublished,
          cityName: cities.name,
        })
        .from(engineerProfiles)
        .innerJoin(cities, eq(engineerProfiles.primaryCityId, cities.id))
        .where(eq(engineerProfiles.slug, slug));

      if (!engineer || !engineer.isPublished) {
        res.status(404).json({ error: 'Engineer not found or unpublished.' });
        return;
      }

      const client = req.authUser!;
      if (engineer.userId === client.id) {
        res.status(400).json({ error: 'Engineers cannot review their own profile.' });
        return;
      }

      const rating = Math.round(Number(req.body.rating));
      const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
      const validationError = validateReviewDraft({ rating, text });
      if (validationError) {
        res.status(400).json({ error: validationError });
        return;
      }

      // Check for available completed hire request or create a completed engagement
      const clientCompletedHires = await db
        .select()
        .from(hireRequests)
        .where(
          and(
            eq(hireRequests.clientId, client.id),
            eq(hireRequests.engineerId, engineer.id),
            eq(hireRequests.status, 'COMPLETED')
          )
        );

      const clientExistingReviews = await db
        .select({ requestId: reviews.requestId })
        .from(reviews)
        .where(and(eq(reviews.clientId, client.id), eq(reviews.engineerId, engineer.id)));

      const reviewedIds = new Set(clientExistingReviews.map((r) => r.requestId));
      const unreviewed = clientCompletedHires.filter((h) => !reviewedIds.has(h.id));

      let targetRequestId: string;
      const requestedId = typeof req.body.requestId === 'string' ? req.body.requestId.trim() : '';
      const portfolioProjectId =
        typeof req.body.projectId === 'string' ? req.body.projectId.trim() : '';

      if (requestedId && unreviewed.some((h) => h.id === requestedId)) {
        targetRequestId = requestedId;
      } else if (unreviewed.length > 0 && !requestedId && !portfolioProjectId) {
        targetRequestId = unreviewed[0].id;
      } else {
        // Resolve selected portfolio project if provided
        let matchedPortfolioProject: {
          title: string;
          projectType: string;
          cityId: string;
        } | null = null;

        if (portfolioProjectId) {
          const [projRow] = await db
            .select({
              title: projects.title,
              projectType: projects.projectType,
              cityId: projects.cityId,
            })
            .from(projects)
            .where(
              and(
                eq(projects.id, portfolioProjectId),
                eq(projects.engineerId, engineer.id),
                eq(projects.approvalStatus, 'APPROVED'),
                isNull(projects.deletedAt)
              )
            );
          if (projRow) {
            matchedPortfolioProject = projRow;
          }
        }

        // Create verified completed engagement
        const newReqId = crypto.randomUUID();
        const validSpecialties = ['RESIDENTIAL', 'COMMERCIAL', 'STRUCTURAL', 'ROADS', 'WATER'];
        const projectType = matchedPortfolioProject
          ? (matchedPortfolioProject.projectType as any)
          : typeof req.body.projectType === 'string' && validSpecialties.includes(req.body.projectType)
            ? (req.body.projectType as any)
            : (engineer.specialties[0] as any) || 'STRUCTURAL';

        const engagementDesc = matchedPortfolioProject
          ? `[Project: ${matchedPortfolioProject.title}] ${text.slice(0, 120)}`
          : text.slice(0, 150) || 'Verified client project engagement';

        const now = new Date();
        await db.insert(hireRequests).values({
          id: newReqId,
          clientId: client.id,
          engineerId: engineer.id,
          projectType,
          cityId: matchedPortfolioProject?.cityId || engineer.primaryCityId,
          propertyAddress: `${engineer.cityName} project site`,
          budgetMin: 15000,
          budgetMax: 50000,
          desiredStartDate: now,
          description: engagementDesc,
          status: 'COMPLETED',
          clientConfirmedCompletion: true,
          engineerConfirmedCompletion: true,
          acceptedAt: now,
          completedAt: now,
          expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
        });
        targetRequestId = newReqId;
      }

      const reviewId = crypto.randomUUID();
      await db.insert(reviews).values({
        id: reviewId,
        requestId: targetRequestId,
        clientId: client.id,
        engineerId: engineer.id,
        rating,
        text,
        visibility: 'VISIBLE',
      });

      await recalculateEngineerPublishingAndScore(engineer.id);
      await recalculateAllRankings();

      res.status(201).json({
        id: reviewId,
        message: 'Your verified rating and review have been published.',
      });
    } catch (err) {
      console.error('POST /api/engineers/:slug/reviews failed:', err);
      res.status(500).json({ error: 'Unable to publish review right now.' });
    }
  }
);

router.get('/engineers/:slug/projects/:projectId', async (req, res) => {
  try {
    await ensureDemoDataSeeded();
    const { slug, projectId } = req.params;

    const [profile] = await db
      .select({
        id: engineerProfiles.id,
        slug: engineerProfiles.slug,
        engineerCode: engineerProfiles.engineerCode,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        isPublished: engineerProfiles.isPublished,
        publicLatitude: engineerProfiles.publicLatitude,
        publicLongitude: engineerProfiles.publicLongitude,
        score: engineerProfiles.score,
      })
      .from(engineerProfiles)
      .innerJoin(users, eq(engineerProfiles.userId, users.id))
      .where(and(eq(engineerProfiles.slug, slug), isNull(users.deletedAt)));

    if (!profile || !profile.isPublished) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const [project] = await db
      .select({
        id: projects.id,
        kind: projects.kind,
        title: projects.title,
        description: projects.description,
        projectType: projects.projectType,
        year: projects.year,
        model3dType: projects.model3dType,
        cityId: projects.cityId,
        cityName: cities.name,
        citySlug: cities.slug,
        regionName: regions.name,
        countryName: countries.name,
        countrySlug: countries.slug,
        latitude: cities.latitude,
        longitude: cities.longitude,
      })
      .from(projects)
      .innerJoin(cities, eq(projects.cityId, cities.id))
      .innerJoin(regions, eq(cities.regionId, regions.id))
      .innerJoin(countries, eq(regions.countryId, countries.id))
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.engineerId, profile.id),
          eq(projects.approvalStatus, 'APPROVED'),
          isNull(projects.deletedAt)
        )
      );

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const photos = await db
      .select({
        id: projectPhotos.id,
        storageKey: projectPhotos.storageKey,
        width: projectPhotos.width,
        height: projectPhotos.height,
      })
      .from(projectPhotos)
      .where(eq(projectPhotos.projectId, project.id))
      .orderBy(asc(projectPhotos.sortOrder));

    res.json({
      engineer: profile,
      project,
      photos,
    });
  } catch (err) {
    console.error('GET /api/engineers/:slug/projects/:projectId failed:', err);
    res.status(500).json({ error: 'Unable to load project.' });
  }
});

router.get('/geocode', async (req, res) => {
  try {
    const qRaw = typeof req.query.q === 'string' ? req.query.q : '';
    const queryKey = normalizeGeocodeQuery(qRaw);
    if (queryKey.length < 2 || queryKey.length > 120) {
      res.status(400).json({ error: 'Enter a location between 2 and 120 characters.' });
      return;
    }

    const [cached] = await db
      .select()
      .from(geocodeCache)
      .where(eq(geocodeCache.queryKey, queryKey));

    if (cached) {
      res.json({
        latitude: cached.latitude,
        longitude: cached.longitude,
        displayName: cached.displayName,
        cached: true,
      });
      return;
    }

    // Enforce 1 req/sec rate limit to Nominatim
    const now = Date.now();
    const waitMs = Math.max(0, 1050 - (now - lastNominatimCallMs));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    lastNominatimCallMs = Date.now();

    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', queryKey);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');

    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'ConnectCivi/2.0 (directory-lookup)',
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      res.status(502).json({ error: 'Location lookup service returned an error.' });
      return;
    }

    const results = (await response.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
    }>;

    if (!Array.isArray(results) || results.length === 0) {
      res.status(404).json({ error: 'Location could not be found.' });
      return;
    }

    const first = results[0];
    const latitude = Number(first.lat);
    const longitude = Number(first.lon);
    const displayName = first.display_name || queryKey;

    await db
      .insert(geocodeCache)
      .values({
        id: crypto.randomUUID(),
        queryKey,
        latitude,
        longitude,
        displayName,
      })
      .onConflictDoNothing();

    res.json({
      latitude,
      longitude,
      displayName,
      cached: false,
    });
  } catch (err) {
    console.error('GET /api/geocode failed:', err);
    res.status(500).json({ error: 'Unable to look up that location.' });
  }
});

router.get('/media/projects/:filename', (req, res) => {
  const filePath = resolveSafeStoragePath(PUBLIC_PROJECT_STORAGE_DIR, req.params.filename);
  if (!filePath) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.sendFile(
    filePath,
    {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    },
    (err) => {
      if (!err || res.headersSent) return;
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        res.status(404).json({ error: 'Image not found.' });
      } else {
        console.error('GET /api/media/projects/:filename failed:', err);
        res.status(500).json({ error: 'Unable to load image.' });
      }
    }
  );
});

router.get('/media/avatars/:filename', (req, res) => {
  const filePath = resolveSafeStoragePath(PUBLIC_AVATAR_STORAGE_DIR, req.params.filename);
  if (!filePath) {
    res.status(404).json({ error: 'Avatar not found.' });
    return;
  }
  res.sendFile(
    filePath,
    {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    },
    (err) => {
      if (!err || res.headersSent) return;
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        res.status(404).json({ error: 'Avatar not found.' });
      } else {
        console.error('GET /api/media/avatars/:filename failed:', err);
        res.status(500).json({ error: 'Unable to load avatar.' });
      }
    }
  );
});

router.get('/studio-models', async (_req, res) => {
  try {
    await ensureDemoDataSeeded();

    const rows = await db
      .select({
        projectId: projects.id,
        projectTitle: projects.title,
        projectKind: projects.kind,
        projectYear: projects.year,
        projectType: projects.projectType,
        description: projects.description,
        model3dType: projects.model3dType,
        cityName: cities.name,
        countryName: countries.name,
        engineerId: engineerProfiles.id,
        engineerSlug: engineerProfiles.slug,
        engineerCode: engineerProfiles.engineerCode,
        headline: engineerProfiles.headline,
        yearsExperience: engineerProfiles.yearsExperience,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
      })
      .from(projects)
      .innerJoin(engineerProfiles, eq(projects.engineerId, engineerProfiles.id))
      .innerJoin(users, eq(engineerProfiles.userId, users.id))
      .innerJoin(cities, eq(projects.cityId, cities.id))
      .innerJoin(regions, eq(cities.regionId, regions.id))
      .innerJoin(countries, eq(regions.countryId, countries.id))
      .where(
        and(
          eq(projects.approvalStatus, 'APPROVED'),
          isNull(projects.deletedAt),
          isNotNull(projects.model3dType),
          eq(engineerProfiles.isPublished, true),
          isNull(users.deletedAt)
        )
      )
      .orderBy(asc(projects.kind), desc(projects.year), desc(projects.createdAt));

    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    res.json({
      models: rows.map((row) => ({
        projectId: row.projectId,
        projectTitle: row.projectTitle,
        projectKind: row.projectKind,
        projectYear: row.projectYear,
        projectType: row.projectType,
        description: row.description,
        model3dType: row.model3dType,
        cityName: row.cityName,
        countryName: row.countryName,
        uploader: {
          engineerId: row.engineerId,
          fullName: row.fullName,
          slug: row.engineerSlug,
          engineerCode: row.engineerCode,
          avatarUrl: row.avatarUrl,
          headline: row.headline,
          yearsExperience: row.yearsExperience,
        },
      })),
    });
  } catch (err) {
    console.error('GET /api/studio-models failed:', err);
    res.status(500).json({ error: 'Unable to load uploaded 3D structural models.' });
  }
});

export default router;
