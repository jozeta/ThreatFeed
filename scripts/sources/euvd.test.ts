import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { euvdDay, fetchEuvdExploited, mapEuvdItems } from './euvd';

const fixture = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/euvd-search.json'), 'utf8'));

describe('euvdDay', () => {
  it('reads ENISA\'s date format as a calendar day', () => {
    expect(euvdDay('Dec 15, 2026, 12:00:00 AM')).toBe('2026-12-15');
    expect(euvdDay('Mar 5, 2024, 11:59:59 PM')).toBe('2024-03-05');
    expect(euvdDay('2025-07-01T00:00:00Z')).toBe('2025-07-01');
    expect(euvdDay('Foo 5, 2024')).toBeUndefined();
    expect(euvdDay(undefined)).toBeUndefined();
  });
});

describe('mapEuvdItems', () => {
  it('maps the CVE aliases of real search results to an EUVD flag with the exploited-since day', () => {
    expect(mapEuvdItems(fixture.items)).toEqual([
      { cve: 'CVE-2026-142119', source: { source: 'euvd', date: '2026-12-15' } },
      { cve: 'CVE-2026-123903', source: { source: 'euvd', date: '2026-12-15' } },
      { cve: 'CVE-2026-145717', source: { source: 'euvd', date: '2024-12-05' } },
    ]);
  });

  it('skips entries without a CVE alias and keeps ones without a date', () => {
    expect(mapEuvdItems([{ aliases: 'GHSA-xxxx' }, { aliases: 'CVE-2020-1001\nCVE-2020-1002' }, null, { aliases: 3 }])).toEqual([
      { cve: 'CVE-2020-1001', source: { source: 'euvd' } },
      { cve: 'CVE-2020-1002', source: { source: 'euvd' } },
    ]);
  });
});

describe('fetchEuvdExploited', () => {
  const page = (n: number, total: number) => ({ items: Array.from({ length: n }, (_, i) => ({ aliases: `CVE-2026-${1000 + i}`, exploitedSince: 'Dec 1, 2026, 12:00:00 AM' })), total });

  it('pages through the exploited search, 100 at a time, from the given update day', async () => {
    const getJson = vi.fn()
      .mockResolvedValueOnce(page(100, 150))
      .mockResolvedValueOnce(page(50, 150));
    const out = await fetchEuvdExploited(getJson, { since: '2026-12-14', delayMs: 0 });
    expect(out.requests).toBe(2);
    expect(out.entries).toHaveLength(150);
    expect(out.complete).toBe(true);
    expect(getJson.mock.calls[0][0]).toBe('https://euvdservices.enisa.europa.eu/api/search?exploited=true&size=100&page=0&fromUpdatedDate=2026-12-14');
    expect(getJson.mock.calls[1][0]).toContain('page=1');
  });

  it('stops at the page cap and says it is incomplete', async () => {
    const getJson = vi.fn().mockResolvedValue(page(100, 1000));
    const out = await fetchEuvdExploited(getJson, { maxPages: 2, delayMs: 0 });
    expect(out.requests).toBe(2);
    expect(out.complete).toBe(false);
    expect(getJson.mock.calls[0][0]).not.toContain('fromUpdatedDate');
  });

  it('throws on a malformed answer', async () => {
    await expect(fetchEuvdExploited(vi.fn().mockResolvedValue({ nope: 1 }), { delayMs: 0 })).rejects.toThrow(/EUVD/);
  });
});
