import { describe, expect, it, vi } from 'vitest';
import type { CveSignals } from '../../src/types/signals';
import type { Article, DataSourceStatus, MsrcData } from '../../src/types';
import { parseCveSignals } from '../../src/services/cveSignals';
import { buildCveSignals, mergeFlags, previousCveSignals, type CveSignalsDeps } from './cveSignals';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString();

const euvdPage = { items: [{ aliases: 'CVE-2026-1001\nGHSA-x', exploitedSince: 'Dec 15, 2026, 12:00:00 AM' }], total: 1 };
const csv = 'id,codes\n50592,CVE-2021-44228\n1,CVE-1999-1015\n';
const rss = '<rss><channel><lastBuildDate>Wed, 16 Dec 2026 06:27:13 GMT</lastBuildDate><item><title>CVE-2026-145421</title></item></channel></rss>';

function deps(over: Partial<CveSignalsDeps> = {}) {
  const reports: DataSourceStatus[] = [];
  const getJson = vi.fn(async (url: string) => {
    if (url.includes('euvd')) return euvdPage;
    if (url.includes('vulncheck')) return { _meta: {}, data: [{ cve: ['CVE-2026-1002'], date_added: '2026-12-01T00:00:00Z' }] };
    throw new Error(`unexpected ${url}`);
  });
  const getText = vi.fn(async (url: string) => (url.includes('exploitdb') ? csv : rss));
  const d: CveSignalsDeps = {
    now: NOW,
    previous: null,
    getJson,
    getText,
    msrc: { months: [{ id: '2026-Dec', title: 'Dec', released: '2026-12-08T08:00:00Z', cves: [{ cve: 'CVE-2026-2001', title: 't', exploited: true, publiclyDisclosed: false, products: [] }] }] } as MsrcData,
    articles: [{ id: 'a', sourceId: 'chrome-releases', title: 't', link: 'https://x', publishedAt: '2026-12-10T00:00:00Z', content: 'Google is aware that an exploit for CVE-2026-3001 exists in the wild.' } as Article],
    keepExploitDb: cve => cve >= 'CVE-2016',
    report: s => reports.push(s),
    delayMs: 0,
    ...over,
  };
  return { d, reports, getJson, getText };
}

describe('mergeFlags', () => {
  it('keeps one entry per source and CVE, the earliest date winning', () => {
    const into: CveSignals['exploited'] = { 'CVE-2026-1': [{ source: 'euvd', date: '2026-12-10' }, { source: 'msrc' }] };
    mergeFlags(into, [
      { cve: 'CVE-2026-1', source: { source: 'euvd', date: '2026-12-01' } },
      { cve: 'CVE-2026-1', source: { source: 'euvd', date: '2026-12-20' } },
      { cve: 'CVE-2026-1', source: { source: 'msrc', date: '2026-12-08' } },
      { cve: 'CVE-2026-2', source: { source: 'chrome' } },
    ]);
    expect(into).toEqual({
      'CVE-2026-1': [{ source: 'euvd', date: '2026-12-01' }, { source: 'msrc', date: '2026-12-08' }],
      'CVE-2026-2': [{ source: 'chrome' }],
    });
  });
});

describe('buildCveSignals', () => {
  it('builds every section on a first run (VulnCheck skipped silently without a key)', async () => {
    const { d, reports, getJson } = deps();
    const out = await buildCveSignals(d);
    expect(out.exploited).toEqual({
      'CVE-2026-1001': [{ source: 'euvd', date: '2026-12-15' }],
      'CVE-2026-2001': [{ source: 'msrc', date: '2026-12-08' }],
      'CVE-2026-3001': [{ source: 'chrome', date: '2026-12-10' }],
    });
    expect(out.exploitDb).toEqual({ 'CVE-2021-44228': [50592] }); // the 1999 CVE is filtered out
    expect(out.trending).toEqual([{ cve: 'CVE-2026-145421', rank: 1 }]);
    expect(out.trendingAt).toBe('2026-12-16T06:27:13.000Z');
    expect(out.updates).toEqual({ euvd: hoursAgo(0), exploitdb: hoursAgo(0), trending: hoursAgo(0) });
    expect(out.generatedAt).toBe(hoursAgo(0));
    expect(getJson.mock.calls.some(([u]) => u.includes('vulncheck'))).toBe(false);
    expect(getJson.mock.calls[0][0]).not.toContain('fromUpdatedDate'); // a full EUVD read
    expect(reports.map(r => `${r.id}:${r.status}`)).toEqual(['euvd:ok', 'exploitdb:ok', 'cvemon:ok']);
  });

  it('fetches VulnCheck with a key and never puts the key in a report', async () => {
    const { d, reports } = deps({ vulncheckKey: 'k-123' });
    const out = await buildCveSignals(d);
    expect(out.exploited['CVE-2026-1002']).toEqual([{ source: 'vulncheck', date: '2026-12-01' }]);
    expect(out.updates.vulncheck).toBe(hoursAgo(0));
    expect(JSON.stringify(reports)).not.toContain('k-123');
  });

  it('carries sections over until they are due, and reads EUVD incrementally', async () => {
    const previous: CveSignals = {
      generatedAt: hoursAgo(0.5),
      updates: { euvd: hoursAgo(2), exploitdb: hoursAgo(5), trending: hoursAgo(0.5), vulncheck: hoursAgo(3) },
      exploited: { 'CVE-2025-1': [{ source: 'vulncheck', date: '2025-01-01' }], 'CVE-2025-2': [{ source: 'chrome', date: '2025-06-30' }] },
      exploitDb: { 'CVE-2020-1001': [9] },
      trending: [{ cve: 'CVE-2025-9', rank: 1 }],
      trendingAt: hoursAgo(1),
    };
    const { d, getJson, getText } = deps({ previous, vulncheckKey: 'k' });
    const out = await buildCveSignals(d);
    expect(getJson).not.toHaveBeenCalled();
    expect(getText).not.toHaveBeenCalled();
    expect(out.updates).toEqual(previous.updates);
    expect(out.exploitDb).toEqual(previous.exploitDb);
    expect(out.trending).toEqual(previous.trending);
    expect(out.trendingAt).toBe(previous.trendingAt);
    // Vendor flags accumulate on top of what was carried over
    expect(out.exploited['CVE-2025-2']).toEqual([{ source: 'chrome', date: '2025-06-30' }]);
    expect(out.exploited['CVE-2026-2001']).toEqual([{ source: 'msrc', date: '2026-12-08' }]);
    expect(out.exploited['CVE-2025-1']).toEqual([{ source: 'vulncheck', date: '2025-01-01' }]);

    const later = deps({ previous, now: NOW + 7 * 3600_000 });
    await buildCveSignals(later.d);
    expect(later.getJson.mock.calls[0][0]).toContain('fromUpdatedDate=2026-12-15'); // a day before the last read
  });

  it('replaces a full-list source, so entries it dropped go away', async () => {
    const previous: CveSignals = {
      generatedAt: hoursAgo(30), updates: {}, exploitDb: {}, trending: [],
      exploited: { 'CVE-2025-1': [{ source: 'vulncheck', date: '2025-01-01' }, { source: 'msrc', date: '2025-01-14' }], 'CVE-2025-3': [{ source: 'euvd' }] },
    };
    const { d } = deps({ previous, vulncheckKey: 'k' });
    const out = await buildCveSignals(d);
    expect(out.exploited['CVE-2025-1']).toEqual([{ source: 'msrc', date: '2025-01-14' }]);
    expect(out.exploited['CVE-2025-3']).toBeUndefined(); // EUVD was read in full (no previous EUVD update time)
  });

  it('fails soft per section, keeping the previous data and update time', async () => {
    const previous: CveSignals = {
      generatedAt: hoursAgo(30), updates: { euvd: hoursAgo(30), exploitdb: hoursAgo(30), trending: hoursAgo(30) },
      exploited: { 'CVE-2025-3': [{ source: 'euvd', date: '2025-03-03' }] },
      exploitDb: { 'CVE-2020-1001': [9] }, trending: [{ cve: 'CVE-2025-9', rank: 1 }],
    };
    const { d, reports } = deps({
      previous,
      getJson: vi.fn(async () => { throw new Error('HTTP 503'); }),
      getText: vi.fn(async () => '<html>oops</html>'),
    });
    const out = await buildCveSignals(d);
    expect(out.updates).toEqual(previous.updates);
    expect(out.exploited['CVE-2025-3']).toEqual([{ source: 'euvd', date: '2025-03-03' }]);
    expect(out.exploitDb).toEqual(previous.exploitDb);
    expect(out.trending).toEqual(previous.trending);
    expect(reports.map(r => `${r.id}:${r.status}`)).toEqual(['euvd:cached', 'exploitdb:cached', 'cvemon:cached']);
    expect(reports[0].detail).toContain('HTTP 503');
  });

  it('keeps a previous euvd timestamp when an incomplete first read stops at the cap', async () => {
    let call = 0;
    const big = async () => ({ items: Array.from({ length: 100 }, (_, i) => ({ aliases: `CVE-2026-${5000 + 100 * call + i}` })), total: 5000, _: call++ });
    const { d, reports } = deps({ getJson: vi.fn(big), euvdMaxPages: 2 });
    const out = await buildCveSignals(d);
    expect(out.updates.euvd).toBeUndefined();
    expect(Object.keys(out.exploited).filter(c => c.startsWith('CVE-2026-5'))).toHaveLength(200);
    expect(reports[0].status).toBe('failed');
  });

  it('retries an incomplete EUVD read on its 6 h cadence, without marking it complete', async () => {
    let call = 0;
    const big = vi.fn(async (url: string) => {
      if (!url.includes('euvd')) throw new Error(`unexpected ${url}`);
      return { items: Array.from({ length: 100 }, (_, i) => ({ aliases: `CVE-2026-${5000 + 100 * call + i}` })), total: 5000, _: call++ };
    });
    const first = await buildCveSignals(deps({ getJson: big, euvdMaxPages: 2 }).d);
    expect(first.updates.euvd).toBeUndefined();
    expect(first.attempts?.euvd).toBe(new Date(NOW).toISOString());
    // As the next run reads it back from the published file
    const previous = parseCveSignals(JSON.parse(JSON.stringify(first)));
    expect(previous?.attempts?.euvd).toBe(first.attempts?.euvd);

    big.mockClear();
    const soon = deps({ getJson: big, euvdMaxPages: 2, previous, now: NOW + 30 * 60_000 });
    const second = await buildCveSignals(soon.d);
    expect(big).not.toHaveBeenCalled();
    expect(soon.reports[0]).toMatchObject({ id: 'euvd', status: 'cached' });
    expect(second.updates.euvd).toBeUndefined();
    expect(second.attempts?.euvd).toBe(first.attempts?.euvd);

    const later = deps({ getJson: big, euvdMaxPages: 2, previous, now: NOW + 6 * 3600_000 });
    await buildCveSignals(later.d);
    expect(big).toHaveBeenCalledTimes(2);
    expect(big.mock.calls[0][0]).not.toContain('fromUpdatedDate'); // still a full read

    // A complete read clears the attempt
    const done = deps({ previous, now: NOW + 6 * 3600_000 });
    const third = await buildCveSignals(done.d);
    expect(third.updates.euvd).toBe(new Date(NOW + 6 * 3600_000).toISOString());
    expect(third.attempts?.euvd).toBeUndefined();
  });
});

describe('previousCveSignals', () => {
  const file = (generatedAt: string) => ({ generatedAt, updates: {}, exploited: { 'CVE-2026-1001': [{ source: 'msrc' }] }, exploitDb: {}, trending: [] });

  it('builds on the cached copy when the published one is unreadable', () => {
    const r = previousCveSignals(JSON.stringify(file(hoursAgo(1))), { data: null, error: 'HTTP 503' });
    expect(r).toMatchObject({ write: true, source: 'cache' });
    expect(r.base?.exploited['CVE-2026-1001']).toEqual([{ source: 'msrc' }]);
  });

  it('writes nothing when neither copy can be read and the published one may exist', () => {
    expect(previousCveSignals(null, { data: null, error: 'HTTP 503' })).toMatchObject({ base: null, write: false });
    expect(previousCveSignals('not json', { data: null, error: 'timeout' })).toMatchObject({ base: null, write: false });
  });

  it('starts fresh only when nothing is published yet (404) and there is no cache', () => {
    expect(previousCveSignals(null, { data: null })).toMatchObject({ base: null, write: true });
  });

  it('takes the newer of the two copies', () => {
    const published = parseCveSignals(file(hoursAgo(1)));
    expect(previousCveSignals(JSON.stringify(file(hoursAgo(2))), { data: published }).source).toBe('published');
    expect(previousCveSignals(JSON.stringify(file(hoursAgo(0.5))), { data: published }).source).toBe('cache');
  });
});
