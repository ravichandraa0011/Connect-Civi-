import { useRef, useEffect } from 'react';
import { Search, X, SlidersHorizontal, ArrowUpDown, Layers, Check, Award } from 'lucide-react';
import { SPECIALTIES, SPECIALTY_LABELS } from '../lib/domain.ts';
import { DirectorySortOption } from '../lib/engineerSearch.ts';

interface EngineerSearchBarProps {
  query: string;
  onQueryChange: (query: string) => void;
  specialty: string;
  onSpecialtyChange: (specialty: string) => void;
  sortBy: DirectorySortOption;
  onSortChange: (sortBy: DirectorySortOption) => void;
  verifiedOnly: boolean;
  onVerifiedOnlyChange: (val: boolean) => void;
  topRankedOnly: boolean;
  onTopRankedOnlyChange: (val: boolean) => void;
  with3dModelOnly: boolean;
  onWith3dModelOnlyChange: (val: boolean) => void;
  totalEngineersCount: number;
  filteredCount: number;
  onReset?: () => void;
}

export function EngineerSearchBar({
  query,
  onQueryChange,
  specialty,
  onSpecialtyChange,
  sortBy,
  onSortChange,
  verifiedOnly,
  onVerifiedOnlyChange,
  topRankedOnly,
  onTopRankedOnlyChange,
  with3dModelOnly,
  onWith3dModelOnlyChange,
  totalEngineersCount,
  filteredCount,
  onReset,
}: EngineerSearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        if (query) {
          onQueryChange('');
        } else {
          inputRef.current?.blur();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [query, onQueryChange]);

  const activeFilterCount =
    (query.trim() ? 1 : 0) +
    (specialty ? 1 : 0) +
    (verifiedOnly ? 1 : 0) +
    (topRankedOnly ? 1 : 0) +
    (with3dModelOnly ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0;

  const toggleBtnClass = (active: boolean) =>
    `inline-flex min-h-[44px] sm:min-h-[36px] shrink-0 items-center gap-1.5 rounded-[4px] border px-3.5 text-[12.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
      active
        ? 'border-[#0B111C] bg-[#0B111C] text-white'
        : 'border-border bg-bg text-text-2 hover:border-text hover:text-text'
    }`;

  return (
    <div className="space-y-4 surface-card p-5 md:p-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor="engineer-search-input" className="sr-only">
            Search civil engineers
          </label>
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-text-2">
            <Search size={16} aria-hidden="true" />
          </div>

          <input
            ref={inputRef}
            id="engineer-search-input"
            type="text"
            role="searchbox"
            aria-label="Search civil engineers by name, ID code, specialty, city, or notable projects"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search by name, ID (e.g. CE-103), specialty, city, or notable projects..."
            autoComplete="off"
            spellCheck={false}
            className="h-[46px] w-full rounded-[4px] border border-border bg-bg pl-10 pr-20 text-[14px] text-text placeholder:text-text-2/65 transition-colors focus:border-accent focus:outline-none"
          />

          <div className="absolute inset-y-0 right-0 flex items-center gap-1.5 pr-2.5">
            {query ? (
              <button
                type="button"
                onClick={() => {
                  onQueryChange('');
                  inputRef.current?.focus();
                }}
                title="Clear search query (Esc)"
                aria-label="Clear search query"
                className="inline-flex h-9 w-9 items-center justify-center rounded-[4px] text-text-2 hover:bg-surface hover:text-text cursor-pointer transition-colors"
              >
                <X size={15} aria-hidden="true" />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex h-5 items-center rounded-[2px] border border-border bg-surface px-1.5 font-mono text-[10.5px] text-text-2 select-none">
                /
              </kbd>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor="engineer-sort-select"
            className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-text-2 whitespace-nowrap"
          >
            <ArrowUpDown size={13} aria-hidden="true" />
            <span className="hidden md:inline">Sort</span>
          </label>
          <select
            id="engineer-sort-select"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as DirectorySortOption)}
            className="h-[46px] rounded-[4px] border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-colors hover:border-text focus:border-accent focus:outline-none cursor-pointer"
          >
            <option value="score">Highest Score</option>
            <option value="experience">Most Experienced</option>
            <option value="rating">Highest Rated</option>
            <option value="projects">Most Projects</option>
            <option value="name">Alphabetical (A–Z)</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-divider pb-3.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-text-2 shrink-0 pr-2">
          <SlidersHorizontal size={12} aria-hidden="true" />
          Filter
        </span>

        <button
          type="button"
          aria-pressed={verifiedOnly}
          onClick={() => onVerifiedOnlyChange(!verifiedOnly)}
          className={toggleBtnClass(verifiedOnly)}
        >
          <Check size={12} aria-hidden="true" />
          Verified only
        </button>

        <button
          type="button"
          aria-pressed={topRankedOnly}
          onClick={() => onTopRankedOnlyChange(!topRankedOnly)}
          className={toggleBtnClass(topRankedOnly)}
        >
          <Award size={12} aria-hidden="true" />
          Top ranked
        </button>

        <button
          type="button"
          aria-pressed={with3dModelOnly}
          onClick={() => onWith3dModelOnlyChange(!with3dModelOnly)}
          className={toggleBtnClass(with3dModelOnly)}
        >
          <Layers size={12} aria-hidden="true" />
          With 3D model
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-text-2 shrink-0 pr-2">
          Discipline
        </span>

        <button
          type="button"
          aria-pressed={!specialty}
          onClick={() => onSpecialtyChange('')}
          className={toggleBtnClass(!specialty)}
        >
          All
        </button>

        {SPECIALTIES.map((sp) => {
          const isSelected = specialty === sp;
          const label = SPECIALTY_LABELS[sp];
          return (
            <button
              key={sp}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSpecialtyChange(isSelected ? '' : sp)}
              className={toggleBtnClass(isSelected)}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider pt-3 text-[12px] text-text-2">
        <div className="flex items-center gap-2 font-mono-tabular">
          <span className="font-medium text-text">
            {filteredCount} / {totalEngineersCount}
          </span>
          <span className="font-sans">published engineers</span>
          {hasActiveFilters && (
            <span className="text-accent font-sans font-medium">
              · {activeFilterCount} active
            </span>
          )}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              onQueryChange('');
              onSpecialtyChange('');
              onVerifiedOnlyChange(false);
              onTopRankedOnlyChange(false);
              onWith3dModelOnlyChange(false);
              if (onReset) onReset();
            }}
            className="inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1 font-mono text-[11px] uppercase tracking-[0.12em] font-medium text-accent hover:text-accent-hover hover:underline cursor-pointer"
          >
            <X size={12} aria-hidden="true" />
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
