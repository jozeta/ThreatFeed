import { describe, expect, it } from 'vitest';
import type { AndroidBulletin, AppleRelease } from '../types/signals';
import { androidMonthCveCount, androidMonthSummary, appleOsOptions, applePatchDays } from './platformPatches';

const rel = (os: AppleRelease['os'], version: string, date: string, cves: string[], exploited: string[] = []): AppleRelease =>
  ({ os, version, name: `${os} ${version}`, date, cves, exploited });

const releases: AppleRelease[] = [
  rel('Safari', '27.3', '2026-12-14', ['CVE-2026-0003']),
  rel('macOS', '27.3', '2026-12-14', ['CVE-2026-0001', 'CVE-2026-0002', 'CVE-2026-0003'], ['CVE-2026-0001']),
  rel('iOS', '27.3', '2026-12-14', ['CVE-2026-0001', 'CVE-2026-0004'], ['CVE-2026-0001']),
  rel('macOS', '26.7.4', '2026-12-14', ['CVE-2026-0002']),
  rel('tvOS', '27.2.1', '2026-11-13', ['CVE-2026-0009']),
];

describe('applePatchDays', () => {
  const kev = new Set(['CVE-2026-0002', 'CVE-2026-0001']);

  it('groups releases by day, newest first, with distinct CVE counts', () => {
    const days = applePatchDays(releases, kev);
    expect(days.map(d => d.date)).toEqual(['2026-12-14', '2026-11-13']);
    const [dec] = days;
    // iOS first, then macOS (newest version first), then the rest
    expect(dec.releases.map(r => `${r.os} ${r.version}`)).toEqual(['iOS 27.3', 'macOS 27.3', 'macOS 26.7.4', 'Safari 27.3']);
    expect(dec.cves).toBe(4);
    expect(dec.exploited).toEqual(['CVE-2026-0001']);
    expect(dec.kev).toEqual(['CVE-2026-0001', 'CVE-2026-0002']);
  });

  it('filters by OS', () => {
    const days = applePatchDays(releases, kev, 'macOS');
    expect(days).toHaveLength(1);
    expect(days[0].releases.map(r => r.version)).toEqual(['27.3', '26.7.4']);
    expect(days[0].cves).toBe(3);
  });

  it('lists the operating systems present, in a fixed order', () => {
    expect(appleOsOptions(releases)).toEqual(['iOS', 'macOS', 'Safari', 'tvOS']);
  });
});

describe('androidMonthSummary', () => {
  const bulletin: AndroidBulletin = {
    month: '2026-12',
    url: 'https://example.com',
    cves: [
      { id: 'CVE-2026-1', spl: '2026-12-01', severity: 'Critical', component: 'System', type: 'EoP' },
      { id: 'CVE-2026-2', spl: '2026-12-01', severity: 'High', component: 'System', type: 'RCE' },
      { id: 'CVE-2026-3', spl: '2026-12-05', severity: 'High', component: 'Qualcomm components', type: 'EoP' },
      { id: 'CVE-2026-4', spl: '2026-12-05', severity: 'Critical', component: 'Pixel', pixel: true },
      { id: 'CVE-2026-5', spl: '2026-12-05' },
    ],
  };

  it('counts by severity (in severity order), type and component, and splits ASB from Pixel', () => {
    const s = androidMonthSummary(bulletin, new Set(['CVE-2026-3', 'CVE-2026-4']));
    expect(s.total).toBe(5);
    expect(s.asb).toBe(4);
    expect(s.pixel).toBe(1);
    expect(s.bySeverity).toEqual([['Critical', 2], ['High', 2], ['Not rated', 1]]);
    expect(s.byType).toEqual([['EoP', 2], ['Not stated', 2], ['RCE', 1]]);
    expect(s.byComponent).toEqual([['System', 2], ['Not stated', 1], ['Pixel', 1], ['Qualcomm components', 1]]);
    expect(s.critical.map(c => c.id)).toEqual(['CVE-2026-1', 'CVE-2026-4']);
    expect(s.kev.map(c => c.id)).toEqual(['CVE-2026-3', 'CVE-2026-4']);
    expect(s.partial).toBe(true); // under 40 CVEs
    expect(s.patchLevels).toEqual(['2026-12-01', '2026-12-05']);
  });

  it('counts a CVE listed in both the ASB and the Pixel bulletin once, as ASB', () => {
    const both: AndroidBulletin = { month: '2026-12', url: 'https://example.com', cves: [
      { id: 'CVE-2026-9', spl: '2026-12-05', severity: 'Critical', pixel: true },
      { id: 'CVE-2026-9', spl: '2026-12-01', severity: 'Critical' },
      { id: 'CVE-2026-8', spl: '2026-12-05', severity: 'High', pixel: true },
    ] };
    const s = androidMonthSummary(both, new Set(['CVE-2026-9']));
    expect(s.total).toBe(2);
    expect(s.asb).toBe(1);
    expect(s.pixel).toBe(1);
    expect(s.critical.map(c => [c.id, c.pixel ?? false])).toEqual([['CVE-2026-9', false]]);
    expect(s.kev.map(c => c.id)).toEqual(['CVE-2026-9']);
    expect(s.bySeverity).toEqual([['Critical', 1], ['High', 1]]);
  });

  it('does not call a full month partial', () => {
    const big = { ...bulletin, cves: Array.from({ length: 40 }, (_, i) => ({ id: `CVE-2026-${1000 + i}`, spl: '2026-12-01' })) };
    expect(androidMonthSummary(big, new Set()).partial).toBe(false);
  });
});

describe('androidMonthCveCount', () => {
  it('counts a CVE listed in both the ASB and the Pixel bulletin once', () => {
    const b: AndroidBulletin = {
      month: '2026-12', url: 'https://example.com',
      cves: [
        { id: 'CVE-2026-1', spl: '2026-12-01' },
        { id: 'CVE-2026-1', spl: '2026-12-05', pixel: true },
        { id: 'CVE-2026-2', spl: '2026-12-05' },
      ],
    };
    expect(androidMonthCveCount(b)).toBe(2);
  });
});
