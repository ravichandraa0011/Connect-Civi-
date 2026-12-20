import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { AppLink } from '../context/RouterContext.tsx';
import {
  FormSelect,
  LoadingState,
  ProjectCoverImage,
  UserAvatar,
  VerifiedBadge,
  resolveEngineerCoverPhoto,
} from '../components/UiPrimitives.tsx';

type ScopeTab = 'city' | 'region' | 'country' | 'world';

interface RankedEngineer {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  slug: string;
  engineerCode: string | null;
  headline: string;
  notableWork?: string;
  cityName: string;
  regionName: string;
  countryName: string;
  score: number;
  projectCount: number;
  reviewCount: number;
  averageRating: number | null;
  verificationStatus: string;
  specialties?: string[];
  primaryModel3dType?: string | null;
  coverPhotoUrl?: string | null;
}

export function RankingsPage() {
  const { apiFetch } = useAuth();
  const [scope, setScope] = useState<ScopeTab>('world');
  const [filterId, setFilterId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [topFive, setTopFive] = useState<RankedEngineer[]>([]);
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([]);
  const [regions, setRegions] = useState<Array<{ id: string; name: string }>>([]);
  const [countries, setCountries] = useState<Array<{ id: string; name: string }>>([]);
  const [ownRank, setOwnRank] = useState<{
    rank: number | null;
    score: number;
    fullName: string;
    slug: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ scope });
    if (filterId) params.set('id', filterId);

    apiFetch(`/api/rankings?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load rankings.');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setTopFive(data.topFive || []);
        setCities(data.cities || []);
        setRegions(data.regions || []);
        setCountries(data.countries || []);
        setOwnRank(data.ownRank || null);
        if (scope !== 'world' && !filterId && data.activeFilterId) {
          setFilterId(data.activeFilterId);
        }
      })
      .catch((err) => {
        if (active) {
          setTopFive([]);
          setError(err instanceof Error ? err.message : 'Unable to load rankings.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, filterId, apiFetch]);

  const scopeOptions =
    scope === 'city'
      ? cities
      : scope === 'region'
        ? regions
        : scope === 'country'
          ? countries
          : [];

  const maxScore = useMemo(() => {
    if (topFive.length === 0) return 100;
    return Math.max(...topFive.map((e) => e.score), 1);
  }, [topFive]);

  const podium = topFive.slice(0, 3);

  return (
    <div className="space-y-12 md:space-y-14">
      <div className="space-y-3 border-b border-text/15 pb-8">
        <div className="section-kicker">Merit Index</div>
        <h1 className="heading-page">Engineer rankings</h1>
        <p className="max-w-[62ch] text-[15px] leading-relaxed text-text-2">
          Top 5 verified practitioners ranked by Bayesian client review rating, completed engagements, portfolio depth, and experience.
        </p>
      </div>

      {/* Underline Scope Switcher + Region Dropdown */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border">
        <div className="flex flex-wrap gap-6" role="tablist" aria-label="Ranking scope">
          {(['world', 'country', 'region', 'city'] as const).map((tab) => {
            const active = scope === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setScope(tab);
                  setFilterId('');
                }}
                className={`relative min-h-[44px] pb-3 text-[14px] font-medium capitalize whitespace-nowrap cursor-pointer transition-colors ${
                  active ? 'text-text font-semibold' : 'text-text-2 hover:text-text'
                }`}
              >
                {tab}
                {active && (
                  <motion.span
                    layoutId="rankings-scope-underline"
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-accent"
                  />
                )}
              </button>
            );
          })}
        </div>

        {scope !== 'world' && scopeOptions.length > 0 && (
          <div className="mb-2 w-full sm:w-[260px]">
            <label htmlFor="ranking-scope-select" className="sr-only">
              Select {scope}
            </label>
            <FormSelect
              id="ranking-scope-select"
              value={filterId || scopeOptions[0].id}
              onChange={(e) => setFilterId(e.target.value)}
            >
              {scopeOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </FormSelect>
          </div>
        )}
      </div>

      {ownRank && (
        <div className="surface-card flex flex-wrap items-center justify-between gap-4 bg-[#0B111C] p-6 text-white border-[#0B111C]">
          <div>
            <div className="plate-index text-[#FF8C61]">Your standing</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-4 text-[16px]">
              <span className="font-mono-tabular font-semibold">
                {ownRank.rank ? `Rank #${ownRank.rank}` : 'Unpublished'}
              </span>
              <AppLink href={`/engineers/${ownRank.slug}`} className="font-display text-[20px] hover:text-[#FF8C61]">
                {ownRank.fullName}
              </AppLink>
            </div>
          </div>
          <div className="font-mono-tabular text-[24px] font-medium text-white">
            {ownRank.score.toFixed(1)}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <p role="alert" className="text-[15px] text-danger">
          {error}
        </p>
      ) : topFive.length === 0 ? (
        <p className="text-[15px] text-text-2">No ranked engineers in this scope yet.</p>
      ) : (
        <div className="space-y-12">
          {/* Featured Top-3 Monograph Podium */}
          {podium.length > 0 && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {podium.map((eng, idx) => {
                const coverSrc = resolveEngineerCoverPhoto(
                  eng.coverPhotoUrl,
                  eng.primaryModel3dType,
                  eng.specialties,
                  eng.slug
                );
                const isFirst = idx === 0;
                return (
                  <motion.article
                    key={eng.id}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                    className={`directory-card group flex flex-col overflow-hidden ${
                      isFirst ? 'border-[#0B111C] bg-[#0B111C] text-white' : ''
                    }`}
                  >
                    <AppLink
                      href={`/engineers/${eng.slug}`}
                      className="relative block overflow-hidden border-b border-border/40 bg-[#0B111C]"
                    >
                      <ProjectCoverImage
                        src={coverSrc}
                        alt={eng.fullName}
                        className="image-zoom aspect-[16/10] w-full object-cover opacity-90 group-hover:scale-[1.04] group-hover:opacity-100"
                      />
                      <div className="absolute left-4 top-4 font-display text-[44px] font-medium leading-none tracking-[-0.04em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                        0{idx + 1}
                      </div>
                    </AppLink>

                    <div className="flex flex-1 flex-col justify-between p-6">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`plate-index ${isFirst ? 'text-[#FF8C61]' : 'text-accent'}`}>
                            {isFirst ? 'Global Leader' : `Rank 0${idx + 1}`}
                          </span>
                          <span className={`font-mono-tabular text-[18px] font-semibold ${isFirst ? 'text-white' : 'text-text'}`}>
                            {eng.score.toFixed(1)}
                          </span>
                        </div>
                        <h2 className={`font-display text-[22px] font-medium leading-tight ${isFirst ? 'text-white' : 'text-text'}`}>
                          <AppLink href={`/engineers/${eng.slug}`} className="hover:text-[#FF8C61]">
                            {eng.fullName}
                          </AppLink>
                        </h2>
                        <p className={`line-clamp-2 text-[13.5px] ${isFirst ? 'text-slate-300' : 'text-text-2'}`}>
                          {eng.headline}
                        </p>
                      </div>

                      <div className={`mt-5 flex items-center justify-between border-t pt-4 text-[12.5px] ${
                        isFirst ? 'border-white/15 text-slate-300' : 'border-divider text-text-2'
                      }`}>
                        <span>{eng.cityName}, {eng.countryName}</span>
                        <AppLink
                          href={`/engineers/${eng.slug}`}
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isFirst ? 'text-[#FF8C61] hover:text-white' : 'text-text hover:text-accent'
                          }`}
                        >
                          Dossier
                          <ArrowRight size={13} aria-hidden="true" />
                        </AppLink>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}

          {/* Crisp Swiss Hairline Ledger Table */}
          <div className="border-t border-text bg-surface px-5 md:px-7">
            <table className="responsive-table w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border font-mono text-[10.5px] uppercase tracking-[0.14em] text-text-2">
                  <th className="py-4 pr-4">Rank</th>
                  <th className="py-4 pr-4">Practitioner</th>
                  <th className="py-4 pr-4">Location</th>
                  <th className="py-4 pr-4">Projects</th>
                  <th className="py-4 pr-4">Reviews</th>
                  <th className="py-4 pr-4 text-right">Score</th>
                  <th className="py-4 text-right">Dossier</th>
                </tr>
              </thead>
              <tbody>
                {topFive.map((eng, idx) => {
                  const pct = Math.max(20, Math.round((eng.score / maxScore) * 100));
                  return (
                    <motion.tr
                      key={eng.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: idx * 0.04, ease: [0.22, 1, 0.36, 1] }}
                      className="border-b border-divider transition-colors hover:bg-bg/60 last:border-b-0"
                    >
                      <td data-label="Rank" className="py-5 pr-4 font-mono-tabular text-[15px] font-semibold text-text">
                        0{idx + 1}
                      </td>
                      <td data-label="Practitioner" className="py-5 pr-4">
                        <div className="flex items-center gap-3">
                          <UserAvatar fullName={eng.fullName} avatarUrl={eng.avatarUrl} size="sm" />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <AppLink
                                href={`/engineers/${eng.slug}`}
                                className="font-display text-[17px] font-medium text-text hover:text-accent"
                              >
                                {eng.fullName}
                              </AppLink>
                              {eng.verificationStatus === 'VERIFIED' && <VerifiedBadge />}
                            </div>
                            <div className="text-[12.5px] text-text-2">{eng.headline}</div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Location" className="py-5 pr-4 text-[13.5px]">
                        {eng.cityName}, {eng.countryName}
                      </td>
                      <td data-label="Projects" className="py-5 pr-4 font-mono-tabular text-[13.5px]">
                        {eng.projectCount}
                      </td>
                      <td data-label="Reviews" className="py-5 pr-4 font-mono-tabular text-[13.5px]">
                        {eng.averageRating !== null
                          ? `${eng.averageRating.toFixed(1)} (${eng.reviewCount})`
                          : '—'}
                      </td>
                      <td data-label="Score" className="py-5 pr-4 text-right">
                        <div className="inline-flex items-center justify-end gap-3">
                          <div className="hidden h-[3px] w-16 bg-border sm:block">
                            <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="font-mono-tabular font-semibold text-text">
                            {eng.score.toFixed(1)}
                          </span>
                        </div>
                      </td>
                      <td data-label="Dossier" className="py-5 text-right">
                        <AppLink
                          href={`/engineers/${eng.slug}`}
                          className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-semibold text-accent hover:text-accent-hover whitespace-nowrap"
                        >
                          Open
                          <ArrowRight size={13} aria-hidden="true" />
                        </AppLink>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
