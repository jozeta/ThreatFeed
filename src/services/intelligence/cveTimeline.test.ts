import { describe, expect, it } from 'vitest';
import type { MsrcData } from '../../types';
import type { PlatformData } from '../../types/signals';
import { buildCveTimeline } from './cveTimeline';
import type { ExploitedEvidence } from './exploited';

const CVE = 'CVE-2026-1234';
const msrc: MsrcData = {
  months: [
    { id: '2026-Apr', title: 'April 2026 Security Updates', released: '2026-04-14T07:00:00Z', cves: [{ cve: CVE, title: 'x', exploited: true, publiclyDisclosed: false, products: [] }] },
    { id: '2026-Mar', title: 'March 2026 Security Updates', released: '2026-03-10T07:00:00Z', cves: [] },
  ],
};
const platforms: PlatformData = {
  generatedAt: '2026-04-20T00:00:00Z', updates: {}, eol: [],
  apple: [
    { os: 'iOS', version: '19.4', name: 'iOS 19.4', date: '2026-04-02', url: 'https://support.apple.com/en-us/1', cves: [CVE], exploited: [] },
    { os: 'macOS', version: '16.4', name: 'macOS 16.4', date: '2026-04-02', cves: [CVE], exploited: [] },
    { os: 'iOS', version: '19.5', name: 'iOS 19.5', date: '2026-05-01', cves: [CVE], exploited: [] },
  ],
  android: [{ month: '2026-04', url: 'https://source.android.com/docs/security/bulletin/2026-04-01', cves: [{ id: CVE, spl: '2026-04-05' }] }],
};
const exploited: ExploitedEvidence[] = [
  { source: 'kev', date: '2026-03-20', label: 'CISA KEV', url: 'https://kev' },
  { source: 'ssvc', label: 'CISA SSVC', url: 'https://ssvc' },
  { source: 'euvd', date: '2026-03-12', label: 'EUVD (ENISA)', url: 'https://euvd' },
];
const news = [
  { id: 'b', title: 'Second', sourceName: 'Site B', publishedAt: '2026-03-25T10:00:00Z' },
  { id: 'a', title: 'First', sourceName: 'Site A', publishedAt: '2026-03-11T10:00:00Z' },
  { id: 'c', title: 'Latest', sourceName: 'Site C', publishedAt: '2026-04-30T10:00:00Z' },
];

describe('buildCveTimeline', () => {
  it('puts every dated event in order, dropping undated ones', () => {
    const events = buildCveTimeline({ cve: CVE, published: '2026-03-01T12:00:00.000', exploited, msrc, platforms, news });
    expect(events.map((e) => [e.date, e.kind])).toEqual([
      ['2026-03-01', 'published'],
      ['2026-03-11', 'news'],
      ['2026-03-12', 'exploited'],
      ['2026-03-20', 'kev'],
      ['2026-04-02', 'patch'],
      ['2026-04-05', 'patch'],
      ['2026-04-14', 'patch'],
      ['2026-04-30', 'news'],
    ]);
  });

  it('labels and links each event', () => {
    const events = buildCveTimeline({ cve: CVE, published: '2026-03-01', exploited, msrc, platforms, news });
    const byDate = Object.fromEntries(events.map((e) => [e.date, e]));
    expect(byDate['2026-03-01'].label).toBe('Published (NVD)');
    expect(byDate['2026-03-12']).toMatchObject({ label: 'Exploited: EUVD (ENISA)', url: 'https://euvd' });
    expect(byDate['2026-03-20']).toMatchObject({ label: 'Added to CISA KEV', url: 'https://kev' });
    expect(byDate['2026-04-02']).toMatchObject({ label: 'Apple fix: iOS 19.4, macOS 16.4', url: 'https://support.apple.com/en-us/1' });
    expect(byDate['2026-04-05']).toMatchObject({ label: 'Android bulletin 2026-04', url: 'https://source.android.com/docs/security/bulletin/2026-04-01' });
    expect(byDate['2026-04-14']).toMatchObject({ label: 'Microsoft patch: April 2026', url: `https://msrc.microsoft.com/update-guide/vulnerability/${CVE}` });
    expect(byDate['2026-03-11']).toMatchObject({ label: 'First news: Site A', detail: 'First', articleId: 'a' });
    expect(byDate['2026-04-30']).toMatchObject({ label: 'Latest news (3 articles): Site C', detail: 'Latest', articleId: 'c' });
  });

  it('shows one news event when there is one article, and a PoC date when known', () => {
    const events = buildCveTimeline({ cve: CVE, pocDate: '2026-03-02T00:00:00Z', news: [news[0]] });
    expect(events.map((e) => e.kind)).toEqual(['poc', 'news']);
    expect(events[1].label).toBe('First news: Site B');
  });

  it('dates the Android fix at the first bulletin that fixed it, the ASB over the Pixel bulletin on a tie', () => {
    const android = (list: PlatformData['android']) => buildCveTimeline({ cve: CVE, platforms: { ...platforms, apple: [], android: list } });
    // Newest first, as platforms.json lists them
    const later = android([
      { month: '2026-09', url: 'https://asb/09', cves: [{ id: CVE, spl: '2026-09-05' }] },
      { month: '2026-04', url: 'https://asb/04', cves: [{ id: CVE, spl: '2026-04-05' }] },
    ]);
    expect(later).toEqual([{ date: '2026-04-05', kind: 'patch', label: 'Android bulletin 2026-04', url: 'https://asb/04' }]);
    const tie = android([
      { month: '2026-04', url: 'https://asb/04', pixelUrl: 'https://pixel/04', cves: [{ id: CVE, spl: '2026-04-05', pixel: true }, { id: CVE, spl: '2026-04-05' }] },
    ]);
    expect(tie).toEqual([{ date: '2026-04-05', kind: 'patch', label: 'Android bulletin 2026-04', url: 'https://asb/04' }]);
    const pixelFirst = android([
      { month: '2026-01', url: 'https://asb/01', cves: [{ id: CVE, spl: '2026-01-05' }] },
      { month: '2025-12', url: 'https://asb/12', pixelUrl: 'https://pixel/12', cves: [{ id: CVE, spl: '2025-12-05', pixel: true }] },
    ]);
    expect(pixelFirst).toEqual([{ date: '2025-12-05', kind: 'patch', label: 'Pixel bulletin 2025-12', url: 'https://pixel/12' }]);
  });

  it('is empty without data, and skips malformed dates', () => {
    expect(buildCveTimeline({ cve: CVE })).toEqual([]);
    expect(buildCveTimeline({ cve: CVE, published: 'soon', news: [{ ...news[0], publishedAt: '' }] })).toEqual([]);
  });
});
