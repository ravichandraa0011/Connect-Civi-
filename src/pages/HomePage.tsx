import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, MapPin, Pause, Play, RotateCcw, Sun } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import heroCableBridgeImg from '../assets/images/hero_cable_bridge_twilight_1797773315197.jpg';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import {
  AnimatedCounter,
  DirectoryGridSkeleton,
  FormInput,
  FormSelect,
  PrimaryButton,
  ProjectCoverImage,
  UserAvatar,
  VerifiedBadge,
  resolveEngineerCoverPhoto,
} from '../components/UiPrimitives.tsx';
import { SPECIALTY_LABELS } from '../lib/domain.ts';
import {
  STRUCTURE_SPECS,
  type CameraPresetId,
  type StructureId,
} from '../lib/studio3d.ts';
import type {
  HoveredPartInfo,
  LightingMood,
  SelectedPartInfo,
} from '../three/StructuralViewport.tsx';

const StructuralViewport = lazy(() =>
  import('../three/StructuralViewport.tsx').then((m) => ({ default: m.StructuralViewport }))
);

interface CountryItem {
  id: string;
  name: string;
  slug: string;
}

interface RegionItem {
  id: string;
  countryId: string;
  name: string;
  slug: string;
}

interface CityItem {
  id: string;
  regionId: string;
  name: string;
  slug: string;
}

interface EngineerSummary {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  slug: string;
  engineerCode: string | null;
  headline: string;
  notableWork: string;
  cityName: string;
  regionName: string;
  countryName: string;
  countrySlug: string;
  yearsExperience: number;
  score: number;
  reviewCount: number;
  averageRating: number | null;
  projectCount: number;
  builtCount: number;
  has3dModel: boolean;
  primaryProjectId?: string | null;
  primaryModel3dType?: string | null;
  coverPhotoUrl?: string | null;
  verificationStatus: string;
  specialties: string[];
}

const PLINTH_MODELS: Array<{ id: StructureId; shortLabel: string; code: string }> = [
  { id: 'cable_bridge', shortLabel: 'Cable Bridge', code: 'A-01' },
  { id: 'diagrid_tower', shortLabel: 'Diagrid Tower', code: 'A-02' },
  { id: 'tunnel_bore', shortLabel: 'Tunnel Bore', code: 'A-03' },
  { id: 'mass_timber', shortLabel: 'Mass Timber', code: 'A-04' },
  { id: 'reservoir_dam', shortLabel: 'Gravity Dam', code: 'A-05' },
  { id: 'home_cantilever', shortLabel: 'Cantilever Home', code: 'A-06' },
];

export function HomePage() {
  const { navigate } = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countries, setCountries] = useState<CountryItem[]>([]);
  const [regions, setRegions] = useState<RegionItem[]>([]);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [topFive, setTopFive] = useState<EngineerSummary[]>([]);
  const [allEngineers, setAllEngineers] = useState<EngineerSummary[]>([]);
  const [studioModelCount, setStudioModelCount] = useState<number>(28);

  const [countrySlug, setCountrySlug] = useState('');
  const [regionSlug, setRegionSlug] = useState('');
  const [citySlug, setCitySlug] = useState('');
  const [queryText, setQueryText] = useState('');
  const [activeCountryFilter, setActiveCountryFilter] = useState('all');

  // Live 3D Plinth state
  const [plinthModel, setPlinthModel] = useState<StructureId>('cable_bridge');
  const [plinthExplode, setPlinthExplode] = useState(0);
  const [plinthPreset, setPlinthPreset] = useState<CameraPresetId>('isometric');
  const [plinthPresetVersion, setPlinthPresetVersion] = useState(0);
  const [plinthMood, setPlinthMood] = useState<LightingMood>('studio');
  const [plinthAutoRotate, setPlinthAutoRotate] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  );
  const [hoveredPart, setHoveredPart] = useState<HoveredPartInfo | null>(null);
  const [selectedPart, setSelectedPart] = useState<SelectedPartInfo | null>(null);
  const plinthSectionRef = useRef<HTMLElement | null>(null);
  const [plinthInView, setPlinthInView] = useState(
    () => typeof window !== 'undefined' && typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (plinthInView) return;
    if (typeof IntersectionObserver === 'undefined') {
      setPlinthInView(true);
      return;
    }
    const node = plinthSectionRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPlinthInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [plinthInView]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/home').then(async (res) => {
        if (!res.ok) throw new Error('Unable to load directory overview.');
        return res.json();
      }),
      fetch('/api/studio-models')
        .then((res) => (res.ok ? res.json() : { models: [] }))
        .catch(() => ({ models: [] })),
    ])
      .then(([homeData, studioData]) => {
        if (!active) return;
        setCountries(homeData.countries || []);
        setRegions(homeData.regions || []);
        setCities(homeData.cities || []);
        setTopFive(homeData.topFive || []);
        setAllEngineers(homeData.featuredEngineers || homeData.topFive || []);
        if (Array.isArray(studioData.models) && studioData.models.length > 0) {
          setStudioModelCount(studioData.models.length);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load directory.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activePlinthSpec = STRUCTURE_SPECS[plinthModel] ?? STRUCTURE_SPECS.cable_bridge;

  const switchPlinthModel = (id: StructureId) => {
    setPlinthModel(id);
    setPlinthExplode(0);
    setPlinthPreset('isometric');
    setPlinthPresetVersion((v) => v + 1);
    setHoveredPart(null);
    setSelectedPart(null);
  };

  const selectedCountry = useMemo(
    () => countries.find((c) => c.slug === countrySlug),
    [countries, countrySlug]
  );
  const availableRegions = useMemo(
    () =>
      selectedCountry
        ? regions.filter((r) => r.countryId === selectedCountry.id)
        : regions,
    [regions, selectedCountry]
  );

  const selectedRegion = useMemo(
    () => availableRegions.find((r) => r.slug === regionSlug),
    [availableRegions, regionSlug]
  );
  const availableCities = useMemo(() => {
    if (selectedRegion) {
      return cities.filter((c) => c.regionId === selectedRegion.id);
    }
    if (selectedCountry) {
      const regionIds = new Set(availableRegions.map((r) => r.id));
      return cities.filter((c) => regionIds.has(c.regionId));
    }
    return cities;
  }, [cities, selectedRegion, selectedCountry, availableRegions]);

  const countryCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const eng of allEngineers) {
      counts.set(eng.countrySlug, (counts.get(eng.countrySlug) ?? 0) + 1);
    }
    return counts;
  }, [allEngineers]);

  const buildBrowseUrl = () => {
    let path = '/browse';
    if (countrySlug) {
      path += `/${countrySlug}`;
      if (regionSlug) {
        path += `/${regionSlug}`;
        if (citySlug) {
          path += `/${citySlug}`;
        }
      }
    }
    const params = new URLSearchParams();
    if (queryText.trim()) params.set('q', queryText.trim());
    const qs = params.toString();
    return qs ? `${path}?${qs}` : path;
  };

  const buildMapUrl = () => {
    const params = new URLSearchParams();
    if (countrySlug) params.set('country', countrySlug);
    if (regionSlug) params.set('region', regionSlug);
    if (citySlug) params.set('city', citySlug);
    if (queryText.trim()) params.set('q', queryText.trim());
    const qs = params.toString();
    return qs ? `/map?${qs}` : '/map';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(buildBrowseUrl());
  };

  const visibleFeatured = useMemo(() => {
    const list =
      activeCountryFilter === 'all'
        ? allEngineers
        : allEngineers.filter((e) => e.countrySlug === activeCountryFilter);
    return list.slice(0, 6);
  }, [allEngineers, activeCountryFilter]);

  const maxScore = useMemo(() => {
    if (topFive.length === 0) return 100;
    return Math.max(...topFive.map((e) => e.score), 1);
  }, [topFive]);

  return (
    <div className="w-full">
      {/* BAND 1 — FULL-BLEED CINEMATIC TWILIGHT HERO */}
      <section
        aria-labelledby="home-title"
        className="relative overflow-hidden bg-[#0B111C] text-white"
      >
        <img
          src={heroCableBridgeImg}
          alt="Monumental white A-pylon cable-stayed bridge spanning dark twilight water"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-75"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(96deg, rgba(11,17,28,0.92) 0%, rgba(11,17,28,0.72) 48%, rgba(11,17,28,0.28) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,17,28,0.38) 0%, transparent 40%, rgba(11,17,28,0.92) 100%)',
          }}
        />

        <div className="relative mx-auto flex min-h-[580px] max-w-[1320px] flex-col justify-between px-5 pt-20 pb-0 sm:px-6 md:min-h-[650px] md:px-10 md:pt-28">
          <div className="max-w-[760px] space-y-7 pb-14 md:pb-20">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center gap-4 text-[11px] font-mono uppercase tracking-[0.18em] text-slate-300"
            >
              <span className="text-[#FF7849]">Plate 00</span>
              <span aria-hidden="true" className="h-[1px] w-8 bg-white/30" />
              <span>Global Structural Archive &amp; Practitioner Registry</span>
            </motion.div>

            <motion.h1
              id="home-title"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="heading-hero text-white"
            >
              Engineering,
              <br />
              archived as
              <br />
              architecture.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-[46ch] text-[16.5px] leading-relaxed text-slate-200 md:text-[18px]"
            >
              Inspect verified civil engineers worldwide through built infrastructure dossiers, live 3D structural assemblies, and peer-reviewed ratings.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center gap-3.5 pt-1"
            >
              <button
                type="button"
                onClick={() => navigate('/browse')}
                className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-[4px] bg-accent px-6 text-[14px] font-semibold tracking-[0.01em] text-white transition-colors duration-200 hover:bg-accent-hover cursor-pointer"
              >
                Explore directory
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlinthInView(true);
                  const el = document.getElementById('live-3d-plinth');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                  else navigate('/studio');
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-[4px] border border-white/35 bg-[#0B111C]/45 px-6 text-[14px] font-medium text-white backdrop-blur-sm transition-colors duration-200 hover:border-white hover:bg-white/10 cursor-pointer"
              >
                Inspect live 3D plinth
              </button>
            </motion.div>
          </div>

          {/* Grounded Architectural Ledger Strip */}
          <div className="grid grid-cols-2 border-t border-white/15 md:grid-cols-4">
            <div className="border-b border-r border-white/12 py-5 pr-4 md:border-b-0 md:py-6">
              <div className="font-mono-tabular text-[clamp(1.6rem,2.6vw,2.2rem)] font-medium leading-none text-white">
                <AnimatedCounter value={allEngineers.length || 20} />
              </div>
              <div className="plate-index mt-2 text-slate-300">Verified Practitioners</div>
            </div>

            <div className="border-b border-white/12 py-5 pl-5 md:border-b-0 md:border-r md:px-6 md:py-6">
              <div className="font-mono-tabular text-[clamp(1.6rem,2.6vw,2.2rem)] font-medium leading-none text-white">
                <AnimatedCounter value={countries.length || 7} />
              </div>
              <div className="plate-index mt-2 text-slate-300">Global Regions</div>
            </div>

            <div className="border-r border-white/12 py-5 pr-4 md:px-6 md:py-6">
              <div className="font-mono-tabular text-[clamp(1.6rem,2.6vw,2.2rem)] font-medium leading-none text-white">
                <AnimatedCounter value={18} />
              </div>
              <div className="plate-index mt-2 text-slate-300">3D Assemblies</div>
            </div>

            <div className="py-5 pl-5 md:pl-6 md:py-6">
              <div className="font-mono-tabular text-[clamp(1.6rem,2.6vw,2.2rem)] font-medium leading-none text-white">
                <AnimatedCounter value={studioModelCount} />
              </div>
              <div className="plate-index mt-2 text-slate-300">Uploaded Models</div>
            </div>
          </div>
        </div>
      </section>

      {/* BAND 2 — ASYMMETRIC EDITORIAL DISCIPLINE GALLERY (Gallery Stone) */}
      <section className="blueprint-grid-light bg-bg py-20 md:py-28">
        <div className="mx-auto max-w-[1320px] px-5 sm:px-6 md:px-10">
          <div className="flex flex-col justify-between gap-6 border-b border-text/15 pb-8 md:flex-row md:items-end">
            <div className="space-y-3">
              <div className="section-kicker">Curated Monographs</div>
              <h2 className="heading-section text-[clamp(1.85rem,3.1vw,2.75rem)]">
                Four disciplines, built for inspection
              </h2>
            </div>
            <p className="max-w-[42ch] text-[15px] leading-relaxed text-text-2">
              Every project links photography, site context, and interactive exploded engineering assemblies.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-12 md:gap-7">
            {/* Plate 01 — Large Left */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
              className="md:col-span-7"
            >
              <AppLink
                href="/studio?model=tunnel_bore"
                className="group relative block overflow-hidden rounded-[6px] border border-border bg-[#0B111C]"
              >
                <img
                  src="/src/assets/images/feature_tunnel_segmental_1797773315629.jpg"
                  alt="Curved concrete bored metro tunnel with interlocking precast segmental rings"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="image-zoom h-[300px] w-full object-cover opacity-90 sm:h-[360px] md:h-[420px] group-hover:scale-[1.03] group-hover:opacity-100"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0B111C]/90 via-[#0B111C]/20 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 md:p-8">
                  <div className="space-y-1.5">
                    <div className="plate-index text-[#FF8C61]">Plate 01 · Subsurface</div>
                    <h3 className="font-display text-[clamp(1.35rem,2vw,1.85rem)] font-medium leading-tight text-white">
                      Segmental Tunneling &amp; Geotech
                    </h3>
                  </div>
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] border border-white/30 bg-[#0B111C]/50 text-white transition-colors group-hover:border-[#E05323] group-hover:bg-[#E05323]">
                    <ArrowUpRight size={18} aria-hidden="true" />
                  </span>
                </div>
              </AppLink>
            </motion.div>

            {/* Plate 02 — Right */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.36, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="md:col-span-5"
            >
              <AppLink
                href="/studio?model=mass_timber"
                className="group relative flex h-full flex-col justify-between overflow-hidden rounded-[6px] border border-border bg-[#0B111C]"
              >
                <div className="relative h-[300px] w-full overflow-hidden sm:h-[360px] md:h-[420px]">
                  <img
                    src="/src/assets/images/feature_timber_diagrid_1797773316068.jpg"
                    alt="Soaring mass-timber and brushed steel diagrid atrium with geometric daylight"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="image-zoom h-full w-full object-cover opacity-90 group-hover:scale-[1.03] group-hover:opacity-100"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#0B111C]/90 via-[#0B111C]/20 to-transparent"
                  />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 md:p-7">
                    <div className="space-y-1.5">
                      <div className="plate-index text-[#FF8C61]">Plate 02 · Low-Carbon</div>
                      <h3 className="font-display text-[clamp(1.25rem,1.8vw,1.65rem)] font-medium leading-tight text-white">
                        Mass-Timber Diagrid Structures
                      </h3>
                    </div>
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] border border-white/30 bg-[#0B111C]/50 text-white transition-colors group-hover:border-[#E05323] group-hover:bg-[#E05323]">
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </AppLink>
            </motion.div>

            {/* Plate 03 — Bottom Left */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.36, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
              className="md:col-span-5"
            >
              <AppLink
                href="/assistant"
                className="group block overflow-hidden rounded-[6px] border border-border bg-surface transition-colors hover:border-text"
              >
                <div className="overflow-hidden border-b border-border bg-[#0B111C]">
                  <img
                    src="/src/assets/images/feature_engineering_studio_1797773317624.jpg"
                    alt="Dark basalt engineering desk with white 3D-printed arch bridge model, calipers, and rolled drafting drawings"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="image-zoom aspect-[16/10] w-full object-cover group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex items-start justify-between gap-4 p-6">
                  <div className="space-y-1.5">
                    <div className="plate-index text-accent">Plate 03 · Copilot</div>
                    <h3 className="font-display text-[21px] font-medium text-text">
                      AI Code &amp; Concept Studio
                    </h3>
                    <p className="text-[13.5px] leading-relaxed text-text-2">
                      Analyze blueprints, load tables, and municipal permitting rules with grounded search.
                    </p>
                  </div>
                  <ArrowUpRight
                    size={18}
                    className="mt-1 shrink-0 text-text-2 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
                    aria-hidden="true"
                  />
                </div>
              </AppLink>
            </motion.div>

            {/* Plate 04 — Bottom Right */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.36, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="md:col-span-7"
            >
              <AppLink
                href="/map"
                className="group block overflow-hidden rounded-[6px] border border-border bg-surface transition-colors hover:border-text"
              >
                <div className="overflow-hidden border-b border-border bg-[#0B111C]">
                  <img
                    src="/src/assets/images/built_viaduct_bridge_1795582224584.jpg"
                    alt="Precast segmental elevated viaduct infrastructure"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="image-zoom aspect-[16/10] max-h-[340px] w-full object-cover group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex items-start justify-between gap-4 p-6">
                  <div className="space-y-1.5">
                    <div className="plate-index text-accent">Plate 04 · Geospatial</div>
                    <h3 className="font-display text-[21px] font-medium text-text">
                      Global Infrastructure Map &amp; Local Permitting
                    </h3>
                    <p className="max-w-[56ch] text-[13.5px] leading-relaxed text-text-2">
                      Navigate verified civil engineers by city, seismic region, and permitting jurisdiction on one live world map.
                    </p>
                  </div>
                  <ArrowUpRight
                    size={18}
                    className="mt-1 shrink-0 text-text-2 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
                    aria-hidden="true"
                  />
                </div>
              </AppLink>
            </motion.div>
          </div>
        </div>
      </section>

      {/* BAND 3 — LIVE INTERACTIVE 3D STRUCTURAL PLINTH (Full-Bleed Obsidian) */}
      <section
        ref={plinthSectionRef}
        id="live-3d-plinth"
        aria-labelledby="plinth-heading"
        className="blueprint-grid-dark relative scroll-mt-[70px] bg-[#0B111C] py-20 text-white md:py-28"
      >
        <div className="mx-auto max-w-[1320px] px-5 sm:px-6 md:px-10">
          <div className="flex flex-col justify-between gap-6 border-b border-white/12 pb-8 lg:flex-row lg:items-end">
            <div className="space-y-3">
              <div className="plate-index text-[#FF7849]">Live Interactive Assembly</div>
              <h2
                id="plinth-heading"
                className="font-display text-[clamp(1.9rem,3.3vw,2.9rem)] font-medium leading-[1.08] tracking-[-0.028em] text-white"
              >
                Orbit the structure before you hire
              </h2>
            </div>
            <AppLink
              href={`/studio?model=${plinthModel}`}
              className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-[4px] border border-white/25 px-5 text-[13.5px] font-medium text-white transition-colors hover:border-[#E05323] hover:bg-[#E05323] lg:self-auto whitespace-nowrap"
            >
              Open full 3D Studio
              <ArrowUpRight size={15} aria-hidden="true" />
            </AppLink>
          </div>

          {/* Model Selector Rail */}
          <div
            className="mt-6 flex flex-wrap items-center gap-2 border-b border-white/12 pb-6"
            role="tablist"
            aria-label="Select 3D structure to preview"
          >
            {PLINTH_MODELS.map((item) => {
              const active = plinthModel === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchPlinthModel(item.id)}
                  className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-[4px] border px-4 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-[#E05323] bg-[#E05323] text-white'
                      : 'border-white/15 bg-white/[0.03] text-slate-300 hover:border-white/40 hover:text-white'
                  }`}
                >
                  <span className="font-mono text-[10.5px] opacity-80">{item.code}</span>
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Framed Live 3D Viewport + Side Spec Sheet */}
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8 overflow-hidden rounded-[6px] border border-white/15 bg-[#0F172A]">
              <div
                className="relative h-[380px] w-full sm:h-[440px] lg:h-[500px]"
                style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
              >
                {plinthInView ? (
                  <Suspense
                    fallback={
                      <div
                        className="flex h-full w-full flex-col items-center justify-center gap-3"
                        style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
                      >
                        <div className="h-24 w-48 animate-pulse rounded-[6px] border border-white/15 bg-white/5" />
                        <span className="rounded-[4px] border border-white/15 bg-[#0F172A]/90 px-3 py-1 text-[12px] font-medium text-white">
                          Loading interactive 3D assembly...
                        </span>
                      </div>
                    }
                  >
                    <StructuralViewport
                      structureId={plinthModel}
                      finishId="architectural_concrete"
                      explodeFactor={plinthExplode}
                      cameraPreset={plinthPreset}
                      presetVersion={plinthPresetVersion}
                      hiddenLayers={{}}
                      selectedPartKey={selectedPart?.key ?? null}
                      autoRotate={plinthAutoRotate}
                      lightingMood={plinthMood}
                      onAutoRotateChange={setPlinthAutoRotate}
                      onSelectPart={(part) => {
                        setSelectedPart(part);
                        if (part) setPlinthAutoRotate(false);
                      }}
                      onHoverPart={setHoveredPart}
                    />
                  </Suspense>
                ) : (
                  <div
                    className="flex h-full w-full flex-col items-center justify-center gap-3"
                    style={{ background: 'linear-gradient(180deg, #0F172A 0%, #1E293B 100%)' }}
                  >
                    <div className="h-24 w-48 rounded-[6px] border border-white/15 bg-white/5" />
                    <span className="rounded-[4px] border border-white/15 bg-[#0F172A]/90 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-300">
                      Scroll near plinth to initialize 3D WebGL
                    </span>
                  </div>
                )}

                {hoveredPart && (
                  <div
                    className="pointer-events-none absolute z-20 max-w-[240px] rounded-[4px] border border-white/25 px-3 py-2 shadow-lg"
                    style={{
                      backgroundColor: 'rgba(11, 17, 28, 0.94)',
                      left: `clamp(10px, ${hoveredPart.x + 12}px, calc(100% - 250px))`,
                      top: `clamp(10px, ${hoveredPart.y - 14}px, calc(100% - 72px))`,
                    }}
                  >
                    <div className="text-[12px] font-semibold text-white">{hoveredPart.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-300">{hoveredPart.materialNote}</div>
                  </div>
                )}

                <div className="pointer-events-none absolute bottom-3 left-3 rounded-[4px] border border-white/15 bg-[#0B111C]/80 px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-slate-300 backdrop-blur-sm">
                  Drag to orbit · Scroll to zoom · Tap part
                </div>

                {/* Lighting & Turntable Quick HUD */}
                <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="3D lighting mood"
                    className="inline-flex items-center rounded-[4px] border border-white/15 bg-[#0B111C]/80 p-0.5 backdrop-blur-sm"
                  >
                    <Sun size={12} className="mx-2 text-slate-400" aria-hidden="true" />
                    {(['studio', 'daylight', 'blueprint'] as const).map((mood) => (
                      <button
                        key={mood}
                        type="button"
                        onClick={() => setPlinthMood(mood)}
                        aria-pressed={plinthMood === mood}
                        className={`min-h-[30px] rounded-[3px] px-2.5 text-[11px] font-medium capitalize transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                          plinthMood === mood
                            ? 'bg-white text-[#0B111C]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {mood}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPlinthAutoRotate((prev) => !prev)}
                    aria-pressed={plinthAutoRotate}
                    aria-label={plinthAutoRotate ? 'Pause turntable orbit' : 'Start turntable orbit'}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[4px] border px-3 text-[11px] font-medium backdrop-blur-sm transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer ${
                      plinthAutoRotate
                        ? 'border-[#E05323] bg-[#E05323]/90 text-white'
                        : 'border-white/15 bg-[#0B111C]/80 text-slate-200 hover:border-white/40 hover:text-white'
                    }`}
                  >
                    {plinthAutoRotate ? (
                      <>
                        <Pause size={11} aria-hidden="true" />
                        Orbiting
                      </>
                    ) : (
                      <>
                        <Play size={11} aria-hidden="true" />
                        Orbit
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Camera & Explode Controls Strip */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/12 bg-[#0E1624] px-5 py-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['isometric', 'elevation', 'plan', 'detail'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setPlinthPreset(preset);
                        setPlinthPresetVersion((v) => v + 1);
                      }}
                      className={`min-h-[40px] rounded-[4px] border px-3 text-[12px] font-medium capitalize cursor-pointer transition-colors ${
                        plinthPreset === preset
                          ? 'border-white bg-white text-[#0B111C]'
                          : 'border-white/15 text-slate-300 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setPlinthExplode(0);
                      setPlinthPreset('isometric');
                      setPlinthPresetVersion((v) => v + 1);
                      setSelectedPart(null);
                      setHoveredPart(null);
                    }}
                    aria-label="Reset 3D preview"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[4px] border border-white/15 px-3 text-[12px] text-slate-300 hover:border-white/40 hover:text-white cursor-pointer"
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    Reset
                  </button>
                </div>

                <label className="flex items-center gap-3 text-[12px] text-slate-300">
                  <span className="font-mono uppercase tracking-[0.12em]">Explode</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={plinthExplode}
                    onChange={(e) => setPlinthExplode(Number(e.target.value))}
                    className="arch-slider w-28 sm:w-36"
                    aria-label="Explode assembly"
                  />
                  <span className="w-10 text-right font-mono-tabular text-white">
                    {Math.round(plinthExplode * 100)}%
                  </span>
                </label>
              </div>
            </div>

            {/* Technical Specification Sheet */}
            <aside className="flex flex-col justify-between rounded-[6px] border border-white/15 bg-[#111A2B] p-6 md:p-7 lg:col-span-4">
              <div className="space-y-6">
                <div className="space-y-2 border-b border-white/12 pb-5">
                  <div className="plate-index text-[#FF8C61]">Structural Dossier</div>
                  <h3 className="font-display text-[24px] font-medium leading-tight text-white">
                    {activePlinthSpec.name}
                  </h3>
                  <p className="text-[13.5px] leading-relaxed text-slate-300">
                    {activePlinthSpec.subtitle}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4 border-b border-white/12 pb-5">
                  <div>
                    <div className="font-mono-tabular text-[20px] font-medium text-white">
                      {activePlinthSpec.spanMeters}m
                    </div>
                    <div className="plate-index mt-1 text-slate-400">Span</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-[20px] font-medium text-white">
                      {(activePlinthSpec.maxLoadKn / 1000).toFixed(1)}MN
                    </div>
                    <div className="plate-index mt-1 text-slate-400">Load</div>
                  </div>
                  <div>
                    <div className="font-mono-tabular text-[20px] font-medium text-[#FF8C61]">
                      {activePlinthSpec.safetyFactor.toFixed(2)}×
                    </div>
                    <div className="plate-index mt-1 text-slate-400">Safety</div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="plate-index text-slate-400">Assembly Layers</div>
                  <ul className="divide-y divide-white/10">
                    {activePlinthSpec.parts.map((part, idx) => {
                      const isSel = selectedPart?.key === part.key;
                      return (
                        <li
                          key={part.key}
                          className={`py-2.5 text-[13px] ${isSel ? 'text-[#FF8C61]' : 'text-slate-200'}`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-medium">{part.label}</span>
                            <span className="font-mono text-[10px] text-slate-400">
                              0{idx + 1}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[12px] text-slate-400">
                            {part.materialNote}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              <div className="mt-6 border-t border-white/12 pt-5">
                <AppLink
                  href={`/studio?model=${plinthModel}`}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[4px] bg-accent px-5 text-[13.5px] font-semibold text-white transition-colors hover:bg-accent-hover"
                >
                  Open load calculator &amp; layers
                  <ArrowRight size={15} aria-hidden="true" />
                </AppLink>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* BAND 4 — ARCHITECTURAL SEARCH BAR & PHOTO-LED DOSSIER GRID */}
      <section aria-labelledby="featured-heading" className="bg-bg py-20 md:py-28">
        <div className="mx-auto max-w-[1320px] space-y-12 px-5 sm:px-6 md:px-10">
          {/* Sleek Hairline Search Strip */}
          <form onSubmit={handleSubmit} className="surface-card p-6 md:p-8">
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-divider pb-4">
              <div className="section-kicker">Registry Lookup</div>
              <span className="text-[12.5px] text-text-2">
                Licensed civil &amp; structural practitioners across 7 countries
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
              <div className="md:col-span-3">
                <label htmlFor="home-country" className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.12em] text-text-2">
                  Country
                </label>
                <FormSelect
                  id="home-country"
                  value={countrySlug}
                  onChange={(e) => {
                    setCountrySlug(e.target.value);
                    setRegionSlug('');
                    setCitySlug('');
                  }}
                >
                  <option value="">All countries</option>
                  {countries.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </FormSelect>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="home-region" className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.12em] text-text-2">
                  Region
                </label>
                <FormSelect
                  id="home-region"
                  value={regionSlug}
                  onChange={(e) => {
                    setRegionSlug(e.target.value);
                    setCitySlug('');
                  }}
                >
                  <option value="">All regions</option>
                  {availableRegions.map((r) => (
                    <option key={r.id} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </FormSelect>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="home-city" className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.12em] text-text-2">
                  City
                </label>
                <FormSelect
                  id="home-city"
                  value={citySlug}
                  onChange={(e) => setCitySlug(e.target.value)}
                >
                  <option value="">All cities</option>
                  {availableCities.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </FormSelect>
              </div>

              <div className="md:col-span-3">
                <label htmlFor="home-query" className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.12em] text-text-2">
                  Keyword or ID
                </label>
                <FormInput
                  id="home-query"
                  type="text"
                  placeholder="Name, CE-103, specialty"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                />
              </div>

              <div className="flex gap-2 md:col-span-2">
                <PrimaryButton type="submit" className="flex-1">
                  Search
                </PrimaryButton>
                <button
                  type="button"
                  onClick={() => navigate(buildMapUrl())}
                  aria-label="Open on global map"
                  title="Open on global map"
                  className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[4px] border border-border bg-surface text-text transition-colors hover:border-text hover:text-accent cursor-pointer"
                >
                  <MapPin size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>

          {/* Section Header + Clean Underline Country Tabs */}
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-2">
                <div className="section-kicker">Verified Dossiers</div>
                <h2 id="featured-heading" className="heading-section text-[clamp(1.85rem,3.1vw,2.6rem)]">
                  Featured practitioners worldwide
                </h2>
              </div>
              <AppLink
                href="/browse"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-accent hover:text-accent-hover whitespace-nowrap"
              >
                View all {allEngineers.length} engineers
                <ArrowRight size={15} aria-hidden="true" />
              </AppLink>
            </div>

            <div
              className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border"
              role="group"
              aria-label="Filter featured engineers by country"
            >
              <button
                type="button"
                onClick={() => setActiveCountryFilter('all')}
                aria-pressed={activeCountryFilter === 'all'}
                className={`relative min-h-[44px] pb-3 text-[13.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  activeCountryFilter === 'all'
                    ? 'text-text font-semibold'
                    : 'text-text-2 hover:text-text'
                }`}
              >
                All ({allEngineers.length})
                {activeCountryFilter === 'all' && (
                  <motion.span
                    layoutId="home-country-underline"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-accent"
                  />
                )}
              </button>
              {countries.map((c) => {
                const count = countryCountMap.get(c.slug) ?? 0;
                if (count === 0) return null;
                const active = activeCountryFilter === c.slug;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveCountryFilter(c.slug)}
                    aria-pressed={active}
                    className={`relative min-h-[44px] pb-3 text-[13.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'text-text font-semibold'
                        : 'text-text-2 hover:text-text'
                    }`}
                  >
                    {c.name} ({count})
                    {active && (
                      <motion.span
                        layoutId="home-country-underline"
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-accent"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Photo-Led Engineer Dossier Cards */}
          {loading ? (
            <DirectoryGridSkeleton count={6} />
          ) : error ? (
            <p className="text-[15px] text-danger">{error}</p>
          ) : (
            <motion.div
              layout
              className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3"
            >
              <AnimatePresence mode="popLayout">
                {visibleFeatured.map((eng, idx) => {
                  const coverSrc = resolveEngineerCoverPhoto(
                    eng.coverPhotoUrl,
                    eng.primaryModel3dType,
                    eng.specialties,
                    eng.slug
                  );
                  return (
                    <motion.article
                      key={eng.id}
                      layout
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{
                        duration: 0.26,
                        delay: Math.min(idx * 0.04, 0.2),
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="directory-card group flex flex-col overflow-hidden"
                    >
                      <AppLink
                        href={`/engineers/${eng.slug}`}
                        className="relative block overflow-hidden border-b border-border bg-[#0B111C]"
                      >
                        <ProjectCoverImage
                          src={coverSrc}
                          alt={`${eng.notableWork || eng.headline} by ${eng.fullName}`}
                          className="image-zoom aspect-[16/10] w-full object-cover group-hover:scale-[1.04]"
                        />
                        <div className="absolute left-3.5 top-3.5 rounded-[2px] bg-[#0B111C]/82 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white backdrop-blur-sm">
                          {eng.engineerCode || `ENG-${String(idx + 1).padStart(2, '0')}`}
                        </div>
                        {eng.has3dModel && (
                          <div className="absolute right-3.5 bottom-3.5 rounded-[2px] bg-[#0B111C]/82 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#FF9B75] backdrop-blur-sm">
                            3D Model
                          </div>
                        )}
                      </AppLink>

                      <div className="flex flex-1 flex-col justify-between p-6">
                        <div className="space-y-3.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <UserAvatar
                                fullName={eng.fullName}
                                avatarUrl={eng.avatarUrl}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <h3 className="truncate font-display text-[18px] font-medium leading-tight text-text">
                                  <AppLink
                                    href={`/engineers/${eng.slug}`}
                                    className="hover:text-accent"
                                  >
                                    {eng.fullName}
                                  </AppLink>
                                </h3>
                                <div className="mt-0.5 truncate text-[12.5px] text-text-2">
                                  {eng.cityName}, {eng.countryName} · {eng.yearsExperience} yrs
                                </div>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="font-mono-tabular text-[15px] font-semibold text-accent">
                                {eng.score.toFixed(1)}
                              </div>
                            </div>
                          </div>

                          <p className="line-clamp-2 text-[14px] leading-relaxed text-text">
                            {eng.notableWork || eng.headline}
                          </p>

                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-text-2">
                            <span className="truncate font-mono uppercase tracking-[0.08em]">
                              {eng.specialties
                                .slice(0, 2)
                                .map((sp) => SPECIALTY_LABELS[sp as keyof typeof SPECIALTY_LABELS] || sp)
                                .join(' · ')}
                            </span>
                            {eng.verificationStatus === 'VERIFIED' && <VerifiedBadge />}
                          </div>
                        </div>

                        <div className="mt-5 flex items-center justify-between border-t border-divider pt-4 text-[13px]">
                          <span className="font-mono-tabular text-text-2">
                            {eng.builtCount > 0
                              ? `${eng.builtCount} built · ${eng.reviewCount} rev`
                              : `${eng.projectCount} designs`}
                          </span>
                          <AppLink
                            href={`/engineers/${eng.slug}`}
                            className="inline-flex min-h-[36px] items-center gap-1 font-semibold text-text hover:text-accent"
                          >
                            Inspect dossier
                            <ArrowRight
                              size={14}
                              aria-hidden="true"
                              className="transition-transform duration-200 group-hover:translate-x-0.5"
                            />
                          </AppLink>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          )}
        </div>
      </section>

      {/* BAND 5 — MONUMENTAL TOP-5 GLOBAL INDEX */}
      <section
        aria-labelledby="top-five-heading"
        className="border-t border-border bg-surface py-20 md:py-28"
      >
        <div className="mx-auto max-w-[1320px] space-y-10 px-5 sm:px-6 md:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-text pb-6">
            <div className="space-y-2">
              <div className="section-kicker">Global Index</div>
              <h2 id="top-five-heading" className="heading-section text-[clamp(1.85rem,3.1vw,2.6rem)]">
                Top 5 ranked practitioners
              </h2>
            </div>
            <AppLink
              href="/rankings"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-semibold text-accent hover:text-accent-hover whitespace-nowrap"
            >
              Open full scope rankings
              <ArrowRight size={15} aria-hidden="true" />
            </AppLink>
          </div>

          {!loading && !error && topFive.length > 0 && (
            <div className="divide-y divide-divider border-b border-divider">
              {topFive.map((eng, idx) => {
                const coverSrc = resolveEngineerCoverPhoto(
                  eng.coverPhotoUrl,
                  eng.primaryModel3dType,
                  eng.specialties,
                  eng.slug
                );
                const pct = Math.max(20, Math.round((eng.score / maxScore) * 100));
                return (
                  <AppLink
                    key={eng.id}
                    href={`/engineers/${eng.slug}`}
                    className="group grid grid-cols-1 items-center gap-5 py-6 transition-colors hover:bg-bg/70 md:grid-cols-12 md:px-3"
                  >
                    <div className="flex items-center gap-5 md:col-span-5">
                      <span className="font-display text-[36px] font-medium leading-none tracking-[-0.04em] text-text/30 transition-colors group-hover:text-accent font-mono-tabular md:text-[42px]">
                        0{idx + 1}
                      </span>
                      <div className="hidden h-14 w-24 shrink-0 overflow-hidden rounded-[3px] border border-border bg-[#0B111C] sm:block">
                        <ProjectCoverImage
                          src={coverSrc}
                          alt={eng.fullName}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-[19px] font-medium text-text group-hover:text-accent">
                            {eng.fullName}
                          </span>
                          {eng.verificationStatus === 'VERIFIED' && <VerifiedBadge />}
                        </div>
                        <div className="truncate text-[13px] text-text-2">
                          {eng.headline}
                        </div>
                      </div>
                    </div>

                    <div className="text-[13.5px] text-text-2 md:col-span-3">
                      {eng.cityName}, {eng.countryName}
                    </div>

                    <div className="flex items-center gap-4 md:col-span-3">
                      <div className="h-[3px] flex-1 bg-border">
                        <div
                          className="h-full bg-accent transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono-tabular text-[16px] font-semibold text-text">
                        {eng.score.toFixed(1)}
                      </span>
                    </div>

                    <div className="hidden justify-end md:col-span-1 md:flex">
                      <ArrowRight
                        size={16}
                        className="text-text-2 transition-transform group-hover:translate-x-1 group-hover:text-accent"
                        aria-hidden="true"
                      />
                    </div>
                  </AppLink>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
