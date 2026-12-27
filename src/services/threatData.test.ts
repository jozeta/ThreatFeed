import { describe, expect, it } from 'vitest';
import { parseThreatData } from './threatData';

const entry = { cve: 'CVE-2026-1001', platform: 'apple', date: '2026-12-20' };
const file = { version: 1, generatedAt: '2026-12-27T06:00:00.000Z', level: 'orange', kev7d: 23, zeroDays7d: 2, recentZeroDays: [entry] };

describe('parseThreatData', () => {
  it('accepts a valid file', () => {
    expect(parseThreatData(file)).toEqual(file);
  });

  it('rejects anything but a version 1 file with a known level and an ISO time', () => {
    for (const bad of [null, 'x', [], { ...file, version: 2 }, { ...file, level: 'purple' }, { ...file, level: 'constructor' },
      { ...file, generatedAt: 'yesterday' }, { ...file, generatedAt: '27 December 2026' }, { ...file, recentZeroDays: {} }]) {
      expect(parseThreatData(bad)).toBeNull();
    }
  });

  it('rejects counts that are negative, not finite or not numbers', () => {
    for (const bad of [-1, Infinity, NaN, '3', null]) {
      expect(parseThreatData({ ...file, kev7d: bad })).toBeNull();
      expect(parseThreatData({ ...file, zeroDays7d: bad })).toBeNull();
    }
  });

  it('rejects __proto__ junk and copies no unknown fields', () => {
    expect(parseThreatData(JSON.parse(`{"__proto__": ${JSON.stringify(file)}}`))).toBeNull();
    const parsed = parseThreatData(JSON.parse(`{"__proto__": {"polluted": 1}, "extra": 1, ${JSON.stringify(file).slice(1)}`));
    expect(parsed).toEqual(file);
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
  });

  it('drops malformed entries and keeps at most 50', () => {
    const junk = [null, 'x', { ...entry, cve: '__proto__' }, { ...entry, platform: 'linux' }, { ...entry, date: 'today' }];
    expect(parseThreatData({ ...file, recentZeroDays: [...junk, entry] })?.recentZeroDays).toEqual([entry]);
    const many = Array.from({ length: 60 }, (_, i) => ({ ...entry, cve: `CVE-2026-${1000 + i}` }));
    expect(parseThreatData({ ...file, recentZeroDays: [...junk, ...many] })?.recentZeroDays).toEqual(many.slice(0, 50));
  });
});
