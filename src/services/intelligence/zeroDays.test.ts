import { describe, it, expect } from 'vitest';
import type { KevEntry } from '../../types';
import type { AppleRelease, CveSignals } from '../../types/signals';
import { zeroDayLedger } from './zeroDays';

const kev = (cve: string, vendor: string, product: string, dateAdded = '2026-03-04'): KevEntry =>
  ({ cve, vendor, product, name: cve, dateAdded, ransomware: false, cwes: [] });
const release = (date: string, exploited: string[]): AppleRelease =>
  ({ os: 'iOS', version: '27.3', name: 'iOS 27.3', date, cves: exploited, exploited });
const signals = (exploited: CveSignals['exploited']): CveSignals =>
  ({ generatedAt: '2026-12-27T00:00:00Z', updates: {}, exploited, exploitDb: {}, trending: [] });
const ledger = (input: Partial<Parameters<typeof zeroDayLedger>[0]>) =>
  zeroDayLedger({ kev: [], signals: null, apple: [], ...input });
const platforms = (input: Partial<Parameters<typeof zeroDayLedger>[0]>) =>
  Object.fromEntries(ledger(input).entries.map((e) => [e.cve, e.platform]));

describe('zeroDayLedger', () => {
  it('counts a CVE once per platform at its earliest evidence', () => {
    const out = ledger({
      apple: [release('2026-03-09', ['CVE-2026-1']), release('2026-03-02', ['CVE-2026-1'])],
      kev: [kev('CVE-2026-1', 'apple', 'Multiple Products')],
    });
    expect(out.entries).toEqual([{ cve: 'CVE-2026-1', platform: 'apple', date: '2026-03-02', sources: ['apple', 'kev'] }]);
    expect(out.years).toEqual([{ year: '2026', apple: 1, android: 0, chrome: 0, microsoft: 0 }]);
  });

  it('maps KEV products and vendors to platforms and ignores others', () => {
    expect(platforms({
      kev: [
        kev('CVE-2026-2', 'Google', 'Chromium V8'),
        kev('CVE-2026-3', 'Microsoft', 'Windows'),
        kev('CVE-2026-4', 'Android', 'Android Kernel'),
        kev('CVE-2026-5', 'Fortinet', 'FortiOS'),
      ],
    })).toEqual({ 'CVE-2026-2': 'chrome', 'CVE-2026-3': 'microsoft', 'CVE-2026-4': 'android' });
  });

  it('counts KEV vendor Android as android whatever the product', () => {
    expect(platforms({
      kev: [kev('CVE-2026-6', 'Android', 'Framework'), kev('CVE-2026-7', 'android', 'Pixel'), kev('CVE-2026-8', 'Qualcomm', 'Android Display')],
    })).toEqual({ 'CVE-2026-6': 'android', 'CVE-2026-7': 'android', 'CVE-2026-8': 'android' });
  });

  it('counts Chrome for Android as chrome, not android', () => {
    const out = ledger({ kev: [kev('CVE-2026-9', 'Google', 'Chrome for Android UI')] });
    expect(out.entries.map((e) => e.platform)).toEqual(['chrome']);
  });

  it('uses chrome and msrc signals with their dates', () => {
    const out = ledger({
      kev: [kev('CVE-2026-10', 'Microsoft', 'Windows', '2026-05-20')],
      signals: signals({
        'CVE-2026-10': [{ source: 'msrc', date: '2026-05-12' }],
        'CVE-2026-11': [{ source: 'chrome', date: '2026-06-01' }],
        'CVE-2026-12': [{ source: 'euvd', date: '2026-06-02' }],
      }),
    });
    expect(out.entries).toEqual([
      { cve: 'CVE-2026-11', platform: 'chrome', date: '2026-06-01', sources: ['chrome'] },
      { cve: 'CVE-2026-10', platform: 'microsoft', date: '2026-05-12', sources: ['kev', 'msrc'] },
    ]);
  });

  it('keeps an undated signal as a source but never as a dated entry', () => {
    const out = ledger({
      kev: [kev('CVE-2026-13', 'Microsoft', 'Windows')],
      signals: signals({ 'CVE-2026-13': [{ source: 'msrc' }], 'CVE-2026-14': [{ source: 'chrome' }] }),
    });
    expect(out.entries).toEqual([{ cve: 'CVE-2026-13', platform: 'microsoft', date: '2026-03-04', sources: ['kev', 'msrc'] }]);
  });

  it('years ascending with zeros for platforms without entries', () => {
    const out = ledger({
      kev: [kev('CVE-2026-15', 'Microsoft', 'Windows', '2026-01-02'), kev('CVE-2024-1', 'Apple', 'iOS', '2024-07-01')],
    });
    expect(out.years).toEqual([
      { year: '2024', apple: 1, android: 0, chrome: 0, microsoft: 0 },
      { year: '2026', apple: 0, android: 0, chrome: 0, microsoft: 1 },
    ]);
  });
});
