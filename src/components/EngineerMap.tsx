/// <reference types="google.maps" />
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { MapsKeyProvider, useMapsKeyState } from '../context/MapsKeyContext.tsx';
import { UserAvatar } from './UiPrimitives.tsx';

const LeafletEngineerMap = lazy(() =>
  import('./LeafletEngineerMap.tsx').then((m) => ({ default: m.LeafletEngineerMap }))
);

export interface MapMarkerPoint {
  id: string;
  slug: string;
  fullName: string;
  avatarUrl?: string | null;
  cityName: string;
  countryName?: string;
  score: number;
  latitude: number;
  longitude: number;
}

interface EngineerMapProps {
  engineers: MapMarkerPoint[];
  center?: [number, number];
  zoom?: number;
  selectedId?: string | null;
  onSelectEngineer?: (slug: string) => void;
  heightClass?: string;
}

function MapViewportSync({
  engineers,
  center,
  zoom,
  selectedId,
}: {
  engineers: MapMarkerPoint[];
  center: [number, number];
  zoom: number;
  selectedId: string | null;
}) {
  const map = useMap();
  const engineersRef = useRef(engineers);
  engineersRef.current = engineers;

  const boundsSignature = useMemo(
    () => engineers.map((eng) => `${eng.id}:${eng.latitude}:${eng.longitude}`).join('|'),
    [engineers]
  );

  const centerLat = center[0];
  const centerLng = center[1];

  useEffect(() => {
    if (!map) return;

    const currentEngineers = engineersRef.current;
    if (
      currentEngineers.length > 1 &&
      !selectedId &&
      zoom <= 2 &&
      typeof google !== 'undefined'
    ) {
      const bounds = new google.maps.LatLngBounds();
      for (const eng of currentEngineers) {
        bounds.extend({ lat: eng.latitude, lng: eng.longitude });
      }
      map.fitBounds(bounds, { top: 44, right: 44, bottom: 44, left: 44 });
      return;
    }

    map.panTo({ lat: centerLat, lng: centerLng });
    map.setZoom(zoom);
  }, [map, boundsSignature, centerLat, centerLng, zoom, selectedId]);

  return null;
}

function EngineerAdvancedMarker({
  engineer,
  zIndex,
  isSelected,
  isHovered,
  onHover,
  onMarkerClick,
}: {
  engineer: MapMarkerPoint;
  zIndex: number;
  isSelected: boolean;
  isHovered: boolean;
  onHover: (id: string | null) => void;
  onMarkerClick: (
    engineer: MapMarkerPoint,
    marker: google.maps.marker.AdvancedMarkerElement
  ) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: engineer.latitude, lng: engineer.longitude }}
      zIndex={zIndex}
      title={`${engineer.fullName} — ${engineer.cityName}`}
      onMouseEnter={() => onHover(engineer.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => {
        if (marker) {
          onMarkerClick(engineer, marker);
        }
      }}
    >
      <Pin
        background={isSelected || isHovered ? '#C2410C' : '#0F172A'}
        borderColor={isSelected ? '#9A3412' : '#FFFFFF'}
        glyphColor="#FFFFFF"
        scale={isSelected ? 1.2 : isHovered ? 1.1 : 0.95}
      />
    </AdvancedMarker>
  );
}

function GoogleMapInner({
  engineers,
  center,
  zoom,
  selectedId,
  onSelectEngineer,
  heightClass,
}: Required<Omit<EngineerMapProps, 'onSelectEngineer'>> & {
  onSelectEngineer?: (slug: string) => void;
}) {
  const loadingStatus = useApiLoadingStatus();
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(selectedId);
  const [selectedMarker, setSelectedMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  useEffect(() => {
    setActiveId(selectedId);
  }, [selectedId]);

  const sortedMarkers = useMemo(() => {
    return engineers
      .slice()
      .sort((a, b) => b.latitude - a.latitude)
      .map((item, idx) => ({ item, baseZ: idx + 1 }));
  }, [engineers]);

  const activeEngineer = useMemo(
    () => engineers.find((e) => e.id === activeId) ?? null,
    [engineers, activeId]
  );

  const handleMarkerClick = useCallback(
    (eng: MapMarkerPoint, marker: google.maps.marker.AdvancedMarkerElement) => {
      setActiveId(eng.id);
      setSelectedMarker(marker);
    },
    []
  );

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <Suspense
        fallback={
          <div
            className={`flex w-full items-center justify-center surface-card text-[15px] text-text-2 ${heightClass}`}
          >
            Loading map
          </div>
        }
      >
        <LeafletEngineerMap
          engineers={engineers}
          center={center}
          zoom={zoom}
          selectedId={selectedId}
          onSelectEngineer={onSelectEngineer}
          heightClass={heightClass}
        />
      </Suspense>
    );
  }

  return (
    <div className="relative overflow-hidden surface-card">
      <div
        className={`w-full ${heightClass}`}
        data-testid="engineer-map"
        aria-label="Google Map of verified civil engineers"
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: center[0], lng: center[1] }}
          defaultZoom={zoom}
          gestureHandling="greedy"
          clickableIcons={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
          onClick={() => {
            setSelectedMarker(null);
            setActiveId(null);
          }}
        >
          <MapViewportSync
            engineers={engineers}
            center={center}
            zoom={zoom}
            selectedId={selectedId}
          />

          {sortedMarkers.map(({ item, baseZ }) => {
            const isSelected = activeId === item.id;
            const isHovered = hoverId === item.id;
            const zIndex = isSelected
              ? sortedMarkers.length + 20
              : isHovered
                ? sortedMarkers.length + 10
                : baseZ;

            return (
              <EngineerAdvancedMarker
                key={item.id}
                engineer={item}
                zIndex={zIndex}
                isSelected={isSelected}
                isHovered={isHovered}
                onHover={setHoverId}
                onMarkerClick={handleMarkerClick}
              />
            );
          })}

          {activeEngineer && selectedMarker && (
            <InfoWindow
              anchor={selectedMarker}
              pixelOffset={[0, -4]}
              onCloseClick={() => setSelectedMarker(null)}
            >
              <div className="min-w-[210px] space-y-2 p-1 font-sans text-text">
                <div className="flex items-center gap-2.5">
                  <UserAvatar
                    fullName={activeEngineer.fullName}
                    avatarUrl={activeEngineer.avatarUrl}
                    size="sm"
                  />
                  <div>
                    <div className="text-[14px] font-semibold leading-snug">
                      {activeEngineer.fullName}
                    </div>
                    <div className="text-[12px] text-text-2">
                      {activeEngineer.cityName}
                      {activeEngineer.countryName ? `, ${activeEngineer.countryName}` : ''}
                    </div>
                  </div>
                </div>
                <div className="font-mono-tabular text-[12px] text-text-2">
                  Directory score {activeEngineer.score.toFixed(1)}
                </div>
                {onSelectEngineer && (
                  <button
                    type="button"
                    onClick={() => onSelectEngineer(activeEngineer.slug)}
                    className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-accent hover:text-accent-hover cursor-pointer"
                  >
                    Open engineer profile
                  </button>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
}

function EngineerMapContent({
  engineers,
  center = [24.0, 15.0],
  zoom = 2,
  selectedId = null,
  onSelectEngineer,
  heightClass = 'h-[420px]',
}: EngineerMapProps) {
  const { apiKey, ready } = useMapsKeyState();

  if (!ready) {
    return (
      <div
        className={`flex w-full items-center justify-center surface-card text-[15px] text-text-2 ${heightClass}`}
      >
        Loading map
      </div>
    );
  }

  if (!apiKey) {
    return (
      <Suspense
        fallback={
          <div
            className={`flex w-full items-center justify-center surface-card text-[15px] text-text-2 ${heightClass}`}
          >
            Loading map
          </div>
        }
      >
        <LeafletEngineerMap
          engineers={engineers}
          center={center}
          zoom={zoom}
          selectedId={selectedId}
          onSelectEngineer={onSelectEngineer}
          heightClass={heightClass}
        />
      </Suspense>
    );
  }

  return (
    <GoogleMapInner
      engineers={engineers}
      center={center}
      zoom={zoom}
      selectedId={selectedId}
      onSelectEngineer={onSelectEngineer}
      heightClass={heightClass}
    />
  );
}

export function EngineerMap(props: EngineerMapProps) {
  return (
    <MapsKeyProvider>
      <EngineerMapContent {...props} />
    </MapsKeyProvider>
  );
}
