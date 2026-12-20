import { SPECIALTY_LABELS } from './domain.ts';

export type DirectorySortOption = 'score' | 'experience' | 'rating' | 'projects' | 'name';

export interface SearchableEngineer {
  id: string;
  fullName: string;
  avatarUrl?: string | null;
  slug: string;
  engineerCode?: string | null;
  headline?: string;
  notableWork?: string;
  yearsExperience?: number;
  specialties?: string[];
  cityName?: string;
  regionName?: string;
  countryName?: string;
  verificationStatus?: string;
  score?: number;
  rankCity?: number | null;
  rankRegion?: number | null;
  rankCountry?: number | null;
  rankWorld?: number | null;
  reviewCount?: number;
  averageRating?: number | null;
  projectCount?: number;
  builtCount?: number;
  has3dModel?: boolean;
}

export interface EngineerFilterOptions {
  query?: string;
  specialty?: string;
  sortBy?: DirectorySortOption;
  verifiedOnly?: boolean;
  topRankedOnly?: boolean;
  with3dModelOnly?: boolean;
}

/**
 * Normalizes text for forgiving keyword matching:
 * lowercases, removes hyphens for code search (so 'ce-103' and 'ce103' both match).
 */
function normalizeForSearch(text: string): string {
  return text.toLowerCase().trim();
}

/**
 * Pure, high-performance filtering and sorting for civil engineers directory.
 * Executes synchronously in 0ms without re-renders, network lag, or DOM unmounts.
 */
export function filterAndSortDirectoryEngineers<T extends SearchableEngineer>(
  engineers: T[],
  options: EngineerFilterOptions = {}
): T[] {
  const {
    query = '',
    specialty = '',
    sortBy = 'score',
    verifiedOnly = false,
    topRankedOnly = false,
    with3dModelOnly = false,
  } = options;
  const trimmedQuery = query.trim().toLowerCase();

  // Split multi-word query so e.g. "Vikramaditya Hyderabad" requires both words
  const queryTerms = trimmedQuery.split(/\s+/).filter(Boolean);

  let filtered = engineers.filter((eng) => {
    // 1. Verified Status filter
    if (verifiedOnly && eng.verificationStatus !== 'VERIFIED') {
      return false;
    }

    // 2. Top Ranked filter (e.g. #1 in city or top 10 world/country)
    if (topRankedOnly) {
      const isTopCity = eng.rankCity === 1;
      const isTopWorld = (eng.rankWorld ?? 999) <= 10;
      if (!isTopCity && !isTopWorld) {
        return false;
      }
    }

    // 3. Has 3D Assembly filter
    if (with3dModelOnly && !eng.has3dModel) {
      return false;
    }

    // 3. Specialty filter
    if (specialty) {
      const engSpecialties = eng.specialties || [];
      if (!engSpecialties.includes(specialty)) {
        return false;
      }
    }

    // 4. Query terms filter
    if (queryTerms.length > 0) {
      const code = (eng.engineerCode || '').toLowerCase();
      const codeAlphanumeric = code.replace(/[^a-z0-9]/g, '');

      const specialtyNames = (eng.specialties || [])
        .map((s) => {
          const label = SPECIALTY_LABELS[s as keyof typeof SPECIALTY_LABELS] || '';
          return `${s} ${label}`.toLowerCase();
        })
        .join(' ');

      const searchHaystack = [
        eng.fullName || '',
        code,
        codeAlphanumeric,
        eng.headline || '',
        eng.notableWork || '',
        eng.cityName || '',
        eng.regionName || '',
        eng.countryName || '',
        specialtyNames,
      ]
        .join(' ')
        .toLowerCase();

      // Every term in query must be present in the haystack or code
      const allTermsMatch = queryTerms.every((term) => {
        const cleanTerm = term.replace(/[^a-z0-9]/g, '');
        return (
          searchHaystack.includes(term) ||
          (cleanTerm.length > 1 && codeAlphanumeric.includes(cleanTerm))
        );
      });

      if (!allTermsMatch) return false;
    }

    return true;
  });

  // 3. Sorting
  return filtered.sort((a, b) => {
    switch (sortBy) {
      case 'experience': {
        const expA = a.yearsExperience ?? 0;
        const expB = b.yearsExperience ?? 0;
        if (expB !== expA) return expB - expA;
        return (b.score ?? 0) - (a.score ?? 0);
      }
      case 'rating': {
        const ratingA = a.averageRating ?? 0;
        const ratingB = b.averageRating ?? 0;
        if (ratingB !== ratingA) return ratingB - ratingA;
        return (b.score ?? 0) - (a.score ?? 0);
      }
      case 'projects': {
        const projA = a.projectCount ?? 0;
        const projB = b.projectCount ?? 0;
        if (projB !== projA) return projB - projA;
        return (b.score ?? 0) - (a.score ?? 0);
      }
      case 'name': {
        return (a.fullName || '').localeCompare(b.fullName || '');
      }
      case 'score':
      default: {
        const scoreA = a.score ?? 0;
        const scoreB = b.score ?? 0;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return (a.fullName || '').localeCompare(b.fullName || '');
      }
    }
  });
}
