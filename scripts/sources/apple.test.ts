import { describe, expect, it } from 'vitest';
import { fetchApple, mapSofaFeed, mergeApple, SOFA_FEEDS } from './apple';
import type { AppleRelease } from '../../src/types/signals';
import sofaIos from './fixtures/sofa-ios.json';
import sofaMacos from './fixtures/sofa-macos.json';
import sofaSafari from './fixtures/sofa-safari.json';

const FIXTURES: Record<string, unknown> = { 'sofa-ios.json': sofaIos, 'sofa-macos.json': sofaMacos, 'sofa-safari.json': sofaSafari };
const fixture = (name: string) => structuredClone(FIXTURES[name]);
const SINCE = '2024-12-16';

describe('mapSofaFeed', () => {
  it('maps the security releases and background security improvements of an OS feed', () => {
    const releases = mapSofaFeed(fixture('sofa-ios.json'), 'iOS', SINCE)!;
    expect(releases[0]).toEqual({
      os: 'iOS', version: '27.3', name: 'iOS 27.3 and iPadOS 27.3', date: '2026-12-14', url: 'https://support.apple.com/en-us/150141',
      cves: ['CVE-2026-125350', 'CVE-2026-112411', 'CVE-2026-113882'], exploited: ['CVE-2026-125350'],
    });
    expect(releases.map(r => r.version)).toEqual(['27.3', '26.7.4', '27.2.1', '26.3.1 (a)']); // iOS 18 (2024-09) is outside the window
    expect(releases[3]).toEqual({ os: 'iOS', version: '26.3.1 (a)', name: 'iOS 26.3.1 (a)', date: '2026-03-17', cves: [], exploited: [], bsi: true });
  });

  it('takes the CVEs of a background security improvement', () => {
    const bsi = mapSofaFeed(fixture('sofa-macos.json'), 'macOS', SINCE)!.find(r => r.bsi)!;
    expect(bsi).toEqual({ os: 'macOS', version: '26.3.2 (a)', name: 'macOS 26.3.2 (a)', date: '2026-03-17', url: 'https://support.apple.com/en-us/126604', cves: ['CVE-2026-20643'], exploited: [], bsi: true });
  });

  it('reads the Safari feed (AppVersions)', () => {
    expect(mapSofaFeed(fixture('sofa-safari.json'), 'Safari', SINCE)!.map(r => r.name)).toEqual(['Safari 27.3']);
  });

  it('returns null for something that is not a SOFA feed, and skips malformed releases', () => {
    expect(mapSofaFeed({ hello: 1 }, 'iOS', SINCE)).toBeNull();
    expect(mapSofaFeed(null, 'iOS', SINCE)).toBeNull();
    const raw = { OSVersions: [{ SecurityReleases: [{ ProductVersion: '1', UpdateName: 'x', ReleaseDate: 'soon' }, 'junk', { ProductVersion: '27.1', UpdateName: 'iOS 27.1', ReleaseDate: '2026-10-23T00:00:00Z', SecurityInfo: 'javascript:x', CVEs: { bad: {} }, ActivelyExploitedCVEs: 'x' }] }] };
    expect(mapSofaFeed(raw, 'iOS', SINCE)).toEqual([{ os: 'iOS', version: '27.1', name: 'iOS 27.1', date: '2026-10-23', cves: [], exploited: [] }]);
  });
});

describe('mergeApple', () => {
  it('dedupes, keeps the window and sorts newest first', () => {
    const r = (os: AppleRelease['os'], version: string, date: string): AppleRelease => ({ os, version, name: `${os} ${version}`, date, cves: [], exploited: [] });
    const merged = mergeApple([r('macOS', '27.3', '2026-12-14'), r('iOS', '27.3', '2026-12-14'), r('iOS', '27.3', '2026-12-14'), r('iOS', '18.0', '2024-09-16'), r('iOS', '27.2.1', '2026-11-09')], SINCE);
    expect(merged.map(x => x.name)).toEqual(['iOS 27.3', 'macOS 27.3', 'iOS 27.2.1']);
  });
});

describe('fetchApple', () => {
  const feeds: Record<string, unknown> = { iOS: fixture('sofa-ios.json'), macOS: fixture('sofa-macos.json'), Safari: fixture('sofa-safari.json') };
  const urlOs = (url: string) => SOFA_FEEDS.find(f => f.url === url)!.os;

  it('keeps the previous releases of an OS whose feed failed', async () => {
    const previousTv: AppleRelease = { os: 'tvOS', version: '27.3', name: 'tvOS 27.3', date: '2026-12-14', cves: [], exploited: [] };
    const out = await fetchApple(async url => {
      const os = urlOs(url);
      if (!feeds[os]) throw new Error('HTTP 503');
      return feeds[os];
    }, [previousTv], SINCE);
    expect(out.data.some(r => r.os === 'tvOS')).toBe(true);
    expect(out.data.filter(r => r.os === 'Safari')).toHaveLength(1);
    expect(out.detail).toMatch(/tvOS.*HTTP 503/);
  });

  it('keeps the previous releases of an OS whose feed is valid but empty (renamed or emptied upstream)', async () => {
    const previousTv: AppleRelease = { os: 'tvOS', version: '27.3', name: 'tvOS 27.3', date: '2026-12-14', cves: [], exploited: [] };
    const out = await fetchApple(async url => {
      const os = urlOs(url);
      return os === 'tvOS' ? { OSVersions: [] } : feeds[os] ?? { OSVersions: [] };
    }, [previousTv], SINCE);
    expect(out.data).toContainEqual(previousTv);
    expect(out.detail).toMatch(/tvOS \(no releases\)/);
  });

  it('accepts an empty feed when the previous data had no releases of that OS in the window', async () => {
    const oldTv: AppleRelease = { os: 'tvOS', version: '17.0', name: 'tvOS 17.0', date: '2023-09-18', cves: [], exploited: [] };
    const out = await fetchApple(async url => feeds[urlOs(url)] ?? { OSVersions: [] }, [oldTv], SINCE);
    expect(out.data.some(r => r.os === 'tvOS')).toBe(false);
    expect(out.detail ?? '').not.toMatch(/tvOS/);
  });

  it('fails when every feed fails', async () => {
    await expect(fetchApple(async () => { throw new Error('HTTP 500'); }, [], SINCE)).rejects.toThrow(/HTTP 500/);
  });
});
