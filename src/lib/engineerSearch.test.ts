import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortDirectoryEngineers,
  SearchableEngineer,
} from './engineerSearch.ts';

const SAMPLE_ENGINEERS: SearchableEngineer[] = [
  {
    id: 'eng-1',
    fullName: 'Vikramaditya Rao',
    slug: 'vikramaditya-rao',
    engineerCode: 'CE-103',
    headline: 'Bored Cast-in-situ Deep Pile Foundations & Forensic Shoring',
    notableWork: 'Deep Pile Foundations for IT Park',
    yearsExperience: 22,
    specialties: ['GEOTECHNICAL', 'STRUCTURAL'],
    cityName: 'Hyderabad',
    regionName: 'Telangana',
    countryName: 'India',
    verificationStatus: 'VERIFIED',
    score: 96.5,
    averageRating: 4.95,
    projectCount: 8,
  },
  {
    id: 'eng-2',
    fullName: 'Elena Rodriguez',
    slug: 'elena-rodriguez',
    engineerCode: 'GL-101',
    headline: 'Hillside Cantilever & Post-Tensioned Concrete',
    notableWork: 'Barton Creek hillside cantilever residence',
    yearsExperience: 18,
    specialties: ['STRUCTURAL', 'RESIDENTIAL'],
    cityName: 'Austin',
    regionName: 'Texas',
    countryName: 'United States',
    verificationStatus: 'VERIFIED',
    score: 93.0,
    averageRating: 4.88,
    projectCount: 6,
  },
  {
    id: 'eng-3',
    fullName: 'Kenji Takahashi',
    slug: 'kenji-takahashi',
    engineerCode: 'GL-201',
    headline: 'Base Isolation & Mass-Timber High-Rise Engineering',
    notableWork: 'Minato hybrid mass-timber & seismic frame office',
    yearsExperience: 25,
    specialties: ['SEISMIC', 'STRUCTURAL'],
    cityName: 'Tokyo',
    regionName: 'Kanto',
    countryName: 'Japan',
    verificationStatus: 'VERIFIED',
    score: 98.2,
    averageRating: 5.0,
    projectCount: 12,
  },
  {
    id: 'eng-4',
    fullName: 'Arjun Nair',
    slug: 'arjun-nair',
    engineerCode: 'CE-107',
    headline: 'Wastewater Treatment & Urban Drainage Networks',
    notableWork: 'Sewage Treatment Plant & Drainage System',
    yearsExperience: 14,
    specialties: ['WATER_RESOURCES', 'ENVIRONMENTAL'],
    cityName: 'Kochi',
    regionName: 'Kerala',
    countryName: 'India',
    verificationStatus: 'VERIFIED',
    score: 89.4,
    averageRating: 4.75,
    projectCount: 4,
  },
];

test('filterAndSortDirectoryEngineers returns all engineers when query and filter are empty', () => {
  const result = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS);
  assert.equal(result.length, 4);
  // Default sort is score desc
  assert.equal(result[0].fullName, 'Kenji Takahashi');
  assert.equal(result[1].fullName, 'Vikramaditya Rao');
});

test('filterAndSortDirectoryEngineers filters by partial name', () => {
  const result = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'vik' });
  assert.equal(result.length, 1);
  assert.equal(result[0].fullName, 'Vikramaditya Rao');
});

test('filterAndSortDirectoryEngineers filters by engineerCode case-insensitively with and without hyphen', () => {
  const withHyphen = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'ce-103' });
  assert.equal(withHyphen.length, 1);
  assert.equal(withHyphen[0].fullName, 'Vikramaditya Rao');

  const withoutHyphen = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'ce103' });
  assert.equal(withoutHyphen.length, 1);
  assert.equal(withoutHyphen[0].fullName, 'Vikramaditya Rao');

  const upper = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'GL-201' });
  assert.equal(upper.length, 1);
  assert.equal(upper[0].fullName, 'Kenji Takahashi');
});

test('filterAndSortDirectoryEngineers matches notableWork and headline keywords', () => {
  const byWork = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'Barton Creek' });
  assert.equal(byWork.length, 1);
  assert.equal(byWork[0].fullName, 'Elena Rodriguez');

  const byHeadline = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'Base Isolation' });
  assert.equal(byHeadline.length, 1);
  assert.equal(byHeadline[0].fullName, 'Kenji Takahashi');
});

test('filterAndSortDirectoryEngineers matches city or country', () => {
  const byCity = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'Austin' });
  assert.equal(byCity.length, 1);
  assert.equal(byCity[0].fullName, 'Elena Rodriguez');

  const byCountry = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'India' });
  assert.equal(byCountry.length, 2);
});

test('filterAndSortDirectoryEngineers combines multi-word queries across fields', () => {
  const result = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { query: 'Vikramaditya Hyderabad' });
  assert.equal(result.length, 1);
  assert.equal(result[0].fullName, 'Vikramaditya Rao');
});

test('filterAndSortDirectoryEngineers filters by specialty', () => {
  const geotechnical = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { specialty: 'GEOTECHNICAL' });
  assert.equal(geotechnical.length, 1);
  assert.equal(geotechnical[0].fullName, 'Vikramaditya Rao');

  const structural = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { specialty: 'STRUCTURAL' });
  assert.equal(structural.length, 3);
});

test('filterAndSortDirectoryEngineers sorts by experience, rating, and projects', () => {
  const byExp = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { sortBy: 'experience' });
  assert.equal(byExp[0].fullName, 'Kenji Takahashi'); // 25 yrs
  assert.equal(byExp[1].fullName, 'Vikramaditya Rao'); // 22 yrs

  const byProjects = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { sortBy: 'projects' });
  assert.equal(byProjects[0].fullName, 'Kenji Takahashi'); // 12
  assert.equal(byProjects[1].fullName, 'Vikramaditya Rao'); // 8

  const byName = filterAndSortDirectoryEngineers(SAMPLE_ENGINEERS, { sortBy: 'name' });
  assert.equal(byName[0].fullName, 'Arjun Nair');
  assert.equal(byName[3].fullName, 'Vikramaditya Rao');
});

test('filterAndSortDirectoryEngineers filters by verifiedOnly and topRankedOnly chips', () => {
  const unverifiedEng: SearchableEngineer = {
    id: 'eng-5',
    fullName: 'Unverified Engineer',
    slug: 'unverified',
    verificationStatus: 'PENDING',
    rankCity: 5,
  };
  const listWithUnverified = [...SAMPLE_ENGINEERS, unverifiedEng];

  const verified = filterAndSortDirectoryEngineers(listWithUnverified, { verifiedOnly: true });
  assert.equal(verified.length, 4);
  assert.equal(verified.some((e) => e.fullName === 'Unverified Engineer'), false);

  const topRanked = filterAndSortDirectoryEngineers(
    [
      ...SAMPLE_ENGINEERS.map((e, idx) => ({ ...e, rankCity: idx === 0 ? 1 : 3, rankWorld: idx === 0 ? 5 : 50 }))
    ],
    { topRankedOnly: true }
  );
  assert.equal(topRanked.length, 1);
  assert.equal(topRanked[0].fullName, 'Vikramaditya Rao');
});

test('filterAndSortDirectoryEngineers filters by with3dModelOnly flag', () => {
  const with3dList = SAMPLE_ENGINEERS.map((e, idx) => ({
    ...e,
    has3dModel: idx === 0 || idx === 2,
  }));
  const filtered = filterAndSortDirectoryEngineers(with3dList, { with3dModelOnly: true });
  assert.equal(filtered.length, 2);
  assert.equal(filtered.every((e) => e.has3dModel), true);
});


