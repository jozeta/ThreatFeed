import { describe, expect, it, vi } from 'vitest';
import { buildPlatforms, windows, type PlatformFetchers } from './platforms';
import type { PlatformData } from '../../src/types/signals';

const NOW = Date.parse('2026-12-16T06:00:00.000Z');
const NOW_ISO = new Date(NOW).toISOString();
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString();

const apple = [{ os: 'iOS' as const, version: '27.3', name: 'iOS 27.3', date: '2026-12-14', cves: ['CVE-2026-1001'], exploited: [] }];
const android = [{ month: '2026-12', url: 'https://source.android.com/docs/security/bulletin/2026/2026-12-01', cves: [{ id: 'CVE-2026-2001', spl: '2026-12-05' }] }];
const eol = [{ product: 'ios' as const, cycle: '27', label: 'iOS 27', eol: false, maintained: true }];
const fresh = {
  apple: [{ ...apple[0], version: '27.4', name: 'iOS 27.4' }],
  android: [{ ...android[0], month: '2027-01' }],
  eol: [{ ...eol[0], cycle: '28', label: 'iOS 28' }],
};

const fetchers = (fail: Partial<Record<'apple' | 'android' | 'eol', boolean>> = {}): PlatformFetchers => ({
  apple: vi.fn(async () => { if (fail.apple) throw new Error('HTTP 503'); return { data: fresh.apple }; }),
  android: vi.fn(async () => { if (fail.android) throw new Error('HTTP 503'); return { data: fresh.android }; }),
  eol: vi.fn(async () => { if (fail.eol) throw new Error('HTTP 503'); return { data: fresh.eol }; }),
});
const previousFile = (updates: PlatformData['updates']): PlatformData => ({ generatedAt: hoursAgo(1), updates, apple, android, eol });

describe('windows', () => {
  it('reaches back 24 months for releases and bulletins and 8 years for support data', () => {
    expect(windows(NOW)).toEqual({ appleSince: '2024-12-16', androidSinceMonth: '2025-01', eolSince: '2018-12-16' });
  });
});

describe('buildPlatforms', () => {
  it('fetches every section on a first run', async () => {
    const f = fetchers();
    const out = await buildPlatforms({ data: null }, f, NOW);
    expect(out.data).toEqual({ generatedAt: NOW_ISO, updates: { apple: NOW_ISO, android: NOW_ISO, eol: NOW_ISO }, ...fresh });
    expect(out.statuses.map(s => s.status)).toEqual(['ok', 'ok', 'ok']);
  });

  it('carries sections over until they are due (Apple 4 h, Android and support data a day)', async () => {
    const f = fetchers();
    const updates = { apple: hoursAgo(3), android: hoursAgo(23), eol: hoursAgo(23) };
    const out = await buildPlatforms({ data: previousFile(updates) }, f, NOW);
    expect(f.apple).not.toHaveBeenCalled();
    expect(f.android).not.toHaveBeenCalled();
    expect(f.eol).not.toHaveBeenCalled();
    expect(out.data).toEqual({ generatedAt: NOW_ISO, updates, apple, android, eol });
    expect(out.statuses.map(s => s.status)).toEqual(['cached', 'cached', 'cached']);
  });

  it('fetches a section that is due', async () => {
    const f = fetchers();
    const out = await buildPlatforms({ data: previousFile({ apple: hoursAgo(5), android: hoursAgo(1), eol: hoursAgo(1) }) }, f, NOW);
    expect(f.apple).toHaveBeenCalledWith(apple, '2024-12-16');
    expect(out.data!.apple).toEqual(fresh.apple);
    expect(out.data!.updates.apple).toBe(NOW_ISO);
    expect(out.data!.android).toEqual(android);
  });

  it('passes the previous bulletins and fetch time to the Android source (for If-Modified-Since)', async () => {
    const f = fetchers();
    const at = hoursAgo(30);
    await buildPlatforms({ data: previousFile({ android: at }) }, f, NOW);
    expect(f.android).toHaveBeenCalledWith(android, at, '2025-01');
  });

  it('keeps the previous section and its time when a fetch fails', async () => {
    const out = await buildPlatforms({ data: previousFile({ apple: hoursAgo(5) }) }, fetchers({ apple: true }), NOW);
    expect(out.data!.apple).toEqual(apple);
    expect(out.data!.updates.apple).toBe(hoursAgo(5));
    expect(out.statuses[0]).toMatchObject({ id: 'platforms-apple', status: 'cached' });
    expect(out.statuses[0].detail).toMatch(/HTTP 503/);
  });

  it('fetches a section the previous file has no data for, even when its time is recent', async () => {
    const f = fetchers();
    await buildPlatforms({ data: { ...previousFile({ apple: hoursAgo(1) }), apple: [] } }, f, NOW);
    expect(f.apple).toHaveBeenCalled();
  });

  it('treats an empty fresh section as a failure', async () => {
    const f = fetchers();
    f.eol = vi.fn(async () => ({ data: [] }));
    const out = await buildPlatforms({ data: previousFile({}) }, f, NOW);
    expect(out.data!.eol).toEqual(eol);
    expect(out.statuses[2].status).toBe('cached');
  });

  it('writes a first file with an empty section when there was nothing published to lose', async () => {
    const out = await buildPlatforms({ data: null }, fetchers({ android: true }), NOW);
    expect(out.data!.android).toEqual([]);
    expect(out.data!.updates.android).toBeUndefined();
    expect(out.statuses[1].status).toBe('failed');
  });

  it('does not write when the published file could not be read and a section failed', async () => {
    const out = await buildPlatforms({ data: null, error: 'HTTP 502' }, fetchers({ eol: true }), NOW);
    expect(out.data).toBeNull();
    expect(out.reason).toMatch(/HTTP 502/);
  });

  it('writes when the published file could not be read but every section was fetched', async () => {
    const out = await buildPlatforms({ data: null, error: 'HTTP 502' }, fetchers(), NOW);
    expect(out.data).not.toBeNull();
  });

  it('does not write an empty file', async () => {
    const out = await buildPlatforms({ data: null }, fetchers({ apple: true, android: true, eol: true }), NOW);
    expect(out.data).toBeNull();
  });
});
