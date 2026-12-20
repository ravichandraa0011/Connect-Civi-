import type { EngineerRecord } from '../data/engineers.ts';

export type SortOption = 'rank' | 'experience';

export const EXPECTED_CSV_COLUMNS = [
  'Engineer_ID',
  'Full_Name',
  'City',
  'State',
  'Phone',
  'Email',
  'Rank_Rating',
  'Experience_Years',
  'Specialization',
  'Notable_Work',
] as const;

export function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  return values;
}

function normalizeHeaderKey(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

const HEADER_TO_FIELD: Record<string, keyof EngineerRecord> = {
  engineerid: 'Engineer_ID',
  id: 'Engineer_ID',
  fullname: 'Full_Name',
  name: 'Full_Name',
  city: 'City',
  state: 'State',
  region: 'State',
  phone: 'Phone',
  email: 'Email',
  rankrating: 'Rank_Rating',
  rank: 'Rank_Rating',
  rating: 'Rank_Rating',
  experienceyears: 'Experience_Years',
  experience: 'Experience_Years',
  specialization: 'Specialization',
  specialty: 'Specialization',
  notablework: 'Notable_Work',
  notableprojects: 'Notable_Work',
};

export function parseEngineersCsv(csvText: string): {
  records: EngineerRecord[];
  error?: string;
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { records: [], error: 'Paste or upload CSV rows before importing.' };
  }

  const firstCells = parseCsvLine(lines[0]);
  const mappedFields = firstCells.map((h) => HEADER_TO_FIELD[normalizeHeaderKey(h)]);
  const hasHeader =
    mappedFields.includes('Full_Name') || mappedFields.includes('Engineer_ID');

  const dataLines = hasHeader ? lines.slice(1) : lines;
  if (dataLines.length === 0) {
    return { records: [], error: 'CSV header found, but no engineer data rows are present.' };
  }

  const records: EngineerRecord[] = [];
  for (let idx = 0; idx < dataLines.length; idx += 1) {
    const cells = parseCsvLine(dataLines[idx]);
    if (cells.length < 4) {
      return {
        records: [],
        error: `Row ${idx + 1} has fewer than 4 columns. Expected comma-separated engineer columns.`,
      };
    }

    const rowObj: Partial<Record<keyof EngineerRecord, string>> = {};
    if (hasHeader) {
      mappedFields.forEach((field, colIdx) => {
        if (field && cells[colIdx] !== undefined) {
          rowObj[field] = cells[colIdx];
        }
      });
    } else {
      EXPECTED_CSV_COLUMNS.forEach((field, colIdx) => {
        if (cells[colIdx] !== undefined) {
          rowObj[field] = cells[colIdx];
        }
      });
    }

    const fullName = (rowObj.Full_Name || '').trim();
    const city = (rowObj.City || '').trim();
    const state = (rowObj.State || '').trim();
    if (!fullName || !city) {
      return {
        records: [],
        error: `Row ${idx + 1} is missing required Full_Name or City.`,
      };
    }

    const parsedRank = Number.parseFloat(rowObj.Rank_Rating || '4.5');
    const parsedExp = Number.parseInt(rowObj.Experience_Years || '5', 10);

    records.push({
      Engineer_ID: (rowObj.Engineer_ID || `CE-${200 + idx}`).trim(),
      Full_Name: fullName,
      City: city,
      State: state || 'India',
      Phone: (rowObj.Phone || 'Not listed').trim(),
      Email: (rowObj.Email || 'contact@example.com').trim(),
      Rank_Rating: Number.isFinite(parsedRank)
        ? Math.min(5.0, Math.max(1.0, Math.round(parsedRank * 10) / 10))
        : 4.5,
      Experience_Years: Number.isFinite(parsedExp) ? Math.max(0, parsedExp) : 5,
      Specialization: (rowObj.Specialization || 'General Civil Engineering').trim(),
      Notable_Work: (rowObj.Notable_Work || 'Verified infrastructure and building delivery').trim(),
    });
  }

  return { records };
}

export function parseEngineersJson(jsonText: string): {
  records: EngineerRecord[];
  error?: string;
} {
  try {
    const raw = JSON.parse(jsonText) as unknown;
    if (!Array.isArray(raw) || raw.length === 0) {
      return { records: [], error: 'JSON must be a non-empty array of engineer records.' };
    }
    const records: EngineerRecord[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const item = raw[i] as Record<string, unknown>;
      const fullName = String(item.Full_Name ?? item.fullName ?? '').trim();
      const city = String(item.City ?? item.city ?? '').trim();
      if (!fullName || !city) {
        return {
          records: [],
          error: `JSON entry ${i + 1} is missing Full_Name or City.`,
        };
      }
      const rank = Number(item.Rank_Rating ?? item.rank ?? 4.6);
      const exp = Number(item.Experience_Years ?? item.experienceYears ?? 5);
      records.push({
        Engineer_ID: String(item.Engineer_ID ?? item.id ?? `CE-${200 + i}`).trim(),
        Full_Name: fullName,
        City: city,
        State: String(item.State ?? item.state ?? '').trim() || 'India',
        Phone: String(item.Phone ?? item.phone ?? 'Not listed').trim(),
        Email: String(item.Email ?? item.email ?? 'contact@example.com').trim(),
        Rank_Rating: Number.isFinite(rank)
          ? Math.min(5.0, Math.max(1.0, Math.round(rank * 10) / 10))
          : 4.6,
        Experience_Years: Number.isFinite(exp) ? Math.max(0, Math.round(exp)) : 5,
        Specialization: String(
          item.Specialization ?? item.specialization ?? 'Civil Engineering'
        ).trim(),
        Notable_Work: String(
          item.Notable_Work ?? item.notableWork ?? 'Infrastructure engineering'
        ).trim(),
      });
    }
    return { records };
  } catch {
    return { records: [], error: 'Invalid JSON syntax.' };
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportEngineersCsv(records: EngineerRecord[]): string {
  const header = EXPECTED_CSV_COLUMNS.join(',');
  const rows = records.map((r) =>
    EXPECTED_CSV_COLUMNS.map((col) => escapeCsvCell(r[col])).join(',')
  );
  return [header, ...rows].join('\n');
}

export function extractUniqueCities(records: EngineerRecord[]): string[] {
  const seen = new Set<string>();
  const cities: string[] = [];
  for (const r of records) {
    const city = r.City.trim();
    if (city && !seen.has(city)) {
      seen.add(city);
      cities.push(city);
    }
  }
  return cities;
}

export function filterAndSortEngineers(
  records: EngineerRecord[],
  options: {
    search: string;
    city: string;
    sortBy: SortOption;
  }
): EngineerRecord[] {
  const q = options.search.trim().toLowerCase();
  const cityFilter = options.city.trim();

  const filtered = records.filter((eng) => {
    if (cityFilter && cityFilter !== 'All' && eng.City !== cityFilter) {
      return false;
    }
    if (!q) return true;
    return (
      eng.Full_Name.toLowerCase().includes(q) ||
      eng.City.toLowerCase().includes(q) ||
      eng.State.toLowerCase().includes(q) ||
      eng.Notable_Work.toLowerCase().includes(q) ||
      eng.Specialization.toLowerCase().includes(q) ||
      eng.Engineer_ID.toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'experience') {
      if (b.Experience_Years !== a.Experience_Years) {
        return b.Experience_Years - a.Experience_Years;
      }
      return b.Rank_Rating - a.Rank_Rating;
    }
    if (b.Rank_Rating !== a.Rank_Rating) {
      return b.Rank_Rating - a.Rank_Rating;
    }
    return b.Experience_Years - a.Experience_Years;
  });
}

export function buildProjectHighlights(engineer: EngineerRecord): string[] {
  const parts = engineer.Notable_Work.split(/&|,|;/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length > 1) {
    return parts.map(
      (item, idx) =>
        `${idx + 1}. ${item} — ${engineer.Specialization} delivery based in ${engineer.City}, ${engineer.State}.`
    );
  }
  return [
    `Primary Deliverable: ${engineer.Notable_Work}`,
    `Practice Focus: ${engineer.Specialization} (${engineer.Experience_Years} years field and design experience)`,
    `Operating Jurisdiction: ${engineer.City}, ${engineer.State}`,
  ];
}

export function suggestNextEngineerId(records: EngineerRecord[]): string {
  let maxNum = 100;
  for (const r of records) {
    const match = r.Engineer_ID.match(/(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `CE-${maxNum + 1}`;
}
