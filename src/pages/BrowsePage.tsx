import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import { SPECIALTY_LABELS } from '../lib/domain.ts';
import {
  DirectoryGridSkeleton,
  ProjectCoverImage,
  UserAvatar,
  VerifiedBadge,
  resolveEngineerCoverPhoto,
} from '../components/UiPrimitives.tsx';
import { EngineerSearchBar } from '../components/EngineerSearchBar.tsx';
import {
  DirectorySortOption,
  filterAndSortDirectoryEngineers,
} from '../lib/engineerSearch.ts';

interface CountryRow {
  id: string;
  name: string;
  slug: string;
  engineerCount: number;
}

interface RegionRow {
  id: string;
  countryId: string;
  name: string;
  slug: string;
  engineerCount: number;
}

interface CityRow {
  id: string;
  regionId: string;
  name: string;
  slug: string;
  engineerCount: number;
}

interface EngineerRow {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  slug: string;
  engineerCode: string | null;
  headline: string;
  notableWork: string;
  yearsExperience: number;
  specialties: string[];
  cityName: string;
  regionName: string;
  countryName: string;
  verificationStatus: string;
  score: number;
  rankCity: number | null;
  reviewCount: number;
  averageRating: number | null;
  projectCount: number;
  builtCount: number;
  has3dModel: boolean;
  primaryModel3dType?: string | null;
  coverPhotoUrl?: string | null;
}

export function BrowsePage({
  countrySlug,
  regionSlug,
  citySlug,
}: {
  countrySlug?: string;
  regionSlug?: string;
  citySlug?: string;
}) {
  const { searchParams, navigate } = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [regions, setRegions] = useState<RegionRow[]>([]);
  const [cities, setCities] = useState<CityRow[]>([]);
  const [engineers, setEngineers] = useState<EngineerRow[]>([]);

  const [specialty, setSpecialty] = useState(searchParams.get('specialty') || '');
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [sortBy, setSortBy] = useState<DirectorySortOption>(
    (searchParams.get('sort') as DirectorySortOption) || 'score'
  );
  const [verifiedOnly, setVerifiedOnly] = useState(searchParams.get('verified') === 'true');
  const [topRankedOnly, setTopRankedOnly] = useState(searchParams.get('top_ranked') === 'true');
  const [with3dModelOnly, setWith3dModelOnly] = useState(searchParams.get('with3d') === 'true');

  const updateUrlParams = (
    newQ: string,
    newSpecialty: string,
    newSort: DirectorySortOption,
    newVerified: boolean,
    newTopRanked: boolean,
    newWith3d: boolean
  ) => {
    const params = new URLSearchParams(window.location.search);
    if (newQ.trim()) params.set('q', newQ.trim());
    else params.delete('q');

    if (newSpecialty) params.set('specialty', newSpecialty);
    else params.delete('specialty');

    if (newSort && newSort !== 'score') params.set('sort', newSort);
    else params.delete('sort');

    if (newVerified) params.set('verified', 'true');
    else params.delete('verified');

    if (newTopRanked) params.set('top_ranked', 'true');
    else params.delete('top_ranked');

    if (newWith3d) params.set('with3d', 'true');
    else params.delete('with3d');

    const newQueryStr = params.toString() ? `?${params.toString()}` : '';
    window.history.replaceState({}, '', window.location.pathname + newQueryStr);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (countrySlug) params.set('country', countrySlug);
    if (regionSlug) params.set('region', regionSlug);
    if (citySlug) params.set('city', citySlug);

    fetch(`/api/browse?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load browse results.');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setCountries(data.countries || []);
        setRegions(data.regions || []);
        setCities(data.cities || []);
        setEngineers(data.engineers || []);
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
  }, [countrySlug, regionSlug, citySlug]);

  const filteredEngineers = useMemo(() => {
    return filterAndSortDirectoryEngineers(engineers, {
      query: q,
      specialty,
      sortBy,
      verifiedOnly,
      topRankedOnly,
      with3dModelOnly,
    });
  }, [engineers, q, specialty, sortBy, verifiedOnly, topRankedOnly, with3dModelOnly]);

  const currentCountry = countries.find((c) => c.slug === countrySlug);
  const currentRegion = regions.find(
    (r) => r.slug === regionSlug && (!currentCountry || r.countryId === currentCountry.id)
  );
  const currentCity = cities.find(
    (c) => c.slug === citySlug && (!currentRegion || c.regionId === currentRegion.id)
  );

  const visibleRegions = currentCountry
    ? regions.filter((r) => r.countryId === currentCountry.id)
    : [];
  const visibleCities = currentRegion
    ? cities.filter((c) => c.regionId === currentRegion.id)
    : [];

  let pageTitle = 'Global practitioner directory';
  if (currentCity) {
    pageTitle = `Civil engineers in ${currentCity.name}`;
  } else if (currentRegion) {
    pageTitle = `Cities in ${currentRegion.name}`;
  } else if (currentCountry) {
    pageTitle = `Regions in ${currentCountry.name}`;
  }

  return (
    <div className="space-y-12 md:space-y-16">
      {/* Editorial Header & Breadcrumb */}
      <div className="space-y-4 border-b border-text/15 pb-8">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-text-2">
          <AppLink href="/browse" className="inline-flex min-h-[36px] items-center hover:text-accent">
            Countries
          </AppLink>
          {currentCountry && (
            <>
              <span>/</span>
              <AppLink href={`/browse/${currentCountry.slug}`} className="inline-flex min-h-[36px] items-center hover:text-accent">
                {currentCountry.name}
              </AppLink>
            </>
          )}
          {currentRegion && currentCountry && (
            <>
              <span>/</span>
              <AppLink
                href={`/browse/${currentCountry.slug}/${currentRegion.slug}`}
                className="inline-flex min-h-[36px] items-center hover:text-accent"
              >
                {currentRegion.name}
              </AppLink>
            </>
          )}
          {currentCity && (
            <>
              <span>/</span>
              <span className="font-semibold text-text">{currentCity.name}</span>
            </>
          )}
        </nav>

        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="space-y-2">
            <div className="section-kicker">Archive Index</div>
            <h1 className="heading-page">{pageTitle}</h1>
          </div>
          <button
            type="button"
            onClick={() => navigate('/map')}
            className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-[4px] border border-border bg-surface px-5 text-[13.5px] font-medium text-text transition-colors hover:border-text hover:bg-[#0B111C] hover:text-white md:self-auto cursor-pointer"
          >
            Open global map
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {loading ? (
        <DirectoryGridSkeleton count={6} />
      ) : error ? (
        <p className="text-[15px] text-danger">{error}</p>
      ) : (
        <>
          {/* Numbered Country Index Grid (replaces plain rectangles) */}
          {!countrySlug && (
            <section aria-label="Countries list" className="border-t border-l border-border bg-surface">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {countries.map((country, idx) => {
                  const isEmpty = country.engineerCount === 0;
                  return (
                    <AppLink
                      key={country.id}
                      href={`/browse/${country.slug}`}
                      className={`group flex flex-col justify-between border-r border-b border-border p-6 transition-colors duration-200 hover:bg-[#0B111C] hover:text-white ${
                        isEmpty ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="plate-index text-text-2 transition-colors group-hover:text-[#FF8C61]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-mono-tabular text-[18px] font-semibold text-accent transition-colors group-hover:text-white">
                          {country.engineerCount}
                        </span>
                      </div>
                      <div className="mt-6 flex items-end justify-between gap-2">
                        <div>
                          <div className="font-display text-[20px] font-medium leading-tight text-text transition-colors group-hover:text-white">
                            {country.name}
                          </div>
                          <div className="mt-1 text-[12px] text-text-2 transition-colors group-hover:text-slate-300">
                            {country.engineerCount === 0
                              ? 'Open for registration'
                              : country.engineerCount === 1
                                ? '1 verified dossier'
                                : `${country.engineerCount} verified dossiers`}
                          </div>
                        </div>
                        <ArrowRight
                          size={15}
                          className="mb-1 shrink-0 text-text-2 transition-all group-hover:translate-x-1 group-hover:text-[#FF8C61]"
                          aria-hidden="true"
                        />
                      </div>
                    </AppLink>
                  );
                })}
                {countries.length % 4 !== 0 && (
                  <AppLink
                    href="/signup"
                    className="group flex flex-col justify-between border-r border-b border-border bg-bg/60 p-6 transition-colors duration-200 hover:bg-accent hover:text-white"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="plate-index text-accent transition-colors group-hover:text-white/80">
                        {String(countries.length + 1).padStart(2, '0')}
                      </span>
                      <ArrowUpRight
                        size={16}
                        className="text-accent transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="mt-6">
                      <div className="font-display text-[20px] font-medium leading-tight text-text transition-colors group-hover:text-white">
                        Register practice
                      </div>
                      <div className="mt-1 text-[12px] text-text-2 transition-colors group-hover:text-white/85">
                        Join the global archive
                      </div>
                    </div>
                  </AppLink>
                )}
              </div>
            </section>
          )}

          {countrySlug && !regionSlug && (
            <section aria-label="Regions list" className="border-t border-l border-border bg-surface">
              {visibleRegions.length === 0 ? (
                <p className="p-6 text-[15px] text-text-2">No regions are listed in this country yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3">
                  {visibleRegions.map((region, idx) => (
                    <AppLink
                      key={region.id}
                      href={`/browse/${countrySlug}/${region.slug}`}
                      className="group flex flex-col justify-between border-r border-b border-border p-6 transition-colors hover:bg-[#0B111C] hover:text-white"
                    >
                      <div className="flex items-start justify-between">
                        <span className="plate-index text-text-2 group-hover:text-[#FF8C61]">
                          R-{String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-mono-tabular text-[16px] font-semibold text-accent group-hover:text-white">
                          {region.engineerCount}
                        </span>
                      </div>
                      <div className="mt-5 font-display text-[20px] font-medium text-text group-hover:text-white">
                        {region.name}
                      </div>
                    </AppLink>
                  ))}
                </div>
              )}
            </section>
          )}

          {countrySlug && regionSlug && !citySlug && (
            <section aria-label="Cities list" className="border-t border-l border-border bg-surface">
              {visibleCities.length === 0 ? (
                <p className="p-6 text-[15px] text-text-2">No cities are listed in this region yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3">
                  {visibleCities.map((city, idx) => (
                    <AppLink
                      key={city.id}
                      href={`/browse/${countrySlug}/${regionSlug}/${city.slug}`}
                      className="group flex flex-col justify-between border-r border-b border-border p-6 transition-colors hover:bg-[#0B111C] hover:text-white"
                    >
                      <div className="flex items-start justify-between">
                        <span className="plate-index text-text-2 group-hover:text-[#FF8C61]">
                          C-{String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-mono-tabular text-[16px] font-semibold text-accent group-hover:text-white">
                          {city.engineerCount}
                        </span>
                      </div>
                      <div className="mt-5 font-display text-[20px] font-medium text-text group-hover:text-white">
                        {city.name}
                      </div>
                    </AppLink>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Search & Photo-Led Engineer Dossiers */}
          <section aria-labelledby="engineers-list-heading" className="space-y-8 pt-2">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="section-kicker">Licensed Practitioners</div>
                <h2 id="engineers-list-heading" className="heading-section">
                  Dossiers ({filteredEngineers.length})
                </h2>
              </div>
            </div>

            <EngineerSearchBar
              query={q}
              onQueryChange={(val) => {
                setQ(val);
                updateUrlParams(val, specialty, sortBy, verifiedOnly, topRankedOnly, with3dModelOnly);
              }}
              specialty={specialty}
              onSpecialtyChange={(val) => {
                setSpecialty(val);
                updateUrlParams(q, val, sortBy, verifiedOnly, topRankedOnly, with3dModelOnly);
              }}
              sortBy={sortBy}
              onSortChange={(val) => {
                setSortBy(val);
                updateUrlParams(q, specialty, val, verifiedOnly, topRankedOnly, with3dModelOnly);
              }}
              verifiedOnly={verifiedOnly}
              onVerifiedOnlyChange={(val) => {
                setVerifiedOnly(val);
                updateUrlParams(q, specialty, sortBy, val, topRankedOnly, with3dModelOnly);
              }}
              topRankedOnly={topRankedOnly}
              onTopRankedOnlyChange={(val) => {
                setTopRankedOnly(val);
                updateUrlParams(q, specialty, sortBy, verifiedOnly, val, with3dModelOnly);
              }}
              with3dModelOnly={with3dModelOnly}
              onWith3dModelOnlyChange={(val) => {
                setWith3dModelOnly(val);
                updateUrlParams(q, specialty, sortBy, verifiedOnly, topRankedOnly, val);
              }}
              totalEngineersCount={engineers.length}
              filteredCount={filteredEngineers.length}
              onReset={() => {
                setQ('');
                setSpecialty('');
                setSortBy('score');
                setVerifiedOnly(false);
                setTopRankedOnly(false);
                setWith3dModelOnly(false);
                updateUrlParams('', '', 'score', false, false, false);
              }}
            />

            {filteredEngineers.length === 0 ? (
              <div className="surface-card p-10 text-center">
                <p className="font-display text-[22px] font-medium text-text">
                  No dossiers match your criteria
                </p>
                <p className="mt-2 text-[14px] text-text-2">
                  Try clearing your search query or toggling off a discipline filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    setSpecialty('');
                    setSortBy('score');
                    setVerifiedOnly(false);
                    setTopRankedOnly(false);
                    setWith3dModelOnly(false);
                    updateUrlParams('', '', 'score', false, false, false);
                  }}
                  className="mt-6 inline-flex min-h-[44px] items-center rounded-[4px] bg-accent px-5 text-[13.5px] font-semibold text-white hover:bg-accent-hover cursor-pointer"
                >
                  Reset all filters
                </button>
              </div>
            ) : (
              <motion.div
                layout
                className="grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3"
              >
                <AnimatePresence mode="popLayout">
                  {filteredEngineers.map((eng, idx) => {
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
                          duration: 0.24,
                          delay: Math.min(idx * 0.025, 0.16),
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
                            {eng.engineerCode || 'VERIFIED'}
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
                              <div className="shrink-0 font-mono-tabular text-[15px] font-semibold text-accent">
                                {eng.score.toFixed(1)}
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
                              {eng.rankCity ? `#${eng.rankCity} ${eng.cityName}` : `${eng.projectCount} posts`}
                            </span>
                            <AppLink
                              href={`/engineers/${eng.slug}`}
                              className="inline-flex min-h-[36px] items-center gap-1 font-semibold text-text hover:text-accent"
                            >
                              Open dossier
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
          </section>
        </>
      )}
    </div>
  );
}
