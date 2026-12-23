import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import type { MapMarkerPoint } from './EngineerMap.tsx';
import { UserAvatar } from './UiPrimitives.tsx';

function createPinIcon(isSelected: boolean) {
  const color = isSelected ? '#C2410C' : '#0F172A';
  const size = isSelected ? 22 : 16;
  const border = isSelected ? '#9A3412' : '#FFFFFF';
  return L.divIcon({
    className: 'connect-civi-leaflet-pin',
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2.5px solid ${border};box-shadow:0 2px 8px rgba(15,23,42,0.35);"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function LeafletViewportSync({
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

  const boundsSignature = useMemo(
    () => engineers.map((eng) => `${eng.id}:${eng.latitude}:${eng.longitude}`).join('|'),
    [engineers]
  );

  const centerLat = center[0];
  const centerLng = center[1];

  useEffect(() => {
    if (engineers.length > 1 && !selectedId && zoom <= 2) {
      const bounds = L.latLngBounds(
        engineers.map((eng) => [eng.latitude, eng.longitude] as [number, number])
      );
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 12 });
      return;
    }
    map.setView([centerLat, centerLng], zoom);
  }, [map, boundsSignature, engineers, centerLat, centerLng, zoom, selectedId]);

  return null;
}

export function LeafletEngineerMap({
  engineers,
  center = [24.0, 15.0],
  zoom = 2,
  selectedId = null,
  onSelectEngineer,
  heightClass = 'h-[420px]',
}: {
  engineers: MapMarkerPoint[];
  center?: [number, number];
  zoom?: number;
  selectedId?: string | null;
  onSelectEngineer?: (slug: string) => void;
  heightClass?: string;
}) {
  const defaultIcon = useMemo(() => createPinIcon(false), []);
  const selectedIcon = useMemo(() => createPinIcon(true), []);

  return (
    <div className="relative overflow-hidden surface-card">
      <div
        className={`w-full ${heightClass}`}
        data-testid="engineer-map"
        aria-label="OpenStreetMap of verified civil engineers"
      >
        <MapContainer
          center={center}
          zoom={zoom}
          scrollWheelZoom
          style={{ width: '100%', height: '100%', zIndex: 0 }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <LeafletViewportSync
            engineers={engineers}
            center={center}
            zoom={zoom}
            selectedId={selectedId}
          />
          {engineers.map((eng) => (
            <Marker
              key={eng.id}
              position={[eng.latitude, eng.longitude]}
              icon={eng.id === selectedId ? selectedIcon : defaultIcon}
            >
              <Popup>
                <div className="min-w-[200px] space-y-2 p-0.5 font-sans text-text">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar
                      fullName={eng.fullName}
                      avatarUrl={eng.avatarUrl}
                      size="sm"
                    />
                    <div>
                      <div className="text-[14px] font-semibold leading-snug">
                        {eng.fullName}
                      </div>
                      <div className="text-[12px] text-text-2">
                        {eng.cityName}
                        {eng.countryName ? `, ${eng.countryName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-tabular text-[12px] text-text-2">
                    Directory score {eng.score.toFixed(1)}
                  </div>
                  {onSelectEngineer && (
                    <button
                      type="button"
                      onClick={() => onSelectEngineer(eng.slug)}
                      className="inline-flex min-h-[36px] items-center text-[13px] font-medium text-accent hover:text-accent-hover cursor-pointer"
                    >
                      Open engineer profile
                    </button>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      <div className="flex items-center justify-between border-t border-border bg-bg/70 px-3 py-1.5 text-[11px] text-text-2">
        <span>Using OpenStreetMap (add a Google Maps key in .env to switch to Google Maps)</span>
      </div>
    </div>
  );
}
