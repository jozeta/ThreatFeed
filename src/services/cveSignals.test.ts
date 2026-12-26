import { describe, expect, it } from 'vitest';
import { parseCveSignals } from './cveSignals';

const valid = {
  generatedAt: '2026-12-16T06:00:00.000Z',
  updates: { euvd: '2026-12-16T06:00:00.000Z', trending: '2026-12-16T06:00:00.000Z' },
  exploited: {
    'CVE-2026-1234': [{ source: 'euvd', date: '2026-12-15' }, { source: 'msrc' }],
  },
  exploitDb: { 'CVE-2021-44228': [50590, 50592] },
  trending: [{ cve: 'CVE-2026-145421', rank: 1 }],
  trendingAt: '2026-12-16T06:27:13.000Z',
};

describe('parseCveSignals', () => {
  it('keeps a valid file as is', () => {
    expect(parseCveSignals(valid)).toEqual(valid);
  });

  it('rejects what is not a signals file', () => {
    expect(parseCveSignals(null)).toBeNull();
    expect(parseCveSignals([])).toBeNull();
    expect(parseCveSignals('x')).toBeNull();
    expect(parseCveSignals({ exploited: {} })).toBeNull(); // no generatedAt
  });

  it('drops malformed entries and keeps the rest', () => {
    const parsed = parseCveSignals(JSON.parse(JSON.stringify({
      generatedAt: '2026-12-16T06:00:00.000Z',
      updates: { euvd: 'not a date', vulncheck: '2026-12-16T06:00:00.000Z', bogus: '2026-12-16T06:00:00.000Z' },
      exploited: {
        'CVE-2026-1001': [{ source: 'euvd', date: '2026-12-15' }],
        'not-a-cve': [{ source: 'euvd' }],
        'CVE-2026-1002': [{ source: 'nope' }, { source: 'chrome', date: 'yesterday' }],
        'CVE-2026-1003': [{ source: 'kev' }],
        'CVE-2026-1004': 'x',
      },
      exploitDb: { 'CVE-2020-1001': [1, 'x', -3, 2.5, 7], 'CVE-2020-1002': [], 'bad': [1] },
      trending: [{ cve: 'CVE-2026-1009', rank: 1 }, { cve: 'nope', rank: 2 }, { cve: 'CVE-2026-1008', rank: 0 }, null],
      trendingAt: 5,
    })));
    expect(parsed).toEqual({
      generatedAt: '2026-12-16T06:00:00.000Z',
      updates: { vulncheck: '2026-12-16T06:00:00.000Z' },
      exploited: {
        'CVE-2026-1001': [{ source: 'euvd', date: '2026-12-15' }],
        'CVE-2026-1002': [{ source: 'chrome' }],
      },
      exploitDb: { 'CVE-2020-1001': [1, 7] },
      trending: [{ cve: 'CVE-2026-1009', rank: 1 }],
    });
  });

  it('ignores a __proto__ key', () => {
    const parsed = parseCveSignals(JSON.parse('{"generatedAt":"2026-12-16T06:00:00.000Z","exploited":{"__proto__":[{"source":"euvd"}]}}'));
    expect(Object.keys(parsed!.exploited)).toEqual([]);
    expect(({} as Record<string, unknown>).source).toBeUndefined();
  });

  it('builds lookup maps that read nothing from Object.prototype', () => {
    const parsed = parseCveSignals(valid)!;
    expect(parsed.exploited['constructor' as string]).toBeUndefined();
    expect(parsed.exploitDb['toString' as string]).toBeUndefined();
    expect(parseCveSignals({ generatedAt: '2026-12-16T06:00:00.000Z' })!.exploitDb['constructor']).toBeUndefined();
  });

  it('treats missing sections as empty', () => {
    expect(parseCveSignals({ generatedAt: '2026-12-16T06:00:00.000Z' })).toEqual({
      generatedAt: '2026-12-16T06:00:00.000Z', updates: {}, exploited: {}, exploitDb: {}, trending: [],
    });
  });
});
