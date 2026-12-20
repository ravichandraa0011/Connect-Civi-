import { and, count, eq, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cities,
  countries,
  engineerProfiles,
  engineerServiceCities,
  hireRequests,
  messages,
  projectPhotos,
  projects,
  regions,
  reviewReplies,
  reviews,
  users,
} from '../db/schema.ts';
import { recalculateAllRankings, recalculateEngineerPublishingAndScore } from './recalculate.ts';
import type { StructureId } from './studio3d.ts';

export const ASSET_IMAGES = {
  homeCourtyard: '/src/assets/images/home_design_courtyard_1795582222479.jpg',
  homeCantilever: '/src/assets/images/home_design_cantilever_1795582222170.jpg',
  homeTimber: '/src/assets/images/home_design_timber_1795582222742.jpg',
  homeCoastal: '/src/assets/images/home_design_coastal_1795582223917.jpg',
  homeDuplex: '/src/assets/images/home_design_duplex_1795582223539.jpg',
  builtViaduct: '/src/assets/images/built_viaduct_bridge_1795582224584.jpg',
  builtTower: '/src/assets/images/built_seismic_tower_1795582224590.jpg',
  builtWater: '/src/assets/images/built_water_treatment_1795582225020.jpg',
  builtCampus: '/src/assets/images/built_green_campus_1795582266515.jpg',
  heroCableBridge: '/src/assets/images/hero_cable_bridge_twilight_1797773315197.jpg',
  featureTunnel: '/src/assets/images/feature_tunnel_segmental_1797773315629.jpg',
  featureTimberDiagrid: '/src/assets/images/feature_timber_diagrid_1797773316068.jpg',
  portraitMaleSA: '/src/assets/images/portrait_engineer_male_sa_1795582225078.jpg',
  portraitFemaleSA: '/src/assets/images/portrait_engineer_female_sa_1795582226456.jpg',
  portraitEastAsian: '/src/assets/images/portrait_engineer_east_asian_1795582226387.jpg',
  portraitFemaleME: '/src/assets/images/portrait_engineer_woman_me_1795582245143.jpg',
  portraitClientWoman: '/src/assets/images/portrait_client_woman_1795582227316.jpg',
} as const;

export const FIVE_HOME_DESIGNS = [
  {
    key: 'courtyard',
    title: 'Courtyard Concrete & Timber Villa Design',
    description:
      'Single-story courtyard residence engineered with board-formed concrete shear walls, cantilevered steel eaves, and perimeter French drainage.',
    image: ASSET_IMAGES.homeCourtyard,
    model3dType: 'foundation_cutaway',
  },
  {
    key: 'cantilever',
    title: 'Hillside Cantilevered Steel Residence Plan',
    description:
      'Sloped-lot home design anchored on deep concrete caissons supporting a 4.2-meter structural steel deck cantilever and masonry core.',
    image: ASSET_IMAGES.homeCantilever,
    model3dType: 'home_cantilever',
  },
  {
    key: 'timber',
    title: 'Mass-Timber & Stone Verandah Home Design',
    description:
      'Residential glulam portal-frame layout engineered for open-span living rooms, load-bearing stone piers, and high-wind uplift straps.',
    image: ASSET_IMAGES.homeTimber,
    model3dType: 'mass_timber',
  },
  {
    key: 'coastal',
    title: 'Elevated Coastal Concrete Pier Home Design',
    description:
      'Flood-resilient stilt residence raised 3.4 meters above datum on marine-grade reinforced concrete columns with stainless X-bracing.',
    image: ASSET_IMAGES.homeCoastal,
    model3dType: 'home_coastal',
  },
  {
    key: 'duplex',
    title: 'Two-Story Urban Concrete & Brick Duplex Plan',
    description:
      'Compact infill residential duplex combining a reinforced concrete podium garage, brick acoustic party wall, and cantilevered corner balcony.',
    image: ASSET_IMAGES.homeDuplex,
    model3dType: 'home_duplex',
  },
] as const;

let seedPromise: Promise<void> | null = null;

const DEMO_PROJECT_ALIGNMENT_FIXES: Array<{
  projectId: string;
  photoId: string;
  model3dType: StructureId;
  imageUrl?: string;
  title?: string;
  description?: string;
}> = [
  {
    projectId: 'demo-proj-gl-101',
    photoId: 'demo-photo-gl-101',
    model3dType: 'home_cantilever',
    imageUrl: ASSET_IMAGES.homeCantilever,
  },
  {
    projectId: 'demo-proj-gl-102',
    photoId: 'demo-photo-gl-102',
    model3dType: 'diagrid_tower',
    imageUrl: ASSET_IMAGES.builtTower,
    title: 'Mission Street diagrid steel commercial retrofit',
    description:
      'Perimeter steel diagrid exoskeleton retrofit, slip-formed concrete shear core, and outrigger truss belt bracing for an eight-story commercial tower.',
  },
  {
    projectId: 'demo-proj-gl-104',
    photoId: 'demo-photo-gl-104',
    model3dType: 'metro_viaduct',
    imageUrl: ASSET_IMAGES.builtViaduct,
  },
  {
    projectId: 'demo-proj-gl-105',
    photoId: 'demo-photo-gl-105',
    model3dType: 'home_duplex',
    imageUrl: ASSET_IMAGES.homeDuplex,
  },
  {
    projectId: 'demo-proj-gl-201',
    photoId: 'demo-photo-gl-201',
    model3dType: 'mass_timber',
    imageUrl: ASSET_IMAGES.featureTimberDiagrid,
    description:
      'Exposed glulam mass-timber diagrid atrium frame paired with brushed steel node connectors and base-isolated seismic dampers.',
  },
  {
    projectId: 'demo-proj-gl-203',
    photoId: 'demo-photo-gl-203',
    model3dType: 'cable_bridge',
    imageUrl: ASSET_IMAGES.heroCableBridge,
  },
  {
    projectId: 'demo-proj-ce-103',
    photoId: 'demo-photo-ce-103',
    model3dType: 'deep_piles',
    imageUrl: ASSET_IMAGES.builtTower,
    description:
      'Bored cast-in-situ granite-socketed pile foundation and three-level anchored basement shoring supporting the completed IT Park tower (3D view isolates the subterranean pile cage & cap assembly).',
  },
  {
    projectId: 'demo-proj-ce-105',
    photoId: 'demo-photo-ce-105',
    model3dType: 'water_clarifier',
    imageUrl: ASSET_IMAGES.builtWater,
    title: 'Coastal Water Treatment & Clarifier Basin',
    description:
      'Post-tensioned circular water clarifier basin and dual storm-surge equalization ponds serving Chennai’s coastal terminal district.',
  },
  {
    projectId: 'demo-proj-ce-108',
    photoId: 'demo-photo-ce-108',
    model3dType: 'tunnel_bore',
    imageUrl: ASSET_IMAGES.featureTunnel,
    title: 'Underground Segmental Tunnel Bore & Smart City Corridor',
    description:
      'TBM-excavated precast concrete segmental tunnel lining carrying transit and utility corridors beneath the arterial streetscape.',
  },
  {
    projectId: 'demo-proj-pending',
    photoId: 'demo-photo-pending',
    model3dType: 'foundation_cutaway',
    imageUrl: ASSET_IMAGES.homeCourtyard,
    title: 'South Congress slab & modern courtyard home plan',
    description:
      'Post-tensioned slab layout with perimeter grade beams and soil bearing schedule.',
  },
];

export async function syncDemoProjectAlignment(): Promise<number> {
  let updated = 0;
  for (const fix of DEMO_PROJECT_ALIGNMENT_FIXES) {
    const projectPatch: Partial<typeof projects.$inferInsert> = {
      model3dType: fix.model3dType,
    };
    if (fix.title) projectPatch.title = fix.title;
    if (fix.description) projectPatch.description = fix.description;

    await db.update(projects).set(projectPatch).where(eq(projects.id, fix.projectId));

    if (fix.imageUrl) {
      await db
        .update(projectPhotos)
        .set({ storageKey: fix.imageUrl, width: 1200, height: 900 })
        .where(
          and(eq(projectPhotos.id, fix.photoId), eq(projectPhotos.projectId, fix.projectId))
        );
    }
    updated += 1;
  }
  return updated;
}

export async function ensureDemoDataSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const [existing] = await db.select({ c: count() }).from(engineerProfiles);
        if (Number(existing?.c) >= 10) {
          await syncDemoProjectAlignment();
          return;
        }
      } catch {
        // Table may be empty or unmigrated; proceed to run seed
      }
      await runSeedInternal();
    })().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

async function ensureProjectWithPhoto(params: {
  id: string;
  engineerId: string;
  kind: 'BUILT' | 'SAMPLE_PLAN';
  title: string;
  description: string;
  projectType: 'RESIDENTIAL' | 'COMMERCIAL' | 'STRUCTURAL' | 'ROADS' | 'WATER';
  year: number;
  cityId: string;
  model3dType: string | null;
  photoId: string;
  imageUrl: string;
  now: Date;
}) {
  await db
    .insert(projects)
    .values({
      id: params.id,
      engineerId: params.engineerId,
      kind: params.kind,
      title: params.title,
      description: params.description,
      projectType: params.projectType,
      year: params.year,
      cityId: params.cityId,
      model3dType: params.model3dType,
      approvalStatus: 'APPROVED',
      approvedAt: params.now,
      flags: [],
      isDemo: true,
    })
    .onConflictDoNothing();

  await db
    .update(projects)
    .set({
      model3dType: params.model3dType,
      title: params.title,
      description: params.description,
      projectType: params.projectType,
      year: params.year,
      cityId: params.cityId,
    })
    .where(eq(projects.id, params.id));

  await db
    .insert(projectPhotos)
    .values({
      id: params.photoId,
      projectId: params.id,
      storageKey: params.imageUrl,
      width: 1200,
      height: 900,
      dHash: `00000000000000${params.photoId.slice(-2).padStart(2, '0')}`,
      sortOrder: 0,
    })
    .onConflictDoNothing();

  // Upgrade legacy generated SVG demo-*.webp keys to crisp generated architectural photos
  await db
    .update(projectPhotos)
    .set({ storageKey: params.imageUrl, width: 1200, height: 900 })
    .where(and(eq(projectPhotos.id, params.photoId), eq(projectPhotos.projectId, params.id)));
}

async function runSeedInternal(): Promise<void> {
  const now = new Date();
  const nextYear = new Date(now.getFullYear() + 2, 5, 30);

  // 1. Countries (Global)
  const seedCountries = [
    { id: 'country-us', name: 'United States', isoCode: 'US', slug: 'united-states' },
    { id: 'country-in', name: 'India', isoCode: 'IN', slug: 'india' },
    { id: 'country-gb', name: 'United Kingdom', isoCode: 'GB', slug: 'united-kingdom' },
    { id: 'country-jp', name: 'Japan', isoCode: 'JP', slug: 'japan' },
    { id: 'country-ae', name: 'United Arab Emirates', isoCode: 'AE', slug: 'united-arab-emirates' },
    { id: 'country-ca', name: 'Canada', isoCode: 'CA', slug: 'canada' },
    { id: 'country-sg', name: 'Singapore', isoCode: 'SG', slug: 'singapore' },
  ];
  for (const c of seedCountries) {
    await db.insert(countries).values(c).onConflictDoNothing();
  }

  // 2. Regions / States
  const seedRegions = [
    { id: 'region-tx', countryId: 'country-us', name: 'Texas', slug: 'texas' },
    { id: 'region-ca', countryId: 'country-us', name: 'California', slug: 'california' },
    { id: 'region-wa', countryId: 'country-us', name: 'Washington', slug: 'washington' },
    { id: 'region-ka', countryId: 'country-in', name: 'Karnataka', slug: 'karnataka' },
    { id: 'region-mh', countryId: 'country-in', name: 'Maharashtra', slug: 'maharashtra' },
    { id: 'region-tg', countryId: 'country-in', name: 'Telangana', slug: 'telangana' },
    { id: 'region-tn', countryId: 'country-in', name: 'Tamil Nadu', slug: 'tamil-nadu' },
    { id: 'region-gj', countryId: 'country-in', name: 'Gujarat', slug: 'gujarat' },
    { id: 'region-kl', countryId: 'country-in', name: 'Kerala', slug: 'kerala' },
    { id: 'region-dl', countryId: 'country-in', name: 'Delhi', slug: 'delhi' },
    { id: 'region-ldn', countryId: 'country-gb', name: 'Greater London', slug: 'greater-london' },
    { id: 'region-tokyo', countryId: 'country-jp', name: 'Tokyo', slug: 'tokyo' },
    { id: 'region-dubai', countryId: 'country-ae', name: 'Dubai', slug: 'dubai' },
    { id: 'region-on', countryId: 'country-ca', name: 'Ontario', slug: 'ontario' },
    { id: 'region-sg', countryId: 'country-sg', name: 'Central Singapore', slug: 'central-singapore' },
  ];
  for (const r of seedRegions) {
    await db.insert(regions).values(r).onConflictDoNothing();
  }

  // 3. Cities (Worldwide + India)
  const seedCities = [
    { id: 'city-austin', regionId: 'region-tx', name: 'Austin', slug: 'austin', latitude: 30.2672, longitude: -97.7431 },
    { id: 'city-houston', regionId: 'region-tx', name: 'Houston', slug: 'houston', latitude: 29.7604, longitude: -95.3698 },
    { id: 'city-sf', regionId: 'region-ca', name: 'San Francisco', slug: 'san-francisco', latitude: 37.7749, longitude: -122.4194 },
    { id: 'city-seattle', regionId: 'region-wa', name: 'Seattle', slug: 'seattle', latitude: 47.6062, longitude: -122.3321 },
    { id: 'city-london', regionId: 'region-ldn', name: 'London', slug: 'london', latitude: 51.5072, longitude: -0.1276 },
    { id: 'city-tokyo', regionId: 'region-tokyo', name: 'Tokyo', slug: 'tokyo', latitude: 35.6762, longitude: 139.6503 },
    { id: 'city-dubai', regionId: 'region-dubai', name: 'Dubai', slug: 'dubai', latitude: 25.2048, longitude: 55.2708 },
    { id: 'city-toronto', regionId: 'region-on', name: 'Toronto', slug: 'toronto', latitude: 43.6532, longitude: -79.3832 },
    { id: 'city-singapore', regionId: 'region-sg', name: 'Singapore', slug: 'singapore', latitude: 1.3521, longitude: 103.8198 },
    { id: 'city-bengaluru', regionId: 'region-ka', name: 'Bengaluru', slug: 'bengaluru', latitude: 12.9716, longitude: 77.5946 },
    { id: 'city-mumbai', regionId: 'region-mh', name: 'Mumbai', slug: 'mumbai', latitude: 19.076, longitude: 72.8777 },
    { id: 'city-pune', regionId: 'region-mh', name: 'Pune', slug: 'pune', latitude: 18.5204, longitude: 73.8567 },
    { id: 'city-hyderabad', regionId: 'region-tg', name: 'Hyderabad', slug: 'hyderabad', latitude: 17.385, longitude: 78.4867 },
    { id: 'city-kalaburagi', regionId: 'region-ka', name: 'Kalaburagi', slug: 'kalaburagi', latitude: 17.3297, longitude: 76.8343 },
    { id: 'city-chennai', regionId: 'region-tn', name: 'Chennai', slug: 'chennai', latitude: 13.0827, longitude: 80.2707 },
    { id: 'city-ahmedabad', regionId: 'region-gj', name: 'Ahmedabad', slug: 'ahmedabad', latitude: 23.0225, longitude: 72.5714 },
    { id: 'city-kochi', regionId: 'region-kl', name: 'Kochi', slug: 'kochi', latitude: 9.9312, longitude: 76.2673 },
    { id: 'city-new-delhi', regionId: 'region-dl', name: 'New Delhi', slug: 'new-delhi', latitude: 28.6139, longitude: 77.209 },
    { id: 'city-mysuru', regionId: 'region-ka', name: 'Mysuru', slug: 'mysuru', latitude: 12.2958, longitude: 76.6394 },
  ];
  for (const city of seedCities) {
    await db.insert(cities).values(city).onConflictDoNothing();
  }

  // 4. Demo Customer Accounts (every customer has a profile picture)
  const demoClients = [
    {
      id: 'demo-client-1',
      uid: 'demo-client-uid-1',
      email: 'claire.morgan.demo@example.com',
      fullName: 'Claire Morgan',
      phone: '+1 512 555 0148',
      avatarUrl: ASSET_IMAGES.portraitClientWoman,
    },
    {
      id: 'demo-client-2',
      uid: 'demo-client-uid-2',
      email: 'rakesh.iyer.client@example.com',
      fullName: 'Rakesh Iyer',
      phone: '+91 98450 22310',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
    },
  ];
  for (const c of demoClients) {
    await db
      .insert(users)
      .values({
        id: c.id,
        uid: c.uid,
        email: c.email,
        passwordHash: null,
        role: 'CLIENT',
        fullName: c.fullName,
        phone: c.phone,
        avatarUrl: c.avatarUrl,
        termsAcceptedAt: now,
        emailVerifiedAt: now,
        isDemo: true,
      })
      .onConflictDoNothing();

    await db
      .update(users)
      .set({ avatarUrl: c.avatarUrl })
      .where(and(eq(users.id, c.id), isNull(users.avatarUrl)));
  }

  // 5. Global & Indian Engineers (including CE-101..CE-110 + Worldwide leads)
  const demoEngineers: Array<{
    userId: string;
    profileId: string;
    code: string;
    email: string;
    fullName: string;
    phone: string;
    avatarUrl: string;
    slug: string;
    headline: string;
    bio: string;
    yearsExperience: number;
    specialties: Array<'RESIDENTIAL' | 'COMMERCIAL' | 'STRUCTURAL' | 'ROADS' | 'WATER'>;
    primaryCityId: string;
    serviceCityIds: string[];
    lat: number;
    lng: number;
    licenseNumber: string;
    licenseAuthority: string;
    licenseRegionId: string;
    mode: 'BUILT' | 'NEW_FIVE_PLANS';
    projectTitle: string;
    projectDesc: string;
    projectType: 'RESIDENTIAL' | 'COMMERCIAL' | 'STRUCTURAL' | 'ROADS' | 'WATER';
    projectYear: number;
    projectImage: string;
    model3dType: StructureId;
    reviewRating: number;
    reviewText: string;
    clientId: string;
  }> = [
    {
      userId: 'demo-eng-u1',
      profileId: 'demo-eng-p1',
      code: 'GL-101',
      email: 'elena.rodriguez.demo@example.com',
      fullName: 'Elena Rodriguez',
      phone: '+1 512 555 0101',
      avatarUrl: ASSET_IMAGES.portraitFemaleME,
      slug: 'elena-rodriguez',
      headline: 'Structural and residential foundation specialist',
      bio: 'Licensed civil and structural engineer focused on custom home foundations, post-tensioned slabs, and hillside retaining systems.',
      yearsExperience: 14,
      specialties: ['RESIDENTIAL', 'STRUCTURAL'],
      primaryCityId: 'city-austin',
      serviceCityIds: ['city-austin', 'city-houston'],
      lat: 30.274,
      lng: -97.752,
      licenseNumber: 'TX-PE-94812',
      licenseAuthority: 'Texas Board of Professional Engineers',
      licenseRegionId: 'region-tx',
      mode: 'BUILT',
      projectTitle: 'Barton Creek hillside cantilever residence',
      projectDesc: 'Reinforced concrete pier-and-beam foundation and cantilevered steel deck overlooking Barton Creek limestone terrain.',
      projectType: 'RESIDENTIAL',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.homeCantilever,
      model3dType: 'home_cantilever',
      reviewRating: 5,
      reviewText: 'Delivered stamped structural drawings ahead of permit review and coordinated soil testing with our contractor.',
      clientId: 'demo-client-1',
    },
    {
      userId: 'demo-eng-u2',
      profileId: 'demo-eng-p2',
      code: 'GL-102',
      email: 'david.chen.demo@example.com',
      fullName: 'David Chen',
      phone: '+1 415 555 0102',
      avatarUrl: ASSET_IMAGES.portraitEastAsian,
      slug: 'david-chen',
      headline: 'Seismic retrofitting and mid-rise commercial frames',
      bio: 'Structural engineer specializing in California seismic bracing, steel moment frames, and commercial tenant build-outs.',
      yearsExperience: 18,
      specialties: ['COMMERCIAL', 'STRUCTURAL'],
      primaryCityId: 'city-sf',
      serviceCityIds: ['city-sf'],
      lat: 37.781,
      lng: -122.411,
      licenseNumber: 'CA-SE-61044',
      licenseAuthority: 'California Board for Professional Engineers',
      licenseRegionId: 'region-ca',
      mode: 'BUILT',
      projectTitle: 'Mission Street diagrid steel commercial retrofit',
      projectDesc: 'Perimeter steel diagrid exoskeleton retrofit, slip-formed concrete shear core, and outrigger truss belt bracing for an eight-story commercial tower.',
      projectType: 'COMMERCIAL',
      projectYear: 2023,
      projectImage: ASSET_IMAGES.builtTower,
      model3dType: 'diagrid_tower',
      reviewRating: 5,
      reviewText: 'Clear structural calculations and responsive site inspections throughout steel erection.',
      clientId: 'demo-client-1',
    },
    {
      userId: 'demo-eng-u3',
      profileId: 'demo-eng-p3',
      code: 'IN-103',
      email: 'arjun.nair.demo@example.com',
      fullName: 'Arjun Nair',
      phone: '+91 98450 11203',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'arjun-nair',
      headline: 'Urban drainage, stormwater detention, and site grading',
      bio: 'Civil engineer leading stormwater management, culvert crossings, and residential subdivision grading across Karnataka.',
      yearsExperience: 11,
      specialties: ['WATER', 'ROADS', 'RESIDENTIAL'],
      primaryCityId: 'city-bengaluru',
      serviceCityIds: ['city-bengaluru', 'city-mumbai'],
      lat: 12.978,
      lng: 77.602,
      licenseNumber: 'KA-CE-48209',
      licenseAuthority: 'Karnataka Engineering Registration Council',
      licenseRegionId: 'region-ka',
      mode: 'BUILT',
      projectTitle: 'Indiranagar stormwater detention & treatment basin',
      projectDesc: 'Subsurface precast concrete detention basin and circular clarifier designed for peak monsoon urban runoff.',
      projectType: 'WATER',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtWater,
      model3dType: 'water_clarifier',
      reviewRating: 5,
      reviewText: 'Solved chronic site flooding with a compact subsurface vault and clean drainage grading.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'demo-eng-u4',
      profileId: 'demo-eng-p4',
      code: 'GL-104',
      email: 'marcus.vance.demo@example.com',
      fullName: 'Marcus Vance',
      phone: '+1 206 555 0104',
      avatarUrl: ASSET_IMAGES.portraitEastAsian,
      slug: 'marcus-vance',
      headline: 'Bridges, retaining walls, and arterial roadway geometry',
      bio: 'Transportation and structural civil engineer delivering span assessments, bridge abutments, and access roadways.',
      yearsExperience: 16,
      specialties: ['ROADS', 'STRUCTURAL'],
      primaryCityId: 'city-seattle',
      serviceCityIds: ['city-seattle'],
      lat: 47.612,
      lng: -122.339,
      licenseNumber: 'WA-PE-55318',
      licenseAuthority: 'Washington Board of Registration',
      licenseRegionId: 'region-wa',
      mode: 'BUILT',
      projectTitle: 'Duwamish elevated roadway & transit bridge span',
      projectDesc: 'Prestressed box-girder viaduct span on drilled shaft piers with seismic abutment bearings.',
      projectType: 'ROADS',
      projectYear: 2022,
      projectImage: ASSET_IMAGES.builtViaduct,
      model3dType: 'metro_viaduct',
      reviewRating: 4,
      reviewText: 'Thorough geotechnical coordination and clear construction sequencing notes.',
      clientId: 'demo-client-1',
    },
    {
      userId: 'demo-eng-u5',
      profileId: 'demo-eng-p5',
      code: 'GL-105',
      email: 'hannah.abbott.demo@example.com',
      fullName: 'Hannah Abbott',
      phone: '+44 20 7946 0105',
      avatarUrl: ASSET_IMAGES.portraitClientWoman,
      slug: 'hannah-abbott',
      headline: 'Residential extensions, basement underpinning, and steelwork',
      bio: 'Chartered civil and structural engineer assisting homeowners with extensions, loft steel beams, and basement excavations.',
      yearsExperience: 9,
      specialties: ['RESIDENTIAL', 'STRUCTURAL'],
      primaryCityId: 'city-london',
      serviceCityIds: ['city-london'],
      lat: 51.514,
      lng: -0.132,
      licenseNumber: 'UK-CE-30941',
      licenseAuthority: 'Institution of Civil Engineers',
      licenseRegionId: 'region-ldn',
      mode: 'BUILT',
      projectTitle: 'Camden urban courtyard & duplex masonry residence',
      projectDesc: 'Sequential reinforced concrete underpinning with warm brickwork façade and glazed courtyard frame.',
      projectType: 'RESIDENTIAL',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.homeDuplex,
      model3dType: 'home_duplex',
      reviewRating: 5,
      reviewText: 'Party wall structural details were accepted on first submission.',
      clientId: 'demo-client-1',
    },
    {
      userId: 'demo-eng-u6',
      profileId: 'demo-eng-p6',
      code: 'IN-106',
      email: 'priya.kulkarni.demo@example.com',
      fullName: 'Priya Kulkarni',
      phone: '+91 98200 11206',
      avatarUrl: ASSET_IMAGES.portraitFemaleSA,
      slug: 'priya-kulkarni',
      headline: 'High-rise wind bracing and coastal foundation engineering',
      bio: 'Structural engineer focused on pile foundations, shear-core layouts, and marine-grade concrete specifications.',
      yearsExperience: 13,
      specialties: ['COMMERCIAL', 'STRUCTURAL'],
      primaryCityId: 'city-mumbai',
      serviceCityIds: ['city-mumbai', 'city-bengaluru'],
      lat: 19.082,
      lng: 72.882,
      licenseNumber: 'MH-CE-77120',
      licenseAuthority: 'Maharashtra Engineering Council',
      licenseRegionId: 'region-mh',
      mode: 'BUILT',
      projectTitle: 'Worli commercial diagrid tower & deep pile cap',
      projectDesc: 'Bored cast-in-situ pile layout and perimeter steel-concrete diagrid frame for an eight-story coastal office.',
      projectType: 'COMMERCIAL',
      projectYear: 2023,
      projectImage: ASSET_IMAGES.builtTower,
      model3dType: 'diagrid_tower',
      reviewRating: 5,
      reviewText: 'Accurate reinforcement schedules reduced rebar waste on site.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'demo-eng-u7',
      profileId: 'demo-eng-p7',
      code: 'GL-107',
      email: 'carlos.mendez.demo@example.com',
      fullName: 'Carlos Mendez',
      phone: '+1 713 555 0107',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'carlos-mendez',
      headline: 'Floodplain site civil and elevated coastal slab engineering',
      bio: 'Civil engineer handling Gulf Coast drainage modeling, elevated residential piers, and municipal permitting.',
      yearsExperience: 10,
      specialties: ['WATER', 'RESIDENTIAL'],
      primaryCityId: 'city-houston',
      serviceCityIds: ['city-houston', 'city-austin'],
      lat: 29.766,
      lng: -95.374,
      licenseNumber: 'TX-PE-88205',
      licenseAuthority: 'Texas Board of Professional Engineers',
      licenseRegionId: 'region-tx',
      mode: 'BUILT',
      projectTitle: 'Galveston Bay elevated pier residential frame',
      projectDesc: 'Elevated structural slab above base flood elevation on reinforced marine concrete piers.',
      projectType: 'RESIDENTIAL',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.homeCoastal,
      model3dType: 'home_coastal',
      reviewRating: 4,
      reviewText: 'Helpful floodplain elevation guidance and fast turnaround on permit comments.',
      clientId: 'demo-client-1',
    },
    // Worldwide global expansion engineers
    {
      userId: 'demo-eng-jp1',
      profileId: 'demo-eng-p-jp1',
      code: 'GL-201',
      email: 'kenji.takahashi@example.com',
      fullName: 'Kenji Takahashi',
      phone: '+81 3 5550 2101',
      avatarUrl: ASSET_IMAGES.portraitEastAsian,
      slug: 'kenji-takahashi',
      headline: 'Base-isolated seismic frames & mass timber structures',
      bio: 'Structural lead designing resilient seismic dampers and hybrid timber-steel commercial buildings across Tokyo.',
      yearsExperience: 17,
      specialties: ['STRUCTURAL', 'COMMERCIAL'],
      primaryCityId: 'city-tokyo',
      serviceCityIds: ['city-tokyo', 'city-singapore'],
      lat: 35.681,
      lng: 139.767,
      licenseNumber: 'JP-PE-44910',
      licenseAuthority: 'Ministry of Land, Infrastructure & Transport',
      licenseRegionId: 'region-tokyo',
      mode: 'BUILT',
      projectTitle: 'Minato hybrid mass-timber & seismic frame office',
      projectDesc: 'Exposed glulam mass-timber diagrid atrium frame paired with brushed steel node connectors and base-isolated seismic dampers.',
      projectType: 'COMMERCIAL',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.featureTimberDiagrid,
      model3dType: 'mass_timber',
      reviewRating: 5,
      reviewText: 'Delivered seismic time-history verification ahead of municipal building board review.',
      clientId: 'demo-client-1',
    },
    {
      userId: 'demo-eng-ae1',
      profileId: 'demo-eng-p-ae1',
      code: 'GL-202',
      email: 'aisha.almansoor@example.com',
      fullName: 'Aisha Al-Mansoor',
      phone: '+971 4 555 2202',
      avatarUrl: ASSET_IMAGES.portraitFemaleME,
      slug: 'aisha-al-mansoor',
      headline: 'Coastal infrastructure, desalination basins & marine piling',
      bio: 'Civil water and marine engineer delivering sulfate-resistant concrete caissons and circular water clarifiers in the UAE.',
      yearsExperience: 12,
      specialties: ['WATER', 'COMMERCIAL'],
      primaryCityId: 'city-dubai',
      serviceCityIds: ['city-dubai'],
      lat: 25.211,
      lng: 55.28,
      licenseNumber: 'UAE-DM-8192',
      licenseAuthority: 'Dubai Municipality Engineering Accreditation',
      licenseRegionId: 'region-dubai',
      mode: 'BUILT',
      projectTitle: 'Jebel Ali circular water clarifier & marine retention wall',
      projectDesc: 'Post-tensioned circular water basin engineered for thermal expansion and high-salinity groundwater resistance.',
      projectType: 'WATER',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtWater,
      model3dType: 'water_clarifier',
      reviewRating: 5,
      reviewText: 'Exceptional marine concrete durability detailing and prompt site QA.',
      clientId: 'demo-client-1',
    },
    {
      userId: 'demo-eng-ca1',
      profileId: 'demo-eng-p-ca1',
      code: 'GL-203',
      email: 'liam.oconnor@example.com',
      fullName: "Liam O'Connor",
      phone: '+1 416 555 2303',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'liam-oconnor',
      headline: 'Cold-climate bridge spans & transit viaduct engineering',
      bio: 'Bridge and transportation specialist overseeing cable-stayed and box-girder highway corridors in Ontario.',
      yearsExperience: 15,
      specialties: ['ROADS', 'STRUCTURAL'],
      primaryCityId: 'city-toronto',
      serviceCityIds: ['city-toronto'],
      lat: 43.658,
      lng: -79.389,
      licenseNumber: 'ON-PEO-71204',
      licenseAuthority: 'Professional Engineers Ontario',
      licenseRegionId: 'region-on',
      mode: 'BUILT',
      projectTitle: 'Humber River cable-stayed transit & highway crossing',
      projectDesc: 'Twin concrete pylon viaduct with freeze-thaw protected deck joints and deep bedrock caisson piers.',
      projectType: 'ROADS',
      projectYear: 2023,
      projectImage: ASSET_IMAGES.heroCableBridge,
      model3dType: 'cable_bridge',
      reviewRating: 5,
      reviewText: 'Reliable span load ratings and coordinated provincial transit authority approval.',
      clientId: 'demo-client-1',
    },
    // User's 10 Indian CSV Engineers (CE-101 .. CE-110)
    {
      userId: 'csv-eng-u-101',
      profileId: 'csv-eng-p-101',
      code: 'CE-101',
      email: 'rohan.kulkarni@example.com',
      fullName: 'Rohan Kulkarni',
      phone: '+91-9845011201',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'rohan-kulkarni',
      headline: 'Structural Design — Metro Rail Viaduct & High-Rise Towers',
      bio: 'Senior structural engineer in Bengaluru specializing in prestressed metro rail viaducts, box-girder spans, and seismic high-rise residential towers.',
      yearsExperience: 14,
      specialties: ['STRUCTURAL', 'COMMERCIAL'],
      primaryCityId: 'city-bengaluru',
      serviceCityIds: ['city-bengaluru', 'city-mysuru'],
      lat: 12.968,
      lng: 77.59,
      licenseNumber: 'KA-PE-10114',
      licenseAuthority: 'Karnataka Engineering Registration Council',
      licenseRegionId: 'region-ka',
      mode: 'BUILT',
      projectTitle: 'Metro Rail Viaduct & High-Rise Towers',
      projectDesc: 'Precast segmental metro box-girder viaduct corridor and 28-story lateral shear-wall residential towers in Bengaluru.',
      projectType: 'STRUCTURAL',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtViaduct,
      model3dType: 'metro_viaduct',
      reviewRating: 5,
      reviewText: 'Delivered crisp finite-element checks and field-ready rebar bar-bending schedules.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-102',
      profileId: 'csv-eng-p-102',
      code: 'CE-102',
      email: 'ananya.deshmukh@example.com',
      fullName: 'Ananya Deshmukh',
      phone: '+91-9822011202',
      avatarUrl: ASSET_IMAGES.portraitFemaleSA,
      slug: 'ananya-deshmukh',
      headline: 'Highway & Bridge Engineering — Six-Lane Expressway & Flyover Interchange',
      bio: 'Transportation and bridge civil engineer based in Pune designing multi-level urban flyovers and rigid concrete pavements.',
      yearsExperience: 11,
      specialties: ['ROADS', 'STRUCTURAL'],
      primaryCityId: 'city-pune',
      serviceCityIds: ['city-pune', 'city-mumbai'],
      lat: 18.524,
      lng: 73.852,
      licenseNumber: 'MH-PE-10211',
      licenseAuthority: 'Maharashtra Engineering Council',
      licenseRegionId: 'region-mh',
      mode: 'BUILT',
      projectTitle: 'Six-Lane Expressway & Flyover Interchange',
      projectDesc: 'Curved composite steel-concrete trumpet interchange ramps with MSE retaining walls and stormwater box culverts.',
      projectType: 'ROADS',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtViaduct,
      model3dType: 'flyover_interchange',
      reviewRating: 5,
      reviewText: 'Accurate geometric alignment and fast resolution of utility-shifting clashes.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-103',
      profileId: 'csv-eng-p-103',
      code: 'CE-103',
      email: 'vikram.rao@example.com',
      fullName: 'Vikramaditya Rao',
      phone: '+91-9848011203',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'vikramaditya-rao',
      headline: 'Geotechnical & Foundations — Deep Pile Foundations for IT Park',
      bio: 'Geotechnical and foundation specialist in Hyderabad engineering rock-socketed piles, secant shoring, and mat slabs.',
      yearsExperience: 16,
      specialties: ['STRUCTURAL', 'COMMERCIAL'],
      primaryCityId: 'city-hyderabad',
      serviceCityIds: ['city-hyderabad'],
      lat: 17.391,
      lng: 78.481,
      licenseNumber: 'TG-PE-10316',
      licenseAuthority: 'Telangana Board of Civil Engineers',
      licenseRegionId: 'region-tg',
      mode: 'BUILT',
      projectTitle: 'Deep Pile Foundations for IT Park',
      projectDesc: 'Bored cast-in-situ granite-socketed pile foundation and three-level anchored basement shoring supporting the completed IT Park tower (3D view isolates the subterranean pile cage & cap assembly).',
      projectType: 'COMMERCIAL',
      projectYear: 2023,
      projectImage: ASSET_IMAGES.builtTower,
      model3dType: 'deep_piles',
      reviewRating: 5,
      reviewText: 'De-risked deep granite excavation with comprehensive borehole correlation.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-104',
      profileId: 'csv-eng-p-104',
      code: 'CE-104',
      email: 'sneha.patil@example.com',
      fullName: 'Sneha Patil',
      phone: '+91-9448011204',
      avatarUrl: ASSET_IMAGES.portraitFemaleSA,
      slug: 'sneha-patil',
      headline: 'Residential Architecture Plans & Municipal Water Engineering',
      bio: 'Newly verified civil engineer in Kalaburagi offering modern custom home structural designs, rainwater harvesting, and residential site layouts.',
      yearsExperience: 9,
      specialties: ['RESIDENTIAL', 'WATER'],
      primaryCityId: 'city-kalaburagi',
      serviceCityIds: ['city-kalaburagi', 'city-bengaluru'],
      lat: 17.331,
      lng: 76.836,
      licenseNumber: 'KA-CE-10409',
      licenseAuthority: 'Karnataka Engineering Registration Council',
      licenseRegionId: 'region-ka',
      mode: 'NEW_FIVE_PLANS',
      projectTitle: 'Residential Home Design Portfolio',
      projectDesc: 'Collection of five architecturally detailed custom home structural concepts ready for residential plot construction.',
      projectType: 'RESIDENTIAL',
      projectYear: 2025,
      projectImage: ASSET_IMAGES.homeCourtyard,
      model3dType: 'foundation_cutaway',
      reviewRating: 5,
      reviewText: 'Clear home structural floor plans with practical foundation drainage detailing.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-105',
      profileId: 'csv-eng-p-105',
      code: 'CE-105',
      email: 'karthik.s@example.com',
      fullName: 'Karthik Subramanian',
      phone: '+91-9840011205',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'karthik-subramanian',
      headline: 'Coastal & Port Infrastructure — Breakwater & Container Terminal Berth',
      bio: 'Principal coastal civil engineer in Chennai designing rubble-mound breakwaters, marine pile berths, and crane girders.',
      yearsExperience: 18,
      specialties: ['WATER', 'STRUCTURAL'],
      primaryCityId: 'city-chennai',
      serviceCityIds: ['city-chennai'],
      lat: 13.086,
      lng: 80.275,
      licenseNumber: 'TN-PE-10518',
      licenseAuthority: 'Tamil Nadu Directorate of Technical Education',
      licenseRegionId: 'region-tn',
      mode: 'BUILT',
      projectTitle: 'Coastal Water Treatment & Clarifier Basin',
      projectDesc: 'Post-tensioned circular water clarifier basin and dual storm-surge equalization ponds serving Chennai’s coastal terminal district.',
      projectType: 'WATER',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtWater,
      model3dType: 'water_clarifier',
      reviewRating: 5,
      reviewText: 'Deep marine corrosion expertise and punctual marine pile-load supervision.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-106',
      profileId: 'csv-eng-p-106',
      code: 'CE-106',
      email: 'meera.joshi@example.com',
      fullName: 'Meera Joshi',
      phone: '+91-9825011206',
      avatarUrl: ASSET_IMAGES.portraitFemaleME,
      slug: 'meera-joshi',
      headline: 'Residential Home Designs, Cost Estimation & BOQ Engineering',
      bio: 'Emerging civil engineer in Ahmedabad combining transparent BOQ cost control with five build-ready modern residential home design concepts.',
      yearsExperience: 7,
      specialties: ['RESIDENTIAL', 'COMMERCIAL'],
      primaryCityId: 'city-ahmedabad',
      serviceCityIds: ['city-ahmedabad'],
      lat: 23.025,
      lng: 72.575,
      licenseNumber: 'GJ-CE-10607',
      licenseAuthority: 'Gujarat Council of Civil Engineers',
      licenseRegionId: 'region-gj',
      mode: 'NEW_FIVE_PLANS',
      projectTitle: 'Modern Residential Home Design Series',
      projectDesc: 'Five architecturally optimized residential home concepts tailored for hot-dry and coastal plots with complete structural framing.',
      projectType: 'RESIDENTIAL',
      projectYear: 2025,
      projectImage: ASSET_IMAGES.homeTimber,
      model3dType: 'foundation_cutaway',
      reviewRating: 5,
      reviewText: 'Well-organized home design drawings paired with transparent material quantities.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-107',
      profileId: 'csv-eng-p-107',
      code: 'CE-107',
      email: 'arjun.nair@example.com',
      fullName: 'Arjun Nair',
      phone: '+91-9847011207',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'arjun-nair-kochi',
      headline: 'Environmental Engineering — Sewage Treatment Plant & Drainage System',
      bio: 'Environmental and water infrastructure specialist in Kochi delivering SBR wastewater treatment plants and flood canals.',
      yearsExperience: 12,
      specialties: ['WATER', 'COMMERCIAL'],
      primaryCityId: 'city-kochi',
      serviceCityIds: ['city-kochi'],
      lat: 9.934,
      lng: 76.269,
      licenseNumber: 'KL-CE-10712',
      licenseAuthority: 'Kerala Institute of Civil Engineers',
      licenseRegionId: 'region-kl',
      mode: 'BUILT',
      projectTitle: 'Sewage Treatment Plant & Drainage System',
      projectDesc: '25 MLD sequencing batch reactor wastewater facility with concrete aeration basins and storm outfall channels.',
      projectType: 'WATER',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtWater,
      model3dType: 'water_clarifier',
      reviewRating: 5,
      reviewText: 'Clean hydraulic profile design with low maintenance operational footprint.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-108',
      profileId: 'csv-eng-p-108',
      code: 'CE-108',
      email: 'priya.sharma@example.com',
      fullName: 'Priya Sharma',
      phone: '+91-9811011208',
      avatarUrl: ASSET_IMAGES.portraitFemaleSA,
      slug: 'priya-sharma',
      headline: 'Urban Transport & Planning — Smart City Road Corridor & Pedestrian Plaza',
      bio: 'Urban transport civil engineer in New Delhi leading multimodal street redesigns, grade-separated crossings, and utility ducts.',
      yearsExperience: 15,
      specialties: ['ROADS', 'COMMERCIAL'],
      primaryCityId: 'city-new-delhi',
      serviceCityIds: ['city-new-delhi'],
      lat: 28.618,
      lng: 77.213,
      licenseNumber: 'DL-PE-10815',
      licenseAuthority: 'Delhi Urban Engineering Registry',
      licenseRegionId: 'region-dl',
      mode: 'BUILT',
      projectTitle: 'Underground Segmental Tunnel Bore & Smart City Corridor',
      projectDesc: 'TBM-excavated precast concrete segmental tunnel lining carrying transit and utility corridors beneath the arterial streetscape.',
      projectType: 'ROADS',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.featureTunnel,
      model3dType: 'tunnel_bore',
      reviewRating: 5,
      reviewText: 'Coordinated traffic-staging execution and durable granite curb detailing.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-109',
      profileId: 'csv-eng-p-109',
      code: 'CE-109',
      email: 'siddharth.verma@example.com',
      fullName: 'Siddharth Verma',
      phone: '+91-9820011209',
      avatarUrl: ASSET_IMAGES.portraitMaleSA,
      slug: 'siddharth-verma',
      headline: 'Construction Management — Commercial Skyscraper Execution & QA/QC',
      bio: 'Project execution civil engineer in Mumbai overseeing high-strength concrete pours, post-tensioned slabs, and QA/QC audits.',
      yearsExperience: 10,
      specialties: ['COMMERCIAL', 'STRUCTURAL'],
      primaryCityId: 'city-mumbai',
      serviceCityIds: ['city-mumbai', 'city-pune'],
      lat: 19.071,
      lng: 72.874,
      licenseNumber: 'MH-CE-10910',
      licenseAuthority: 'Maharashtra Engineering Council',
      licenseRegionId: 'region-mh',
      mode: 'BUILT',
      projectTitle: 'Commercial Skyscraper Execution & QA/QC',
      projectDesc: 'Diagrid composite core-and-outrigger commercial office tower completed ahead of baseline concrete cycle schedule.',
      projectType: 'COMMERCIAL',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtTower,
      model3dType: 'diagrid_tower',
      reviewRating: 5,
      reviewText: 'Strict concrete cube testing discipline and clean site coordination.',
      clientId: 'demo-client-2',
    },
    {
      userId: 'csv-eng-u-110',
      profileId: 'csv-eng-p-110',
      code: 'CE-110',
      email: 'divya.hegde@example.com',
      fullName: 'Divya Hegde',
      phone: '+91-9449011210',
      avatarUrl: ASSET_IMAGES.portraitFemaleSA,
      slug: 'divya-hegde',
      headline: 'Sustainable Green Buildings — LEED-Certified Campus & Rainwater Harvesting',
      bio: 'Sustainable civil & structural engineer in Mysuru crafting mass-timber academic blocks and bioswale groundwater recharge campuses.',
      yearsExperience: 13,
      specialties: ['COMMERCIAL', 'RESIDENTIAL'],
      primaryCityId: 'city-mysuru',
      serviceCityIds: ['city-mysuru', 'city-bengaluru'],
      lat: 12.299,
      lng: 76.642,
      licenseNumber: 'KA-PE-11013',
      licenseAuthority: 'Karnataka Engineering Registration Council',
      licenseRegionId: 'region-ka',
      mode: 'BUILT',
      projectTitle: 'LEED-Certified Campus & Rainwater Harvesting',
      projectDesc: 'Three-story mass-timber and wire-cut brick institutional building flanked by engineered gravel bioswales and solar canopies.',
      projectType: 'COMMERCIAL',
      projectYear: 2024,
      projectImage: ASSET_IMAGES.builtCampus,
      model3dType: 'mass_timber',
      reviewRating: 5,
      reviewText: 'Zero-runoff campus drainage worked reliably through heavy monsoon rain.',
      clientId: 'demo-client-2',
    },
  ];

  for (let i = 0; i < demoEngineers.length; i++) {
    const e = demoEngineers[i];
    await db
      .insert(users)
      .values({
        id: e.userId,
        uid: `demo-eng-uid-${e.code.toLowerCase()}`,
        email: e.email,
        passwordHash: null,
        role: 'ENGINEER',
        fullName: e.fullName,
        phone: e.phone,
        avatarUrl: e.avatarUrl,
        termsAcceptedAt: now,
        emailVerifiedAt: now,
        isDemo: true,
      })
      .onConflictDoNothing();

    await db
      .update(users)
      .set({ avatarUrl: e.avatarUrl, phone: e.phone })
      .where(and(eq(users.id, e.userId), isNull(users.avatarUrl)));

    await db
      .insert(engineerProfiles)
      .values({
        id: e.profileId,
        userId: e.userId,
        slug: e.slug,
        engineerCode: e.code,
        headline: e.headline,
        bio: e.bio,
        yearsExperience: e.yearsExperience,
        specialties: e.specialties,
        primaryCityId: e.primaryCityId,
        publicLatitude: e.lat,
        publicLongitude: e.lng,
        licenseNumber: e.licenseNumber,
        licenseAuthority: e.licenseAuthority,
        licenseRegionId: e.licenseRegionId,
        licenseExpiresAt: nextYear,
        verificationStatus: 'VERIFIED',
        verifiedAt: now,
        isPublished: true,
        score: '0.0',
        scoreYesterday: (25 + Math.max(0, 12 - i) * 1.4).toFixed(1),
        isDemo: true,
      })
      .onConflictDoNothing();

    await db
      .update(engineerProfiles)
      .set({ engineerCode: e.code })
      .where(and(eq(engineerProfiles.id, e.profileId), isNull(engineerProfiles.engineerCode)));

    for (const scId of e.serviceCityIds) {
      await db
        .insert(engineerServiceCities)
        .values({
          engineerId: e.profileId,
          cityId: scId,
        })
        .onConflictDoNothing();
    }

    if (e.mode === 'BUILT') {
      await ensureProjectWithPhoto({
        id: `demo-proj-${e.code.toLowerCase()}`,
        engineerId: e.profileId,
        kind: 'BUILT',
        title: e.projectTitle,
        description: e.projectDesc,
        projectType: e.projectType,
        year: e.projectYear,
        cityId: e.primaryCityId,
        model3dType: e.model3dType,
        photoId: `demo-photo-${e.code.toLowerCase()}`,
        imageUrl: e.projectImage,
        now,
      });
    } else {
      // New engineer: 5 distinct architectural Home Design posts (SAMPLE_PLAN) with 5 residential photos
      for (let d = 0; d < FIVE_HOME_DESIGNS.length; d++) {
        const design = FIVE_HOME_DESIGNS[d];
        await ensureProjectWithPhoto({
          id: `demo-plan-${e.code.toLowerCase()}-${d + 1}`,
          engineerId: e.profileId,
          kind: 'SAMPLE_PLAN',
          title: design.title,
          description: design.description,
          projectType: 'RESIDENTIAL',
          year: 2025,
          cityId: e.primaryCityId,
          model3dType: design.model3dType,
          photoId: `demo-plan-photo-${e.code.toLowerCase()}-${d + 1}`,
          imageUrl: design.image,
          now,
        });
      }
    }

    // Completed demo hire + review (idempotent)
    const reqId = `demo-req-${e.code.toLowerCase()}`;
    const acceptedAt = new Date(now.getTime() - 25 * 24 * 60 * 60 * 1000);
    const completedAt = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const expiresAt = new Date(now.getTime() - 11 * 24 * 60 * 60 * 1000);

    await db
      .insert(hireRequests)
      .values({
        id: reqId,
        clientId: e.clientId,
        engineerId: e.profileId,
        projectType: e.projectType,
        cityId: e.primaryCityId,
        propertyAddress: `${100 + i * 24} Parkside Avenue, Plot ${i + 1}`,
        budgetMin: 6000 + i * 750,
        budgetMax: 12000 + i * 1200,
        desiredStartDate: acceptedAt,
        description: `Engineering assessment, stamped drawings, and construction inspection for ${e.projectTitle.toLowerCase()}.`,
        status: 'COMPLETED',
        expiresAt,
        acceptedAt,
        completedAt,
        clientConfirmedCompletion: true,
        engineerConfirmedCompletion: true,
        isDemo: true,
      })
      .onConflictDoNothing();

    await db
      .insert(messages)
      .values({
        id: `demo-msg-${e.code.toLowerCase()}`,
        requestId: reqId,
        senderId: e.clientId,
        body: 'Thank you for sharing the structural calculation package for permit review.',
      })
      .onConflictDoNothing();

    const revId = `demo-rev-${e.code.toLowerCase()}`;
    await db
      .insert(reviews)
      .values({
        id: revId,
        requestId: reqId,
        clientId: e.clientId,
        engineerId: e.profileId,
        rating: e.reviewRating,
        text: e.reviewText,
        visibility: 'VISIBLE',
        isDemo: true,
      })
      .onConflictDoNothing();

    if (i === 0) {
      await db
        .insert(reviewReplies)
        .values({
          id: 'demo-reply-1',
          reviewId: revId,
          engineerId: e.profileId,
          text: 'Glad the foundation package cleared permitting smoothly.',
        })
        .onConflictDoNothing();
    }

    await recalculateEngineerPublishingAndScore(e.profileId);
  }

  // Pending license + pending sample home design for Admin moderation queue
  const pendingUserId = 'demo-eng-pending-u';
  const pendingProfileId = 'demo-eng-pending-p';
  await db
    .insert(users)
    .values({
      id: pendingUserId,
      uid: 'demo-eng-pending-uid',
      email: 'nina.patel.demo@example.com',
      passwordHash: null,
      role: 'ENGINEER',
      fullName: 'Nina Patel',
      phone: '+1 512 555 0199',
      avatarUrl: ASSET_IMAGES.portraitFemaleSA,
      termsAcceptedAt: now,
      emailVerifiedAt: now,
      isDemo: true,
    })
    .onConflictDoNothing();

  await db
    .insert(engineerProfiles)
    .values({
      id: pendingProfileId,
      userId: pendingUserId,
      slug: 'nina-patel',
      engineerCode: 'GL-199',
      headline: 'Geotechnical and residential slab engineer',
      bio: 'Preparing license verification and initial five-concept residential home portfolio.',
      yearsExperience: 6,
      specialties: ['RESIDENTIAL', 'STRUCTURAL'],
      primaryCityId: 'city-austin',
      publicLatitude: 30.261,
      publicLongitude: -97.738,
      licenseNumber: 'TX-PE-10934',
      licenseAuthority: 'Texas Board of Professional Engineers',
      licenseRegionId: 'region-tx',
      licenseExpiresAt: nextYear,
      verificationStatus: 'PENDING',
      isPublished: false,
      score: '0.0',
      scoreYesterday: '0.0',
      isDemo: true,
    })
    .onConflictDoNothing();

  await db
    .insert(projects)
    .values({
      id: 'demo-proj-pending',
      engineerId: pendingProfileId,
      kind: 'SAMPLE_PLAN',
      title: 'South Congress slab & modern courtyard home plan',
      description: 'Post-tensioned slab layout with perimeter grade beams and soil bearing schedule.',
      projectType: 'RESIDENTIAL',
      year: 2025,
      cityId: 'city-austin',
      model3dType: 'foundation_cutaway',
      approvalStatus: 'PENDING',
      flags: [],
      isDemo: true,
    })
    .onConflictDoNothing();

  await db
    .insert(projectPhotos)
    .values({
      id: 'demo-photo-pending',
      projectId: 'demo-proj-pending',
      storageKey: ASSET_IMAGES.homeCourtyard,
      width: 1200,
      height: 900,
      dHash: '00000000000000aa',
      sortOrder: 0,
    })
    .onConflictDoNothing();

  await recalculateAllRankings();
}
