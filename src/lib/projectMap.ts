import type { MapMarkerPoint } from '../components/EngineerMap.tsx';

export interface ProjectMapSource {
  id: string;
  title: string;
  cityName: string;
  citySlug?: string;
  regionName?: string;
  countryName?: string;
  countrySlug?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface EngineerMapFallback {
  slug: string;
  avatarUrl: string | null;
  score: number;
  regionName: string;
  countryName: string;
  countrySlug?: string;
  publicLatitude: number;
  publicLongitude: number;
}

export function resolveProjectCoordinates(
  project: Pick<ProjectMapSource, 'latitude' | 'longitude'>,
  engineer: Pick<EngineerMapFallback, 'publicLatitude' | 'publicLongitude'>
): { latitude: number; longitude: number } {
  const latitude =
    typeof project.latitude === 'number' && Number.isFinite(project.latitude)
      ? project.latitude
      : engineer.publicLatitude;
  const longitude =
    typeof project.longitude === 'number' && Number.isFinite(project.longitude)
      ? project.longitude
      : engineer.publicLongitude;

  return { latitude, longitude };
}

export function formatCoordinates(latitude: number, longitude: number): string {
  const latHem = latitude >= 0 ? 'N' : 'S';
  const lngHem = longitude >= 0 ? 'E' : 'W';
  return `${Math.abs(latitude).toFixed(4)}° ${latHem}, ${Math.abs(longitude).toFixed(4)}° ${lngHem}`;
}

export function buildProjectMapMarker(
  project: ProjectMapSource,
  engineer: EngineerMapFallback
): MapMarkerPoint {
  const { latitude, longitude } = resolveProjectCoordinates(project, engineer);
  return {
    id: project.id,
    slug: engineer.slug,
    fullName: project.title,
    avatarUrl: engineer.avatarUrl,
    cityName: project.cityName,
    countryName: project.countryName || engineer.countryName,
    score: engineer.score,
    latitude,
    longitude,
  };
}

export function buildProjectGlobalMapUrl(project: ProjectMapSource): string {
  const params = new URLSearchParams();
  if (project.countrySlug) params.set('country', project.countrySlug);
  if (project.citySlug) params.set('city', project.citySlug);
  if (!project.countrySlug && !project.citySlug && project.cityName) {
    params.set('q', project.cityName);
  }
  const qs = params.toString();
  return qs ? `/map?${qs}` : '/map';
}
