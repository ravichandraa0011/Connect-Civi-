import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Box, Check, Layers, MapPin, Star, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import {
  EngineerReviewModule,
  type ProfileReviewItem,
  type ReviewEligibility,
} from '../components/EngineerReviewModule.tsx';
import { Project3DViewer } from '../components/Project3DViewer.tsx';

const EngineerMap = lazy(() =>
  import('../components/EngineerMap.tsx').then((m) => ({ default: m.EngineerMap }))
);
import {
  LoadingState,
  PrimaryButton,
  ProjectKindLabel,
  UserAvatar,
  VerifiedBadge,
  resolveProjectMediaUrl,
} from '../components/UiPrimitives.tsx';
import { SPECIALTY_LABELS, type ProjectKind } from '../lib/domain.ts';
import { computeRatingSummary } from '../lib/reviews.ts';
import {
  buildProjectGlobalMapUrl,
  buildProjectMapMarker,
  formatCoordinates,
  resolveProjectCoordinates,
} from '../lib/projectMap.ts';
import type { StructureId } from '../lib/studio3d.ts';

interface ProjectItem {
  id: string;
  kind: ProjectKind;
  title: string;
  description: string;
  projectType: string;
  year: number;
  cityName: string;
  citySlug?: string;
  regionName?: string;
  countryName?: string;
  countrySlug?: string;
  latitude?: number;
  longitude?: number;
  model3dType: StructureId | null;
  photos: Array<{ id: string; storageKey: string; width: number; height: number }>;
}

type ReviewItem = ProfileReviewItem;

interface EngineerDetail {
  id: string;
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  slug: string;
  engineerCode: string | null;
  headline: string;
  bio: string | null;
  yearsExperience: number;
  specialties: string[];
  publicLatitude: number;
  publicLongitude: number;
  licenseNumber: string | null;
  licenseAuthority: string | null;
  verificationStatus: string;
  score: number;
  rankCity: number | null;
  rankRegion: number | null;
  rankCountry: number | null;
  rankWorld: number | null;
  cityName: string;
  regionName: string;
  countryName: string;
  completedHiresCount: number;
  serviceCities: Array<{ id: string; name: string; slug: string }>;
}

export function EngineerProfilePage({ slug }: { slug: string }) {
  const { user, apiFetch } = useAuth();
  const { searchParams, navigate } = useRouter();
  const tabParam = searchParams.get('tab');
  const projectParam = searchParams.get('project');
  const activeTab =
    tabParam === 'reviews' || tabParam === 'about' ? tabParam : 'portfolio';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [engineer, setEngineer] = useState<EngineerDetail | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [reviewEligibility, setReviewEligibility] = useState<ReviewEligibility | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(projectParam);
  const [open3dIds, setOpen3dIds] = useState<Record<string, boolean>>({});
  const [openMapIds, setOpenMapIds] = useState<Record<string, boolean>>({});

  const loadProfile = (silent = false) => {
    if (!silent) setLoading(true);
    apiFetch(`/api/engineers/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Engineer profile not found.');
        return res.json();
      })
      .then((data) => {
        setEngineer(data.engineer);
        setProjects(data.projects || []);
        setReviews(data.reviews || []);
        setReviewEligibility(data.reviewEligibility || null);
        setOpenMapIds({});
        // Automatically expand 3D model on the lead built project for immediate inspection
        const firstBuiltWith3d = (data.projects || []).find(
          (p: ProjectItem) => p.kind === 'BUILT' && p.model3dType
        );
        if (firstBuiltWith3d) {
          setOpen3dIds({ [firstBuiltWith3d.id]: true });
        } else {
          setOpen3dIds({});
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load engineer.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProfile();
  }, [slug, user?.id, user?.emailVerified]);

  const ratingSummary = useMemo(() => computeRatingSummary(reviews), [reviews]);
  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const projectMapDataById = useMemo(() => {
    const map = new Map<
      string,
      {
        coords: { latitude: number; longitude: number };
        markers: ReturnType<typeof buildProjectMapMarker>[];
        center: [number, number];
        globalMapUrl: string;
      }
    >();
    if (!engineer) return map;
    for (const proj of projects) {
      const coords = resolveProjectCoordinates(proj, engineer);
      const marker = buildProjectMapMarker(proj, engineer);
      map.set(proj.id, {
        coords,
        markers: [marker],
        center: [coords.latitude, coords.longitude],
        globalMapUrl: buildProjectGlobalMapUrl(proj),
      });
    }
    return map;
  }, [projects, engineer]);

  const aboutMapMarkers = useMemo(() => {
    if (!engineer) return [];
    return [
      {
        id: engineer.id,
        slug: engineer.slug,
        fullName: engineer.fullName,
        avatarUrl: engineer.avatarUrl,
        cityName: engineer.cityName,
        countryName: engineer.countryName,
        score: engineer.score,
        latitude: engineer.publicLatitude,
        longitude: engineer.publicLongitude,
      },
    ];
  }, [engineer]);

  const aboutMapCenter = useMemo<[number, number]>(
    () =>
      engineer ? [engineer.publicLatitude, engineer.publicLongitude] : [24.0, 15.0],
    [engineer]
  );

  if (loading) return <LoadingState />;
  if (error || !engineer) {
    return (
      <div className="surface-card max-w-[540px] space-y-4 p-7 md:p-8">
        <div className="section-kicker">Directory Record</div>
        <h1 className="heading-section text-text">Engineer not found</h1>
        <p className="text-[15px] leading-relaxed text-text-2">{error || 'This profile is unavailable.'}</p>
        <AppLink
          href="/browse"
          className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-bg px-4 text-[14px] font-semibold text-accent hover:border-accent"
        >
          Back to directory
        </AppLink>
      </div>
    );
  }

  const canHire = !user || (user.role === 'CLIENT' && user.id !== engineer.userId);
  const builtProjects = projects.filter((p) => p.kind === 'BUILT');
  const homeDesignPlans = projects.filter((p) => p.kind === 'SAMPLE_PLAN');
  const isNewEngineerWithHomeDesigns =
    builtProjects.length === 0 && homeDesignPlans.length >= 5;

  return (
    <div className="space-y-10 md:space-y-14">
      <section className="surface-card p-6 md:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 items-start gap-4 sm:gap-6">
            <UserAvatar
              fullName={engineer.fullName}
              avatarUrl={engineer.avatarUrl}
              size="xl"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                {engineer.engineerCode && (
                  <span className="font-mono-tabular text-[13px] font-semibold text-text-2">
                    {engineer.engineerCode}
                  </span>
                )}
                <h1 className="heading-page text-text">
                  {engineer.fullName}
                </h1>
                {engineer.verificationStatus === 'VERIFIED' && <VerifiedBadge />}
              </div>
              <p className="mt-2 max-w-[65ch] text-[16px] leading-relaxed text-text">{engineer.headline}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[14px] text-text-2">
                <span>
                  {engineer.cityName}, {engineer.regionName}, {engineer.countryName}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="font-mono-tabular">{engineer.yearsExperience} years experience</span>
                {ratingSummary.averageRating !== null && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                    <button
                      type="button"
                      onClick={() => navigate(`/engineers/${engineer.slug}?tab=reviews`, true)}
                      className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 font-mono-tabular font-semibold text-text hover:text-accent cursor-pointer"
                    >
                      <Star size={14} aria-hidden="true" className="fill-[#D97706] text-[#D97706]" />
                      {ratingSummary.averageRating.toFixed(1)} ({ratingSummary.totalCount}{' '}
                      {ratingSummary.totalCount === 1 ? 'review' : 'reviews'})
                    </button>
                  </>
                )}
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="font-mono-tabular font-semibold text-text">
                  Score {engineer.score.toFixed(1)}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="font-mono-tabular">
                  {engineer.rankCity ? `#${engineer.rankCity} in ${engineer.cityName}` : 'Unranked'}
                  {engineer.rankWorld ? ` · #${engineer.rankWorld} worldwide` : ''}
                </span>
              </div>
            </div>
          </div>

          {canHire && (
            <div className="flex w-full shrink-0 flex-col sm:flex-row sm:items-center gap-3 lg:w-auto">
              <button
                type="button"
                onClick={() => navigate(`/engineers/${engineer.slug}?tab=reviews`, true)}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-[4px] border border-border bg-surface px-4 text-[14px] font-medium text-text hover:border-[#94A3B8] hover:bg-bg whitespace-nowrap cursor-pointer transition-colors"
              >
                <Star size={15} className="fill-[#D97706] text-[#D97706]" aria-hidden="true" />
                Write a review
              </button>
              <PrimaryButton
                onClick={() =>
                  navigate(
                    selectedProject
                      ? `/hire/${engineer.slug}?project=${encodeURIComponent(selectedProject.id)}`
                      : `/hire/${engineer.slug}`
                  )
                }
                className="w-full sm:w-auto whitespace-nowrap"
              >
                {selectedProject ? 'Hire for selected project' : 'Send hire request'}
              </PrimaryButton>
            </div>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-2.5 border-b border-border pb-4" role="tablist">
        {(['portfolio', 'reviews', 'about'] as const).map((tab) => {
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => navigate(`/engineers/${engineer.slug}?tab=${tab}`, true)}
              className={`relative min-h-[44px] rounded-[4px] border px-5 text-[14px] font-medium capitalize cursor-pointer transition-colors ${
                isActive
                  ? 'border-accent text-surface'
                  : 'border-border bg-surface text-text hover:bg-bg'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="profile-tab-active"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-[4px] bg-accent"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">
                {tab === 'portfolio'
                  ? `Portfolio (${projects.length})`
                  : tab === 'reviews'
                    ? `Reviews (${reviews.length})`
                    : 'About & Location'}
              </span>
            </button>
          );
        })}
      </div>

      {activeTab === 'portfolio' && (
          <motion.section
            key="tab-portfolio"
            aria-label="Engineer portfolio"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-8"
          >
            {isNewEngineerWithHomeDesigns && (
              <div className="surface-card border-accent/30 bg-accent-tint p-6 md:p-7">
                <div className="flex items-center gap-2.5 text-[16px] font-semibold text-text">
                  <Layers size={18} className="text-accent shrink-0" aria-hidden="true" />
                  New Engineer — Home Design Showcase ({homeDesignPlans.length} Residential Concepts)
                </div>
                <p className="mt-2 max-w-[65ch] text-[14px] leading-relaxed text-text-2">
                  This licensed engineer has not posted completed site structures yet and showcases {homeDesignPlans.length} architectural home design plans with structural models below.
                </p>
              </div>
            )}

            <AnimatePresence initial={false}>
              {selectedProject && (
                <motion.div
                  key={selectedProject.id}
                  data-testid="selected-project-bar"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="surface-card flex flex-wrap items-center justify-between gap-4 border-accent bg-accent-tint p-5 md:p-6"
                >
              <div className="min-w-0">
                <div className="section-kicker !text-accent">
                  Selected Project Reference
                </div>
                <div className="mt-1 truncate text-[16px] font-semibold text-text">
                  {selectedProject.title}{' '}
                  <span className="font-mono-tabular text-[13px] font-normal text-text-2">
                    ({selectedProject.year} · {selectedProject.cityName})
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {canHire && (
                  <AppLink
                    href={`/hire/${engineer.slug}?project=${encodeURIComponent(selectedProject.id)}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-accent px-4 text-[13px] font-semibold text-surface hover:bg-accent-hover whitespace-nowrap"
                  >
                    Request similar project
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </AppLink>
                )}
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/engineers/${engineer.slug}?tab=reviews&project=${encodeURIComponent(selectedProject.id)}`,
                      true
                    )
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-border bg-surface px-4 text-[13px] font-medium text-text hover:border-accent hover:text-accent cursor-pointer whitespace-nowrap"
                >
                  Review this project
                </button>
                {selectedProject.model3dType && (
                  <AppLink
                    href={`/studio?project=${encodeURIComponent(selectedProject.id)}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-border bg-surface px-4 text-[13px] font-medium text-text hover:border-accent hover:text-accent whitespace-nowrap"
                  >
                    Open in 3D Studio
                  </AppLink>
                )}
                <button
                  type="button"
                  aria-label="Clear selected project"
                  onClick={() => setSelectedProjectId(null)}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-border bg-surface text-text-2 hover:text-text cursor-pointer"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
                  </motion.div>
              )}
            </AnimatePresence>

          {projects.length === 0 ? (
            <div className="surface-card p-6 md:p-8 text-[15px] text-text-2">
              No approved projects or home designs are listed yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:gap-8 md:grid-cols-2">
              {projects.map((proj, idx) => {
                const isSelected = selectedProjectId === proj.id;
                const is3dOpen = Boolean(open3dIds[proj.id]);
                const isMapOpen = Boolean(openMapIds[proj.id]);
                const isFeaturedWide =
                  projects.length === 1 || (projects.length % 2 === 1 && idx === 0);
                const showWideSplit =
                  isFeaturedWide && ((is3dOpen && Boolean(proj.model3dType)) || isMapOpen);
                const projectMapEntry = projectMapDataById.get(proj.id);
                const projectCoords = projectMapEntry
                  ? projectMapEntry.coords
                  : resolveProjectCoordinates(proj, engineer);
                const projectMarkers = projectMapEntry
                  ? projectMapEntry.markers
                  : [buildProjectMapMarker(proj, engineer)];
                const projectCenter: [number, number] = projectMapEntry
                  ? projectMapEntry.center
                  : [projectCoords.latitude, projectCoords.longitude];
                const globalMapUrl = projectMapEntry
                  ? projectMapEntry.globalMapUrl
                  : buildProjectGlobalMapUrl(proj);
                const locationLabel = [
                  proj.cityName,
                  proj.regionName || engineer.regionName,
                  proj.countryName || engineer.countryName,
                ]
                  .filter(Boolean)
                  .join(', ');

                const metaAndActions = (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <ProjectKindLabel kind={proj.kind} />
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono-tabular text-[13px] text-text-2">
                          {proj.year} · {proj.cityName}
                        </span>
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() =>
                            setSelectedProjectId((prev) => (prev === proj.id ? null : proj.id))
                          }
                          className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-[4px] border px-3 text-[12px] font-medium cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-accent bg-accent text-surface'
                              : 'border-border bg-bg text-text-2 hover:border-accent hover:text-accent'
                          }`}
                        >
                          {isSelected && <Check size={13} aria-hidden="true" />}
                          {isSelected ? 'Selected' : 'Select project'}
                        </button>
                      </div>
                    </div>
                    <h2
                      className={`font-display font-semibold leading-snug text-text ${
                        isFeaturedWide ? 'text-[26px] md:text-[28px]' : 'text-[21px]'
                      }`}
                    >
                      <AppLink
                        href={`/engineers/${engineer.slug}/projects/${proj.id}`}
                        className="hover:text-accent"
                      >
                        {proj.title}
                      </AppLink>
                    </h2>
                    <p className="text-[14px] md:text-[15px] leading-relaxed text-text-2">
                      {proj.description}
                    </p>
                  </div>
                );

                const actionRow = (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-divider pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {proj.model3dType && (
                        <button
                          type="button"
                          aria-expanded={is3dOpen}
                          onClick={() =>
                            setOpen3dIds((prev) => ({ ...prev, [proj.id]: !prev[proj.id] }))
                          }
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-border bg-bg px-3.5 text-[13px] font-medium text-text hover:border-[#94A3B8] cursor-pointer"
                        >
                          <Box size={14} className="text-accent" aria-hidden="true" />
                          {is3dOpen ? 'Hide 3D structural model' : 'Inspect 3D structural model'}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-expanded={isMapOpen}
                        data-testid={`show-on-map-${proj.id}`}
                        onClick={() =>
                          setOpenMapIds((prev) => ({ ...prev, [proj.id]: !prev[proj.id] }))
                        }
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border px-3.5 text-[13px] font-medium cursor-pointer ${
                          isMapOpen
                            ? 'border-accent bg-accent-tint text-accent'
                            : 'border-border bg-bg text-text hover:border-[#94A3B8]'
                        }`}
                      >
                        <MapPin size={14} className="text-accent" aria-hidden="true" />
                        {isMapOpen ? 'Hide map' : 'Show on Map'}
                      </button>
                    </div>
                    <div className="flex items-center gap-4">
                      {canHire && (
                        <AppLink
                          href={`/hire/${engineer.slug}?project=${encodeURIComponent(proj.id)}`}
                          className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-accent hover:text-accent-hover whitespace-nowrap"
                        >
                          Request similar
                        </AppLink>
                      )}
                      <AppLink
                        href={`/engineers/${engineer.slug}/projects/${proj.id}`}
                        className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-text-2 hover:text-text whitespace-nowrap"
                      >
                        Full post
                      </AppLink>
                    </div>
                  </div>
                );

                const photoBlock = proj.photos[0] ? (
                  <AppLink
                    href={`/engineers/${engineer.slug}/projects/${proj.id}`}
                    className="block overflow-hidden rounded-[4px] border border-divider bg-bg"
                  >
                    <img
                      src={resolveProjectMediaUrl(proj.photos[0].storageKey)}
                      alt={proj.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className={`image-zoom w-full object-cover group-hover:scale-[1.03] ${
                        isFeaturedWide && !showWideSplit
                          ? 'aspect-[16/9] max-h-[520px]'
                          : 'aspect-[4/3]'
                      }`}
                    />
                  </AppLink>
                ) : null;

                const viewer3dBlock = (
                  <AnimatePresence initial={false}>
                    {is3dOpen && proj.model3dType && (
                      <motion.div
                        key={`3d-${proj.id}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="w-full"
                      >
                        <Project3DViewer
                          model3dType={proj.model3dType}
                          heightClass={showWideSplit ? 'h-[350px] lg:h-[380px]' : 'h-[290px]'}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                );

                const mapBlock = (
                  <AnimatePresence initial={false}>
                    {isMapOpen && (
                      <motion.div
                        key={`map-${proj.id}`}
                        data-testid={`project-mini-map-${proj.id}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="space-y-3 rounded-[6px] border border-border bg-bg p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[13px] font-medium text-text">
                            <MapPin size={14} className="shrink-0 text-accent" aria-hidden="true" />
                            <span>{locationLabel}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono-tabular text-[12px] text-text-2">
                              {formatCoordinates(projectCoords.latitude, projectCoords.longitude)}
                            </span>
                            <AppLink
                              href={globalMapUrl}
                              className="text-[12px] font-semibold text-accent hover:text-accent-hover"
                            >
                              Global Map
                            </AppLink>
                          </div>
                        </div>
                        <Suspense
                          fallback={
                            <div
                              className={`flex w-full items-center justify-center surface-card text-[14px] text-text-2 ${
                                showWideSplit && !is3dOpen ? 'h-[340px]' : 'h-[220px]'
                              }`}
                            >
                              Loading map...
                            </div>
                          }
                        >
                          <EngineerMap
                            engineers={projectMarkers}
                            center={projectCenter}
                            zoom={12}
                            selectedId={proj.id}
                            onSelectEngineer={(targetSlug) => navigate(`/engineers/${targetSlug}`)}
                            heightClass={showWideSplit && !is3dOpen ? 'h-[340px]' : 'h-[220px]'}
                          />
                        </Suspense>
                      </motion.div>
                    )}
                  </AnimatePresence>
                );

                if (isFeaturedWide) {
                  return (
                    <article
                      key={proj.id}
                      className={`directory-card group md:col-span-2 p-6 md:p-8 space-y-6 transition-all ${
                        isSelected ? 'border-accent ring-1 ring-accent/25' : ''
                      }`}
                    >
                      <div
                        className={
                          showWideSplit
                            ? 'grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8 lg:items-start'
                            : 'space-y-5'
                        }
                      >
                        <div className={showWideSplit ? 'lg:col-span-6 space-y-5' : 'space-y-5'}>
                          {photoBlock}
                          {metaAndActions}
                        </div>

                        {showWideSplit && (
                          <div className="lg:col-span-6 space-y-4">
                            {is3dOpen && proj.model3dType ? viewer3dBlock : mapBlock}
                          </div>
                        )}
                      </div>

                      {actionRow}

                      {showWideSplit && is3dOpen && proj.model3dType && isMapOpen && mapBlock}
                    </article>
                  );
                }

                return (
                  <article
                    key={proj.id}
                    className={`directory-card group flex flex-col justify-between p-6 md:p-8 space-y-5 transition-all ${
                      isSelected ? 'border-accent ring-1 ring-accent/25' : ''
                    }`}
                  >
                    <div className="space-y-4">
                      {photoBlock}
                      {metaAndActions}
                    </div>

                    <div className="space-y-4">
                      {actionRow}
                      {viewer3dBlock}
                      {mapBlock}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          </motion.section>
        )}

        {activeTab === 'reviews' && (
          <motion.div
            key="tab-reviews"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <EngineerReviewModule
              engineerName={engineer.fullName}
              engineerSlug={engineer.slug}
              engineerUserId={engineer.userId}
              completedHiresCount={engineer.completedHiresCount}
              portfolioProjects={projects.map((p) => ({
                id: p.id,
                title: p.title,
                projectType: p.projectType,
                year: p.year,
                cityName: p.cityName,
                kind: p.kind,
              }))}
              initialProjectId={projectParam || selectedProjectId}
              reviews={reviews}
              eligibility={reviewEligibility}
              onRefreshProfile={() => loadProfile(true)}
            />
          </motion.div>
        )}

        {activeTab === 'about' && (
          <motion.section
            key="tab-about"
            aria-label="About engineer"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 gap-6 md:gap-8 md:grid-cols-2"
          >
            <div className="surface-card space-y-5 p-6 md:p-8">
              <div>
                <div className="section-kicker">Practice Profile</div>
                <h2 className="heading-section mt-1.5 text-text">Credentials and practice</h2>
              </div>
              {engineer.bio && <p className="text-[15px] leading-relaxed text-text">{engineer.bio}</p>}
              <dl className="space-y-3 border-t border-divider pt-4 text-[14px]">
                <div className="flex justify-between gap-4">
                  <dt className="text-text-2">Directory ID</dt>
                  <dd className="font-mono-tabular font-medium">{engineer.engineerCode || 'Verified'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-2">License number</dt>
                  <dd className="font-mono-tabular font-medium">{engineer.licenseNumber || 'Not listed'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-2">Issuing authority</dt>
                  <dd className="font-medium text-right">{engineer.licenseAuthority || 'Not listed'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-2">Completed hires</dt>
                  <dd className="font-mono-tabular font-medium">{engineer.completedHiresCount}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-2">Specialties</dt>
                  <dd className="font-medium text-right">
                    {engineer.specialties
                      .map((s) => SPECIALTY_LABELS[s as keyof typeof SPECIALTY_LABELS] || s)
                      .join(', ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-2">Service cities</dt>
                  <dd className="font-medium text-right">
                    {engineer.serviceCities.length > 0
                      ? engineer.serviceCities.map((c) => c.name).join(', ')
                      : engineer.cityName}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="surface-card overflow-hidden p-3">
              <Suspense
                fallback={
                  <div className="flex h-[340px] w-full items-center justify-center surface-card text-[14px] text-text-2">
                    Loading map...
                  </div>
                }
              >
                <EngineerMap
                  engineers={aboutMapMarkers}
                  center={aboutMapCenter}
                  zoom={11}
                  selectedId={engineer.id}
                  heightClass="h-[340px]"
                />
              </Suspense>
            </div>
          </motion.section>
        )}
    </div>
  );
}

export function ProjectDetailPage({
  slug,
  projectId,
}: {
  slug: string;
  projectId: string;
}) {
  const { navigate } = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    engineer: {
      slug: string;
      fullName: string;
      avatarUrl: string | null;
      engineerCode?: string | null;
      publicLatitude?: number;
      publicLongitude?: number;
      score?: number;
    };
    project: ProjectItem & { regionName: string; countryName: string };
    photos: Array<{ id: string; storageKey: string; width: number; height: number }>;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/engineers/${encodeURIComponent(slug)}/projects/${encodeURIComponent(projectId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Project not found.');
        return res.json();
      })
      .then((d) => setData(d))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load project.'))
      .finally(() => setLoading(false));
  }, [slug, projectId]);

  const projectMapInfo = useMemo(() => {
    if (!data) return null;
    const coords = resolveProjectCoordinates(data.project, {
      publicLatitude: data.engineer.publicLatitude ?? 0,
      publicLongitude: data.engineer.publicLongitude ?? 0,
    });
    const marker = buildProjectMapMarker(data.project, {
      slug: data.engineer.slug,
      avatarUrl: data.engineer.avatarUrl,
      regionName: data.project.regionName,
      countryName: data.project.countryName,
      publicLatitude: data.engineer.publicLatitude ?? coords.latitude,
      publicLongitude: data.engineer.publicLongitude ?? coords.longitude,
      score: data.engineer.score ?? 9.0,
    });
    return {
      coords,
      markers: [marker],
      center: [coords.latitude, coords.longitude] as [number, number],
      globalMapUrl: buildProjectGlobalMapUrl(data.project),
    };
  }, [data]);

  if (loading) return <LoadingState />;
  if (error || !data || !projectMapInfo) {
    return (
      <div className="surface-card max-w-[540px] space-y-4 p-7 md:p-8">
        <div className="section-kicker">Project Record</div>
        <h1 className="heading-section text-text">Project not found</h1>
        <AppLink
          href={`/engineers/${slug}`}
          className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-bg px-4 text-[14px] font-semibold text-accent hover:border-accent"
        >
          Back to engineer profile
        </AppLink>
      </div>
    );
  }

  const { coords, markers, center, globalMapUrl } = projectMapInfo;

  return (
    <div className="space-y-10 md:space-y-12">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[13px] text-text-2">
        <AppLink href="/browse" className="hover:text-text">
          Directory
        </AppLink>
        <span>/</span>
        <AppLink href={`/engineers/${data.engineer.slug}`} className="hover:text-text">
          {data.engineer.fullName}
        </AppLink>
        <span>/</span>
        <span className="truncate text-text">{data.project.title}</span>
      </nav>

      <div className="surface-card p-6 md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <ProjectKindLabel kind={data.project.kind} />
              <span className="font-mono-tabular text-[13px] text-text-2">
                {data.project.year} · {data.project.cityName}, {data.project.regionName}, {data.project.countryName}
              </span>
            </div>
            <h1 className="heading-page text-text">
              {data.project.title}
            </h1>
            <p className="max-w-[65ch] text-[15px] leading-relaxed text-text-2">{data.project.description}</p>
          </div>

          <div className="flex w-full shrink-0 flex-wrap items-center gap-3 md:w-auto">
            {data.project.model3dType && (
              <AppLink
                href={`/studio?project=${encodeURIComponent(data.project.id)}`}
                className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-[4px] border border-border bg-surface px-4 text-[14px] font-medium text-text hover:border-[#94A3B8] hover:bg-bg whitespace-nowrap"
              >
                <Box size={15} className="text-accent" aria-hidden="true" />
                Open in 3D Studio
              </AppLink>
            )}
            <AppLink
              href={`/hire/${data.engineer.slug}?project=${encodeURIComponent(data.project.id)}`}
              className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-[4px] bg-accent px-5 text-[14px] font-semibold text-surface hover:bg-accent-hover whitespace-nowrap"
            >
              Request similar project
              <ArrowUpRight size={15} aria-hidden="true" />
            </AppLink>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-3 border-t border-divider pt-5">
          <UserAvatar
            fullName={data.engineer.fullName}
            avatarUrl={data.engineer.avatarUrl}
            size="sm"
          />
          <AppLink href={`/engineers/${data.engineer.slug}`} className="text-[14px] font-semibold text-accent hover:text-accent-hover">
            View all work by {data.engineer.fullName}
          </AppLink>
        </div>
      </div>

      {data.project.model3dType && data.photos.length === 1 ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-6">
            <img
              src={resolveProjectMediaUrl(data.photos[0].storageKey)}
              alt={data.project.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="aspect-[4/3] w-full rounded-[6px] border border-border bg-surface object-cover"
            />
          </div>
          <div className="lg:col-span-6">
            <Project3DViewer
              model3dType={data.project.model3dType}
              heightClass="h-[340px] lg:h-[360px]"
            />
          </div>
        </div>
      ) : (
        <>
          {data.project.model3dType && (
            <Project3DViewer model3dType={data.project.model3dType} heightClass="h-[440px]" />
          )}

          {data.photos.length > 0 && (
            <div
              className={`grid grid-cols-1 gap-6 ${
                data.photos.length === 1 ? '' : 'md:grid-cols-2'
              }`}
            >
              {data.photos.map((photo) => (
                <img
                  key={photo.id}
                  src={resolveProjectMediaUrl(photo.storageKey)}
                  alt={data.project.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className={`w-full rounded-[6px] border border-border bg-surface object-cover ${
                    data.photos.length === 1 ? 'aspect-[16/9] max-h-[540px]' : 'aspect-[4/3]'
                  }`}
                />
              ))}
            </div>
          )}
        </>
      )}

      <section aria-label="Project site location" className="surface-card p-6 md:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="section-kicker">Geographic Reference</div>
            <div className="mt-1 flex items-center gap-2 text-[17px] font-semibold text-text">
              <MapPin size={16} className="text-accent shrink-0" aria-hidden="true" />
              Location &amp; Site Map — {data.project.cityName}, {data.project.regionName}, {data.project.countryName}
            </div>
          </div>
          <div className="flex items-center gap-4 text-[13px]">
            <span className="font-mono-tabular text-text-2">
              {formatCoordinates(coords.latitude, coords.longitude)}
            </span>
            <AppLink
              href={globalMapUrl}
              className="inline-flex min-h-[44px] items-center rounded-[4px] border border-border bg-bg px-3.5 font-semibold text-accent hover:border-accent"
            >
              Open in Global Map
            </AppLink>
          </div>
        </div>
        <Suspense
          fallback={
            <div className="flex h-[280px] w-full items-center justify-center surface-card text-[14px] text-text-2">
              Loading map...
            </div>
          }
        >
          <EngineerMap
            engineers={markers}
            center={center}
            zoom={12}
            selectedId={data.project.id}
            onSelectEngineer={(targetSlug) => navigate(`/engineers/${targetSlug}`)}
            heightClass="h-[280px]"
          />
        </Suspense>
      </section>
    </div>
  );
}
