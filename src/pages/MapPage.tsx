import React, { useEffect, useState } from 'react';
import { ExternalLink, MapPin, Sparkles } from 'lucide-react';
import { AppLink, useRouter } from '../context/RouterContext.tsx';
import { EngineerMap } from '../components/EngineerMap.tsx';
import {
  FormInput,
  FormSelect,
  LoadingState,
  PrimaryButton,
  ProjectCoverImage,
  SecondaryButton,
  UserAvatar,
  VerifiedBadge,
  resolveEngineerCoverPhoto,
} from '../components/UiPrimitives.tsx';
import { SPECIALTIES, SPECIALTY_LABELS } from '../lib/domain.ts';
import type { GroundingSource } from '../lib/ai-helpers.ts';

interface EngineerMapItem {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  slug: string;
  engineerCode: string | null;
  headline: string;
  cityName: string;
  regionName: string;
  countryName: string;
  countrySlug: string;
  publicLatitude: number;
  publicLongitude: number;
  score: number;
  verificationStatus: string;
  specialties: string[];
  primaryModel3dType?: string | null;
  coverPhotoUrl?: string | null;
}

const REGION_PRESETS: Array<{ label: string; center: [number, number]; zoom: number }> = [
  { label: 'Global', center: [24.0, 15.0], zoom: 2 },
  { label: 'India', center: [19.0, 77.5], zoom: 5 },
  { label: 'North America', center: [39.0, -96.0], zoom: 4 },
  { label: 'Europe', center: [51.5, -0.1], zoom: 5 },
  { label: 'Middle East', center: [25.2, 55.2], zoom: 6 },
  { label: 'Japan & APAC', center: [20.0, 120.0], zoom: 4 },
];

export function MapPage() {
  const { searchParams, navigate } = useRouter();
  const [loading, setLoading] = useState(true);
  const [engineers, setEngineers] = useState<EngineerMapItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [specialty, setSpecialty] = useState(searchParams.get('specialty') || '');
  const [locationQuery, setLocationQuery] = useState(searchParams.get('q') || '');
  const [geocodeStatus, setGeocodeStatus] = useState<string | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([24.0, 15.0]);
  const [mapZoom, setMapZoom] = useState(2);

  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingText, setGroundingText] = useState<string | null>(null);
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);
  const [groundingNotice, setGroundingNotice] = useState<string | null>(null);
  const [groundingEngineer, setGroundingEngineer] = useState<EngineerMapItem | null>(null);
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    const params = new URLSearchParams();
    const country = searchParams.get('country');
    const region = searchParams.get('region');
    const city = searchParams.get('city');
    if (country) params.set('country', country);
    if (region) params.set('region', region);
    if (city) params.set('city', city);
    if (specialty) params.set('specialty', specialty);

    fetch(`/api/browse?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load engineers.');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const list: EngineerMapItem[] = data.engineers || [];
        setEngineers(list);
        if (list.length > 0 && (city || region || country)) {
          setMapCenter([list[0].publicLatitude, list[0].publicLongitude]);
          setMapZoom(city ? 11 : 5);
        } else {
          setMapZoom(2);
        }
      })
      .catch((err) => {
        if (active) {
          setEngineers([]);
          setLoadError(err instanceof Error ? err.message : 'Unable to load map engineers.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [specialty, searchParams.toString()]);

  const handleGeocode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationQuery.trim()) return;
    setGeocodeStatus('Searching global coordinates');
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(locationQuery.trim())}`);
      const data = (await res.json()) as {
        latitude?: number;
        longitude?: number;
        displayName?: string;
        error?: string;
      };
      if (!res.ok || data.latitude === undefined || data.longitude === undefined) {
        setGeocodeStatus(data.error || 'Location could not be found.');
        return;
      }
      setSelectedId(null);
      setMapCenter([data.latitude, data.longitude]);
      setMapZoom(10);
      setGeocodeStatus(`Centered on ${data.displayName}`);
    } catch {
      setGeocodeStatus('Unable to look up that location.');
    }
  };

  const handleLocalSiteBrief = async (eng: EngineerMapItem) => {
    setGroundingLoading(true);
    setGroundingError(null);
    setGroundingNotice(null);
    setGroundingEngineer(eng);
    setGroundingText(null);
    setGroundingSources([]);

    try {
      const res = await fetch('/api/ai/maps-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `List the municipal building permitting departments, civil engineering landmarks, or geotechnical context near ${eng.cityName}, ${eng.regionName}, ${eng.countryName}.`,
          latitude: eng.publicLatitude,
          longitude: eng.publicLongitude,
        }),
      });
      const data = (await res.json()) as {
        text?: string;
        sources?: GroundingSource[];
        fallbackNotice?: string;
        error?: string;
      };
      if (!res.ok) {
        setGroundingError(data.error || 'Unable to load local site briefing.');
        return;
      }
      setGroundingText(data.text || '');
      setGroundingSources(data.sources || []);
      setGroundingNotice(data.fallbackNotice || null);
    } catch {
      setGroundingError('Unable to fetch Maps site context.');
    } finally {
      setGroundingLoading(false);
    }
  };

  return (
    <div className="space-y-10 md:space-y-12">
      <div className="space-y-2.5 border-b border-text/15 pb-8">
        <div className="section-kicker">Geospatial Atlas</div>
        <h1 className="heading-page">Search verified engineers worldwide</h1>
      </div>

      <div className="surface-card space-y-5 p-5 md:p-7">
        <form
          onSubmit={handleGeocode}
          className="flex flex-col gap-4 md:flex-row md:items-end"
        >
          <div className="flex-1">
            <label htmlFor="map-location" className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.12em] text-text-2">
              Jump to city, region, or address
            </label>
            <FormInput
              id="map-location"
              type="text"
              placeholder="Tokyo, London, Bengaluru, Dubai, Austin..."
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
            />
          </div>
          <div className="w-full md:w-[240px]">
            <label htmlFor="map-specialty" className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.12em] text-text-2">
              Discipline
            </label>
            <FormSelect
              id="map-specialty"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
            >
              <option value="">All specialties</option>
              {SPECIALTIES.map((sp) => (
                <option key={sp} value={sp}>
                  {SPECIALTY_LABELS[sp]}
                </option>
              ))}
            </FormSelect>
          </div>
          <PrimaryButton type="submit">Center map</PrimaryButton>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-text-2 mr-1">
              Regions
            </span>
            {REGION_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setMapCenter(preset.center);
                  setMapZoom(preset.zoom);
                  setGeocodeStatus(`Viewing ${preset.label}`);
                }}
                className="inline-flex min-h-[44px] sm:min-h-[34px] items-center rounded-[4px] border border-border bg-bg px-3 text-[12.5px] font-medium text-text hover:border-[#0B111C] hover:bg-[#0B111C] hover:text-white cursor-pointer transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
          {(specialty || locationQuery || selectedId || mapZoom !== 2) && (
            <button
              type="button"
              onClick={() => {
                setSpecialty('');
                setLocationQuery('');
                setSelectedId(null);
                setMapCenter([24.0, 15.0]);
                setMapZoom(2);
                setGeocodeStatus(null);
                navigate('/map', true);
              }}
              className="inline-flex min-h-[44px] items-center font-mono text-[11px] uppercase tracking-[0.12em] font-medium text-accent hover:underline cursor-pointer whitespace-nowrap"
            >
              Reset view
            </button>
          )}
        </div>
      </div>

      {geocodeStatus && <p className="font-mono text-[12px] uppercase tracking-[0.1em] text-text-2">{geocodeStatus}</p>}
      {loadError && (
        <p role="alert" className="text-[14px] text-danger">
          {loadError}
        </p>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="overflow-hidden rounded-[6px] border border-border">
              <EngineerMap
                engineers={engineers.map((e) => ({
                  id: e.id,
                  slug: e.slug,
                  fullName: e.fullName,
                  avatarUrl: e.avatarUrl,
                  cityName: e.cityName,
                  countryName: e.countryName,
                  score: e.score,
                  latitude: e.publicLatitude,
                  longitude: e.publicLongitude,
                }))}
                center={mapCenter}
                zoom={mapZoom}
                selectedId={selectedId}
                onSelectEngineer={(slug) => navigate(`/engineers/${slug}`)}
                heightClass="h-[500px]"
              />
            </div>

            {(groundingLoading || groundingText || groundingError) && (
              <div className="surface-card p-6 md:p-7 space-y-3">
                <div className="flex items-center gap-2 font-display text-[20px] font-medium text-text">
                  <MapPin size={16} className="text-accent" aria-hidden="true" />
                  Site &amp; Permitting Context
                </div>
                {groundingLoading && (
                  <p className="text-[14px] text-text-2">Fetching local Maps grounding data...</p>
                )}
                {groundingError && (
                  <p className="text-[14px] text-danger">{groundingError}</p>
                )}
                {groundingNotice && (
                  <p className="rounded-[4px] border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-warning">
                    {groundingNotice}
                  </p>
                )}
                {groundingText && (
                  <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-text">
                    {groundingText}
                  </p>
                )}
                {(groundingSources.length > 0 || groundingEngineer) && (
                  <ul className="space-y-1.5 border-t border-divider pt-3">
                    {groundingSources.map((src) => (
                      <li key={src.uri} className="text-[13px]">
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-accent hover:text-accent-hover underline"
                        >
                          <ExternalLink size={12} aria-hidden="true" />
                          {src.title}
                        </a>
                      </li>
                    ))}
                    {groundingEngineer && groundingSources.length === 0 && (
                      <li className="text-[13px]">
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            `building permitting department ${groundingEngineer.cityName} ${groundingEngineer.regionName}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-accent hover:text-accent-hover underline"
                        >
                          <ExternalLink size={12} aria-hidden="true" />
                          Search permitting offices near {groundingEngineer.cityName} on Google Maps
                        </a>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-5">
            <h2 className="font-display text-[22px] font-medium text-text">
              Listed practitioners ({engineers.length})
            </h2>
            {engineers.length === 0 ? (
              <p className="text-[15px] text-text-2">No engineers match the selected filters.</p>
            ) : (
              <div className="max-h-[620px] space-y-4 overflow-y-auto pr-1 pb-2">
                {engineers.map((eng) => {
                  const coverSrc = resolveEngineerCoverPhoto(
                    eng.coverPhotoUrl,
                    eng.primaryModel3dType,
                    eng.specialties
                  );
                  return (
                    <div
                      key={eng.id}
                      className={`interactive-card overflow-hidden ${
                        selectedId === eng.id ? 'border-accent' : ''
                      }`}
                    >
                      <div className="flex gap-4 p-4">
                        <div className="hidden h-20 w-24 shrink-0 overflow-hidden rounded-[3px] border border-border bg-[#0B111C] sm:block">
                          <ProjectCoverImage
                            src={coverSrc}
                            alt={eng.fullName}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <UserAvatar fullName={eng.fullName} avatarUrl={eng.avatarUrl} size="xs" />
                              <AppLink
                                href={`/engineers/${eng.slug}`}
                                className="truncate font-display text-[17px] font-medium text-text hover:text-accent"
                              >
                                {eng.fullName}
                              </AppLink>
                            </div>
                            <span className="shrink-0 font-mono-tabular text-[14px] font-semibold text-accent">
                              {eng.score.toFixed(1)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-2">
                            <span>{eng.cityName}, {eng.countryName}</span>
                            {eng.verificationStatus === 'VERIFIED' && <VerifiedBadge />}
                          </div>
                          <p className="line-clamp-2 text-[13px] text-text-2">{eng.headline}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider bg-bg/50 px-4 py-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(eng.id);
                              setMapCenter([eng.publicLatitude, eng.publicLongitude]);
                              setMapZoom(11);
                            }}
                            className="inline-flex min-h-[40px] items-center px-2 text-[12.5px] font-semibold text-accent hover:text-accent-hover cursor-pointer"
                          >
                            Focus pin
                          </button>
                          <SecondaryButton
                            onClick={() => {
                              setSelectedId(eng.id);
                              setMapCenter([eng.publicLatitude, eng.publicLongitude]);
                              setMapZoom(11);
                              void handleLocalSiteBrief(eng);
                            }}
                            className="min-h-[38px] px-3 py-1.5 text-[12px]"
                          >
                            <Sparkles size={12} aria-hidden="true" />
                            Site context
                          </SecondaryButton>
                        </div>
                        <AppLink
                          href={`/engineers/${eng.slug}`}
                          className="inline-flex min-h-[40px] items-center text-[12.5px] font-semibold text-text hover:text-accent whitespace-nowrap"
                        >
                          Dossier
                        </AppLink>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
