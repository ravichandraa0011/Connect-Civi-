import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProjectGlobalMapUrl,
  buildProjectMapMarker,
  formatCoordinates,
  resolveProjectCoordinates,
} from './projectMap.ts';

const engineerFallback = {
  slug: 'vikramaditya-rao',
  avatarUrl: null,
  score: 94.2,
  regionName: 'Telangana',
  countryName: 'India',
  publicLatitude: 17.385,
  publicLongitude: 78.4867,
};

test('resolveProjectCoordinates prefers finite project coordinates over engineer fallback', () => {
  const coords = resolveProjectCoordinates(
    { latitude: 12.9716, longitude: 77.5946 },
    engineerFallback
  );
  assert.deepEqual(coords, { latitude: 12.9716, longitude: 77.5946 });

  const fallbackCoords = resolveProjectCoordinates(
    { latitude: null, longitude: undefined },
    engineerFallback
  );
  assert.deepEqual(fallbackCoords, { latitude: 17.385, longitude: 78.4867 });
});

test('formatCoordinates formats N/S and E/W hemispheres to 4 decimals', () => {
  assert.equal(formatCoordinates(17.385, 78.4867), '17.3850° N, 78.4867° E');
  assert.equal(formatCoordinates(-33.8688, -122.4194), '33.8688° S, 122.4194° W');
});

test('buildProjectMapMarker builds a MapMarkerPoint centered on the project location', () => {
  const marker = buildProjectMapMarker(
    {
      id: 'proj-1',
      title: 'Deep Pile Foundations for IT Park',
      cityName: 'Bengaluru',
      countryName: 'India',
      latitude: 12.9716,
      longitude: 77.5946,
    },
    engineerFallback
  );

  assert.equal(marker.id, 'proj-1');
  assert.equal(marker.fullName, 'Deep Pile Foundations for IT Park');
  assert.equal(marker.cityName, 'Bengaluru');
  assert.equal(marker.latitude, 12.9716);
  assert.equal(marker.longitude, 77.5946);
});

test('buildProjectGlobalMapUrl encodes country and city filter slugs when present', () => {
  assert.equal(
    buildProjectGlobalMapUrl({
      id: 'proj-1',
      title: 'Bridge',
      cityName: 'Hyderabad',
      citySlug: 'hyderabad',
      countrySlug: 'india',
    }),
    '/map?country=india&city=hyderabad'
  );
});
