import type { KevEntry, ZeroDayPlatform } from '../../types';
import type { AppleRelease, CveSignals } from '../../types/signals';

export type { ZeroDayPlatform };

export interface ZeroDayEntry {
  cve: string;
  platform: ZeroDayPlatform;
  date: string; // YYYY-MM-DD of the earliest evidence
  sources: ('kev' | 'apple' | 'chrome' | 'msrc')[];
}

export interface ZeroDayLedger {
  entries: ZeroDayEntry[]; // newest first
  years: ({ year: string } & Record<ZeroDayPlatform, number>)[]; // ascending; years without entries are absent
}

function kevPlatform({ vendor, product }: KevEntry): ZeroDayPlatform | null {
  const v = vendor.toLowerCase();
  const p = product.toLowerCase();
  // Chrome first: "Chrome for Android" is a browser zero-day, not an Android one
  if (p.includes('chrom')) return 'chrome';
  if (v === 'android' || p.includes('android')) return 'android';
  if (v === 'apple') return 'apple';
  if (v === 'microsoft') return 'microsoft';
  return null;
}

/** CVEs exploited on each platform, each counted once per platform and dated by its earliest evidence */
export function zeroDayLedger({ kev, signals, apple }: {
  kev: readonly KevEntry[];
  signals: CveSignals | null;
  apple: readonly AppleRelease[];
}): ZeroDayLedger {
  const found = new Map<string, ZeroDayEntry>();
  // Evidence without a date can't open an entry, only add its source to a dated one
  const add = (cve: string, platform: ZeroDayPlatform, source: ZeroDayEntry['sources'][number], date?: string) => {
    const key = `${platform} ${cve}`;
    const entry = found.get(key);
    if (!entry) {
      if (date) found.set(key, { cve, platform, date, sources: [source] });
      return;
    }
    if (date && date < entry.date) entry.date = date;
    if (!entry.sources.includes(source)) entry.sources.push(source);
  };

  for (const release of apple) {
    for (const cve of release.exploited) add(cve, 'apple', 'apple', release.date);
  }
  for (const k of kev) {
    const platform = kevPlatform(k);
    if (platform) add(k.cve, platform, 'kev', k.dateAdded);
  }
  // Dated signals first, so an undated one finds its entry whatever the order in the file
  const flagged = Object.entries(signals?.exploited ?? {})
    .flatMap(([cve, sources]) => sources.map((s) => ({ cve, ...s })))
    .sort((a, b) => Number(!a.date) - Number(!b.date));
  for (const { cve, source, date } of flagged) {
    if (source === 'chrome') add(cve, 'chrome', source, date);
    else if (source === 'msrc') add(cve, 'microsoft', source, date);
  }

  const entries = [...found.values()].sort((a, b) => b.date.localeCompare(a.date) || a.cve.localeCompare(b.cve));
  const years = new Map<string, ZeroDayLedger['years'][number]>();
  for (const { date, platform } of entries) {
    const year = date.slice(0, 4);
    const row = years.get(year) ?? { year, apple: 0, android: 0, chrome: 0, microsoft: 0 };
    row[platform]++;
    years.set(year, row);
  }
  return { entries, years: [...years.values()].sort((a, b) => a.year.localeCompare(b.year)) };
}
