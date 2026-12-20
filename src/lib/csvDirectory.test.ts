import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ENGINEERS_CSV, INITIAL_ENGINEERS } from '../data/engineers.ts';
import {
  exportEngineersCsv,
  extractUniqueCities,
  filterAndSortEngineers,
  parseEngineersCsv,
  parseEngineersJson,
  suggestNextEngineerId,
} from './csvDirectory.ts';

test('parseEngineersCsv parses the default 10-engineer CSV dataset accurately', () => {
  const { records, error } = parseEngineersCsv(DEFAULT_ENGINEERS_CSV);
  assert.equal(error, undefined);
  assert.equal(records.length, 10);
  assert.equal(records[0].Engineer_ID, 'CE-101');
  assert.equal(records[0].Full_Name, 'Rohan Kulkarni');
  assert.equal(records[0].Rank_Rating, 4.9);
  assert.equal(records[0].Experience_Years, 14);
  assert.equal(records[9].Engineer_ID, 'CE-110');
});

test('parseEngineersCsv handles quoted commas and round-trips exportEngineersCsv', () => {
  const exported = exportEngineersCsv([
    {
      ...INITIAL_ENGINEERS[0],
      Notable_Work: 'Metro Rail Viaduct, Station Box & High-Rise Towers',
    },
  ]);
  const { records, error } = parseEngineersCsv(exported);
  assert.equal(error, undefined);
  assert.equal(records.length, 1);
  assert.equal(
    records[0].Notable_Work,
    'Metro Rail Viaduct, Station Box & High-Rise Towers'
  );
});

test('parseEngineersJson validates and imports structured JSON arrays', () => {
  const { records, error } = parseEngineersJson(
    JSON.stringify([
      {
        Engineer_ID: 'CE-201',
        Full_Name: 'Kavita Rao',
        City: 'Jaipur',
        State: 'Rajasthan',
        Phone: '+91-9829011211',
        Email: 'kavita.rao@example.com',
        Rank_Rating: 4.8,
        Experience_Years: 12,
        Specialization: 'Heritage Structural Conservation',
        Notable_Work: 'Masonry Dome Strengthening & Seismic Retrofit',
      },
    ])
  );
  assert.equal(error, undefined);
  assert.equal(records.length, 1);
  assert.equal(records[0].City, 'Jaipur');
});

test('filterAndSortEngineers filters by search, city, and sorts by rank or experience', () => {
  const byCity = filterAndSortEngineers(INITIAL_ENGINEERS, {
    search: '',
    city: 'Kalaburagi',
    sortBy: 'rank',
  });
  assert.equal(byCity.length, 1);
  assert.equal(byCity[0].Full_Name, 'Sneha Patil');

  const byNotableWork = filterAndSortEngineers(INITIAL_ENGINEERS, {
    search: 'Breakwater',
    city: 'All',
    sortBy: 'rank',
  });
  assert.equal(byNotableWork.length, 1);
  assert.equal(byNotableWork[0].Engineer_ID, 'CE-105');

  const sortedByExp = filterAndSortEngineers(INITIAL_ENGINEERS, {
    search: '',
    city: 'All',
    sortBy: 'experience',
  });
  assert.equal(sortedByExp[0].Full_Name, 'Karthik Subramanian');
  assert.equal(sortedByExp[0].Experience_Years, 18);

  const sortedByRank = filterAndSortEngineers(INITIAL_ENGINEERS, {
    search: '',
    city: 'All',
    sortBy: 'rank',
  });
  assert.equal(sortedByRank[0].Rank_Rating, 4.9);
  assert.equal(sortedByRank[0].Full_Name, 'Karthik Subramanian');
});

test('extractUniqueCities and suggestNextEngineerId return clean values', () => {
  const cities = extractUniqueCities(INITIAL_ENGINEERS);
  assert.equal(cities.length, 10);
  assert.ok(cities.includes('Bengaluru'));
  assert.ok(cities.includes('Kalaburagi'));
  assert.equal(suggestNextEngineerId(INITIAL_ENGINEERS), 'CE-111');
});
