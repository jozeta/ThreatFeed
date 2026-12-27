import { describe, expect, it } from 'vitest';
import { activeTriage, cleanCveTriage, mergeCveTriage, MAX_TRIAGE, MAX_TRIAGE_NOTE, TRIAGE_LABELS, type CveTriage } from './triage';

const NOW = Date.parse('2026-12-27T12:00:00Z');
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const DAY = 86_400_000;

describe('cleanCveTriage', () => {
  it('keeps only valid CVE keys with a known status and ignores __proto__', () => {
    // JSON.parse makes "__proto__" an own key, as a hostile backup or Gist file would
    const hostile = JSON.parse(`{
      "__proto__": { "status": "patched", "updatedAt": "${iso(0)}", "polluted": true },
      "cve-2026-1234": { "status": "patched", "updatedAt": "${iso(DAY)}" },
      "X": { "status": "patched", "updatedAt": "${iso(DAY)}" },
      "CVE-2026-2222": { "status": "pwned", "updatedAt": "${iso(DAY)}" },
      "CVE-2026-3333": "patched",
      "CVE-2026-4444": { "status": "patched" }
    }`);
    const out = cleanCveTriage(hostile, NOW);
    expect(Object.keys(out)).toEqual(['CVE-2026-1234']);
    expect(out['CVE-2026-1234']).toEqual({ status: 'patched', updatedAt: iso(DAY) });
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((out as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('returns {} for non-objects', () => {
    for (const raw of [null, undefined, 'garbage', 42, ['CVE-2026-1234'], true]) expect(cleanCveTriage(raw, NOW)).toEqual({});
  });

  it('keeps the 5000 newest of 10 000 entries', () => {
    const raw: Record<string, CveTriage> = {};
    for (let i = 0; i < 10_000; i++) raw[`CVE-2026-${10000 + i}`] = { status: 'investigating', updatedAt: iso((10_000 - i) * 1000) };
    const out = cleanCveTriage(raw, NOW);
    expect(Object.keys(out)).toHaveLength(MAX_TRIAGE);
    expect(out['CVE-2026-19999']).toBeDefined();
    expect(out['CVE-2026-15000']).toBeDefined();
    expect(out['CVE-2026-14999']).toBeUndefined();
  });

  it('trims a note and cuts it to 280 characters; drops an empty or non-string note', () => {
    const out = cleanCveTriage({
      'CVE-2026-1000': { status: 'patched', note: 'a'.repeat(5000), updatedAt: iso(0) },
      'CVE-2026-1001': { status: 'patched', note: '   ', updatedAt: iso(0) },
      'CVE-2026-1002': { status: 'patched', note: 7, updatedAt: iso(0) },
      'CVE-2026-1003': { status: 'patched', note: '  hi  ', updatedAt: iso(0) },
    }, NOW);
    expect(out['CVE-2026-1000'].note).toHaveLength(MAX_TRIAGE_NOTE);
    expect('note' in out['CVE-2026-1001']).toBe(false);
    expect('note' in out['CVE-2026-1002']).toBe(false);
    expect(out['CVE-2026-1003'].note).toBe('hi');
  });

  it('drops an updatedAt more than 24 h ahead or unparseable', () => {
    const out = cleanCveTriage({
      'CVE-2026-1000': { status: 'patched', updatedAt: iso(-2 * DAY) },
      'CVE-2026-1001': { status: 'patched', updatedAt: iso(-1 * 3600_000) },
      'CVE-2026-1002': { status: 'patched', updatedAt: 'not a date' },
    }, NOW);
    expect(Object.keys(out)).toEqual(['CVE-2026-1001']);
  });

  it('drops tombstones older than 90 days and keeps recent ones', () => {
    const out = cleanCveTriage({
      'CVE-2026-1000': { status: 'cleared', updatedAt: iso(100 * DAY) },
      'CVE-2026-1001': { status: 'cleared', updatedAt: iso(10 * DAY) },
      'CVE-2026-1002': { status: 'patched', updatedAt: iso(400 * DAY) },
    }, NOW);
    expect(Object.keys(out).sort()).toEqual(['CVE-2026-1001', 'CVE-2026-1002']);
  });
});

describe('mergeCveTriage', () => {
  it('takes the newest per CVE; a tie goes to remote', () => {
    const local = {
      'CVE-2026-1000': { status: 'patched' as const, updatedAt: iso(DAY) },
      'CVE-2026-1001': { status: 'investigating' as const, updatedAt: iso(0) },
      'CVE-2026-1002': { status: 'investigating' as const, updatedAt: iso(DAY) },
      'CVE-2026-1003': { status: 'exploited' as const, updatedAt: iso(DAY) },
    };
    const remote = {
      'CVE-2026-1000': { status: 'cleared' as const, updatedAt: iso(0) },
      'CVE-2026-1001': { status: 'patched' as const, updatedAt: iso(DAY) },
      'CVE-2026-1002': { status: 'not-affected' as const, updatedAt: iso(DAY) },
      'CVE-2026-1004': { status: 'patched' as const, updatedAt: iso(DAY) },
    };
    const out = mergeCveTriage(local, remote);
    expect(out['CVE-2026-1000'].status).toBe('cleared');
    expect(out['CVE-2026-1001'].status).toBe('investigating');
    expect(out['CVE-2026-1002'].status).toBe('not-affected');
    expect(out['CVE-2026-1003'].status).toBe('exploited');
    expect(out['CVE-2026-1004'].status).toBe('patched');
  });
});

describe('activeTriage', () => {
  it('is undefined for a missing or cleared CVE', () => {
    const map = { 'CVE-2026-1000': { status: 'cleared' as const, updatedAt: iso(0) }, 'CVE-2026-1001': { status: 'patched' as const, updatedAt: iso(0) } };
    expect(activeTriage(map, 'CVE-2026-1000')).toBeUndefined();
    expect(activeTriage(map, 'CVE-2026-9999')).toBeUndefined();
    expect(activeTriage(map, 'cve-2026-1001')?.status).toBe('patched');
    expect(activeTriage(map, 'constructor')).toBeUndefined();
    expect(activeTriage(map, '__proto__')).toBeUndefined();
  });
});

it('has the labels', () => {
  expect(TRIAGE_LABELS).toEqual({ 'not-affected': 'Not affected', investigating: 'Investigating', patched: 'Patched', exploited: 'Exploited here' });
});

describe('triage review fixes', () => {
  it('merging two disjoint 5000-entry maps keeps the 5000 newest', () => {
    const local: Record<string, CveTriage> = {};
    const remote: Record<string, CveTriage> = {};
    // even seconds ago → local, odd → remote; the newest 5000 are i = 0..4999 (both sides)
    for (let i = 0; i < 10_000; i++) (i % 2 ? remote : local)[`CVE-2026-${10000 + i}`] = { status: 'patched', updatedAt: iso((i + 1) * 1000) };
    const out = mergeCveTriage(local, remote);
    expect(Object.keys(out)).toHaveLength(MAX_TRIAGE);
    expect(out['CVE-2026-10000']).toBeDefined();
    expect(out['CVE-2026-14999']).toBeDefined();
    expect(out['CVE-2026-15000']).toBeUndefined();
  });

  it('stores updatedAt normalised to ISO and drops non-ISO strings', () => {
    const long = `2026-12-01T00:00:00Z (${'x'.repeat(5000)})`;
    const out = cleanCveTriage({
      'CVE-2026-1000': { status: 'patched', updatedAt: '2026-12-26T10:00+02:00' },
      'CVE-2026-1001': { status: 'patched', updatedAt: '2026' },
      'CVE-2026-1002': { status: 'patched', updatedAt: long },
      'CVE-2026-1003': { status: 'patched', updatedAt: 'Sat Dec 26 2026 10:00:00 GMT+0000 (Coordinated Universal Time)' },
      'CVE-2026-1004': { status: 'patched', updatedAt: '2026-12-26T10:00:00.123456Z' },
    }, NOW);
    expect(Object.keys(out).sort()).toEqual(['CVE-2026-1000', 'CVE-2026-1004']);
    expect(out['CVE-2026-1000'].updatedAt).toBe('2026-12-26T08:00:00.000Z');
    expect(out['CVE-2026-1004'].updatedAt).toBe('2026-12-26T10:00:00.123Z');
  });
});
