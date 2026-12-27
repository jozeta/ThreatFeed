import { describe, expect, it } from 'vitest';
import type { AndroidBulletin, AppleRelease } from '../types/signals';
import { checkAndroid, checkApple, cleanMyDevices, compareAppleVersions, parseAppleVersion, parseSpl } from './deviceCheck';

const rel = (os: AppleRelease['os'], version: string, date: string, cves: string[] = [], exploited: string[] = [], bsi = false): AppleRelease =>
  ({ os, version, name: `${os} ${version}`, date, cves, exploited, ...(bsi ? { bsi: true } : {}) });

// Newest first, as platforms.json lists them
const apple: AppleRelease[] = [
  rel('iOS', '27.3', '2026-12-14', ['CVE-2026-0010', 'CVE-2026-0011'], ['CVE-2026-0010']),
  rel('iOS', '26.7.4', '2026-12-14', ['CVE-2026-0011', 'CVE-2026-0012']),
  rel('macOS', '26.7.4', '2026-12-14', ['CVE-2026-0099'], ['CVE-2026-0099']),
  rel('iOS', '26.7.3', '2026-11-09', ['CVE-2026-0020', 'CVE-2026-0021'], ['CVE-2026-0020']),
  rel('iOS', '26.7.2', '2026-10-01', ['CVE-2026-0030']),
  rel('iOS', '26.3.1 (a)', '2026-03-17', ['CVE-2026-0040'], [], true),
  rel('iOS', '26.3.1', '2026-03-01', ['CVE-2026-0041']),
  rel('iOS', '18.7.12', '2026-11-09', ['CVE-2026-0020']),
];

describe('parseAppleVersion', () => {
  it('reads plain versions, an OS name prefix and a BSI suffix', () => {
    expect(parseAppleVersion('26.7.2')).toEqual({ parts: [26, 7, 2], bsi: '' });
    expect(parseAppleVersion(' iOS 27 ')).toEqual({ parts: [27], bsi: '' });
    expect(parseAppleVersion('26.3.1 (a)')).toEqual({ parts: [26, 3, 1], bsi: 'a' });
    expect(parseAppleVersion('26.3.1(b)')).toEqual({ parts: [26, 3, 1], bsi: 'b' });
  });
  it('rejects anything else', () => {
    for (const bad of ['', 'abc', '26..1', '26.7.2.1.5', '1234.1', '26.1 beta', '26.1 (aa)']) expect(parseAppleVersion(bad)).toBeNull();
  });
});

describe('compareAppleVersions', () => {
  it('pads missing parts with zeros', () => {
    expect(compareAppleVersions('26.7', '26.7.0')).toBe(0);
    expect(compareAppleVersions('26.7', '26.7.1')).toBeLessThan(0);
    expect(compareAppleVersions('27', '26.9.9')).toBeGreaterThan(0);
    expect(compareAppleVersions('26.10', '26.9')).toBeGreaterThan(0);
  });
  it('puts a BSI after its base version and before the next one', () => {
    expect(compareAppleVersions('26.3.1 (a)', '26.3.1')).toBeGreaterThan(0);
    expect(compareAppleVersions('26.3.1 (a)', '26.3.2')).toBeLessThan(0);
    expect(compareAppleVersions('26.3.1 (b)', '26.3.1 (a)')).toBeGreaterThan(0);
  });
});

describe('checkApple', () => {
  const kev = new Set(['CVE-2026-0021', 'CVE-2026-0011']);

  it('lists the same-line releases after the version, with the exploited CVEs and the release that first fixes each', () => {
    const r = checkApple(apple, 'ios', '26.7.2', kev);
    expect(r.status).toBe('behind');
    expect(r.missing.map(m => m.version)).toEqual(['26.7.3', '26.7.4']); // oldest first
    expect(r.latestInLine?.version).toBe('26.7.4');
    expect(r.newerMajor?.version).toBe('27.3');
    expect(r.totalCves).toBe(4);
    expect(r.exploited).toEqual([
      { cve: 'CVE-2026-0020', fixedIn: '26.7.3', apple: true, kev: false },
      { cve: 'CVE-2026-0021', fixedIn: '26.7.3', apple: false, kev: true },
      { cve: 'CVE-2026-0011', fixedIn: '26.7.4', apple: false, kev: true },
    ]);
  });

  it('counts a BSI as after its base version', () => {
    const r = checkApple(apple, 'ios', '26.3.1', kev);
    expect(r.missing[0].version).toBe('26.3.1 (a)');
    expect(checkApple(apple, 'ios', '26.3.1 (a)', kev).missing[0].version).toBe('26.7.2');
  });

  it('is up to date on the newest release of its line, still naming a newer major', () => {
    const r = checkApple(apple, 'ios', '26.7.4', kev);
    expect(r.status).toBe('up-to-date');
    expect(r.missing).toEqual([]);
    expect(r.newerMajor?.version).toBe('27.3');
    expect(checkApple(apple, 'ios', '27.3', kev)).toMatchObject({ status: 'up-to-date', newerMajor: undefined });
  });

  it('keeps macOS and iOS apart', () => {
    expect(checkApple(apple, 'macos', '26.7.3', kev)).toMatchObject({ status: 'behind', exploited: [{ cve: 'CVE-2026-0099', fixedIn: '26.7.4', apple: true, kev: false }] });
  });

  it('tells an OS without any releases apart from a version line without them', () => {
    expect(checkApple([], 'ios', '26.1', kev).status).toBe('no-data');
    expect(checkApple(apple.filter(r => r.os !== 'macOS'), 'macos', '26.1', kev).status).toBe('no-data');
  });

  it('says when it has no releases for that line, and when the version is invalid', () => {
    expect(checkApple(apple, 'ios', '15.8', kev).status).toBe('unknown-line');
    expect(checkApple(apple, 'ios', '28.0', kev).status).toBe('up-to-date');
    expect(checkApple(apple, 'ios', 'nope', kev).status).toBe('invalid');
  });
});

describe('parseSpl', () => {
  it('accepts YYYY-MM-DD and YYYY-MM (as the first of the month)', () => {
    expect(parseSpl('2026-10-05')).toBe('2026-10-05');
    expect(parseSpl(' 2026-10 ')).toBe('2026-10-01');
  });
  it('rejects invalid dates', () => {
    for (const bad of ['', '2026', '2026-13', '2026-00-01', '2026-10-32', '26-10-01', '2026/10/01']) expect(parseSpl(bad)).toBeNull();
  });
});

describe('checkAndroid', () => {
  const bulletins: AndroidBulletin[] = [
    { month: '2026-12', url: 'https://example.com/12', cves: [
      { id: 'CVE-2026-1201', spl: '2026-12-01', severity: 'Critical' },
      { id: 'CVE-2026-1202', spl: '2026-12-05', severity: 'High' },
      { id: 'CVE-2026-1203', spl: '2026-12-05', severity: 'Critical', pixel: true },
    ] },
    { month: '2026-11', url: 'https://example.com/11', cves: [
      { id: 'CVE-2026-1101', spl: '2026-11-01', severity: 'High' },
      { id: 'CVE-2026-1102', spl: '2026-11-05', severity: 'Moderate' },
    ] },
    { month: '2026-10', url: 'https://example.com/10', cves: [{ id: 'CVE-2026-1001', spl: '2026-10-01', severity: 'Critical' }] },
  ];
  const kev = new Set(['CVE-2026-1102', 'CVE-2026-1203']);

  it('lists the CVEs fixed after the patch level by month, newest first', () => {
    const r = checkAndroid(bulletins, '2026-11-01', kev, false);
    expect(r.status).toBe('behind');
    expect(r.missing.map(m => [m.bulletin.month, m.cves.map(c => c.id)])).toEqual([
      ['2026-12', ['CVE-2026-1201', 'CVE-2026-1202']],
      ['2026-11', ['CVE-2026-1102']],
    ]);
    expect(r.exploited.map(c => c.id)).toEqual(['CVE-2026-1102']);
    expect(r.critical.map(c => c.id)).toEqual(['CVE-2026-1201']);
    expect(r.totalCves).toBe(3);
    expect(r.latestSpl).toBe('2026-12-05');
  });

  it('adds the Pixel bulletin fixes for a Pixel', () => {
    const r = checkAndroid(bulletins, '2026-11', kev, true);
    expect(r.exploited.map(c => c.id)).toEqual(['CVE-2026-1203', 'CVE-2026-1102']);
    expect(r.critical.map(c => c.id)).toEqual(['CVE-2026-1201', 'CVE-2026-1203']);
  });

  it('is up to date at or after the newest patch level, and invalid for a bad one', () => {
    expect(checkAndroid(bulletins, '2026-12-05', kev, true).status).toBe('up-to-date');
    expect(checkAndroid(bulletins, '2027-01-01', kev, true).status).toBe('up-to-date');
    expect(checkAndroid(bulletins, '2026-12-01', kev, false).status).toBe('behind');
    expect(checkAndroid(bulletins, 'x', kev, false).status).toBe('invalid');
  });

  // A CVE can be listed in more than one bulletin (a later month again, or both the Pixel bulletin and the ASB)
  const repeated: AndroidBulletin[] = [
    { month: '2026-09', url: 'https://example.com/09', cves: [{ id: 'CVE-2025-48651', spl: '2026-09-05', severity: 'High' }] },
    { month: '2026-04', url: 'https://example.com/04', cves: [{ id: 'CVE-2025-48651', spl: '2026-04-05', severity: 'High' }] },
    { month: '2026-01', url: 'https://example.com/01', cves: [{ id: 'CVE-2025-54957', spl: '2026-01-05', severity: 'Critical' }] },
    { month: '2025-12', url: 'https://example.com/12', cves: [{ id: 'CVE-2025-54957', spl: '2025-12-05', severity: 'Critical', pixel: true }] },
  ];

  it('counts a CVE fixed at its earliest patch level only', () => {
    const r = checkAndroid(repeated, '2026-06-05', new Set(['CVE-2025-48651']), false);
    expect(r.status).toBe('up-to-date');
    expect(r.exploited).toEqual([]);
    expect(r.totalCves).toBe(0);
  });

  it('lists a CVE in more than one bulletin once, under its first fix', () => {
    const r = checkAndroid(repeated, '2025-11-05', new Set(['CVE-2025-54957', 'CVE-2025-48651']), true);
    expect(r.critical.map(c => c.id)).toEqual(['CVE-2025-54957']);
    expect(r.exploited.map(c => c.id).sort()).toEqual(['CVE-2025-48651', 'CVE-2025-54957']);
    expect(r.totalCves).toBe(2);
    expect(r.missing.map(m => [m.bulletin.month, m.cves.map(c => [c.id, c.spl])])).toEqual([
      ['2026-04', [['CVE-2025-48651', '2026-04-05']]],
      ['2025-12', [['CVE-2025-54957', '2025-12-05']]],
    ]);
    // Without the Pixel bulletin the ASB fix counts
    const asb = checkAndroid(repeated, '2025-11-05', new Set(), false);
    expect(asb.critical.map(c => [c.id, c.spl])).toEqual([['CVE-2025-54957', '2026-01-05']]);
  });

  it('keeps the highest severity any listing gives a CVE', () => {
    const r = checkAndroid([
      { month: '2026-05', url: 'u', cves: [{ id: 'CVE-2026-5000', spl: '2026-05-01', severity: 'Critical' }] },
      { month: '2026-04', url: 'u', cves: [{ id: 'CVE-2026-5000', spl: '2026-04-01', severity: 'High' }] },
    ], '2026-03-01', new Set(), false);
    expect(r.critical.map(c => [c.id, c.spl])).toEqual([['CVE-2026-5000', '2026-04-01']]);
  });
});

describe('cleanMyDevices', () => {
  it('keeps valid devices and drops malformed ones', () => {
    expect(cleanMyDevices([
      { id: 'a', platform: 'ios', label: ' My iPhone ', version: '26.7.2' },
      { id: 'b', platform: 'android', label: 'Pixel 9', version: '2026-11' },
      { id: 'c', platform: 'windows', label: 'PC', version: '11' },
      { id: 'd', platform: 'macos', label: 'Mac', version: 'not a version' },
      { id: 'a', platform: 'macos', label: 'Duplicate id', version: '26.1' },
      { platform: 'macos', label: 'No id', version: '26.1' },
      'junk',
      null,
    ])).toEqual([
      { id: 'a', platform: 'ios', label: 'My iPhone', version: '26.7.2' },
      { id: 'b', platform: 'android', label: 'Pixel 9', version: '2026-11-01' },
    ]);
  });
  it('limits the count and the string lengths, and reads a missing field as none', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ id: `d${i}`, platform: 'ios', label: `Phone ${i}`, version: '27.1' }));
    expect(cleanMyDevices(many)).toHaveLength(10);
    expect(cleanMyDevices([{ id: 'x', platform: 'ios', label: 'L'.repeat(200), version: '27.1' }])[0].label).toHaveLength(60);
    expect(cleanMyDevices([{ id: 'x'.repeat(100), platform: 'ios', label: 'a', version: '27.1' }])).toEqual([]);
    expect(cleanMyDevices([{ id: 'x', platform: 'ios', label: '', version: '27.1' }])[0].label).toBe('iPhone / iPad');
    expect(cleanMyDevices(undefined)).toEqual([]);
    expect(cleanMyDevices({})).toEqual([]);
  });
});
