import { describe, it, expect } from 'vitest';
import type { KevEntry, KevRemovedData, KevRemovedEntry } from '../../types';
import { diffKevRemovals, mergeKevRemoved, parseKevRemoved, KEV_REMOVED_KEEP_DAYS, MAX_REMOVALS_PER_RUN } from './kevRemoved';

const kev = (cve: string, extra: Partial<KevEntry> = {}): KevEntry => ({
  cve, vendor: 'Acme', product: 'Widget', name: `Acme Widget flaw ${cve}`, dateAdded: '2026-01-02', ransomware: false, cwes: [], ...extra,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => kev(`CVE-2026-${String(10000 + i)}`));
const removedEntry = (cve: string, removedOn: string): KevRemovedEntry => ({ cve, vendor: 'Acme', product: 'Widget', name: 'n', dateAdded: '2026-01-02', removedOn });

describe('diffKevRemovals', () => {
  it('records CVEs that left the catalog', () => {
    const b = kev('CVE-2026-0002', { vendor: 'Beta', product: 'Router', name: 'Beta Router RCE', dateAdded: '2025-05-06' });
    // Padded with entries in both lists: a catalog of three that loses one would trip the 90% size check
    const rest = many(20);
    const out = diffKevRemovals([kev('CVE-2026-0001'), b, kev('CVE-2026-0003'), ...rest], [kev('CVE-2026-0001'), kev('CVE-2026-0003'), ...rest], '2026-12-27');
    expect(out).toEqual({
      suspect: false,
      removed: [{ cve: 'CVE-2026-0002', vendor: 'Beta', product: 'Router', name: 'Beta Router RCE', dateAdded: '2025-05-06', removedOn: '2026-12-27' }],
    });
  });

  it('treats a truncated catalog as suspect and records nothing', () => {
    expect(diffKevRemovals(many(1400), many(400), '2026-12-27')).toEqual({ removed: [], suspect: true });
    expect(diffKevRemovals(many(100), many(74), '2026-12-27')).toEqual({ removed: [], suspect: true });
    expect(MAX_REMOVALS_PER_RUN).toBe(25);
  });

  it('treats more than 25 removals as suspect even when the catalog barely shrank', () => {
    expect(diffKevRemovals(many(1400), many(1400).slice(26), '2026-12-27')).toEqual({ removed: [], suspect: true });
  });

  it('is not suspect for up to 25 removals from a full catalog', () => {
    const out = diffKevRemovals(many(1400), many(1400).slice(25), '2026-12-27');
    expect(out.suspect).toBe(false);
    expect(out.removed).toHaveLength(25);
  });
});

describe('mergeKevRemoved', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');

  it('merge drops a CVE that came back and prunes after 90 days', () => {
    expect(KEV_REMOVED_KEEP_DAYS).toBe(90);
    const previous: KevRemovedData = {
      version: 1,
      generatedAt: '2026-12-26T12:00:00Z',
      removed: [
        removedEntry('CVE-2026-0001', '2026-12-20'), // came back
        removedEntry('CVE-2026-0002', '2026-09-01'), // older than 90 days
        removedEntry('CVE-2026-0003', '2026-10-01'), // kept
      ],
    };
    const out = mergeKevRemoved(previous, [removedEntry('CVE-2026-0004', '2026-12-27')], new Set(['CVE-2026-0001']), now);
    expect(out.version).toBe(1);
    expect(out.generatedAt).toBe(new Date(now).toISOString());
    expect(out.removed.map((r) => r.cve)).toEqual(['CVE-2026-0004', 'CVE-2026-0003']);
  });

  it('keeps one entry per CVE, its latest removal, newest first', () => {
    const previous: KevRemovedData = { version: 1, generatedAt: '2026-12-26T12:00:00Z', removed: [removedEntry('CVE-2026-0001', '2026-11-01')] };
    const out = mergeKevRemoved(previous, [removedEntry('CVE-2026-0001', '2026-12-27'), removedEntry('CVE-2026-0005', '2026-12-27')], new Set(), now);
    expect(out.removed).toEqual([removedEntry('CVE-2026-0001', '2026-12-27'), removedEntry('CVE-2026-0005', '2026-12-27')]);
  });

  it('starts from nothing without a previous copy', () => {
    expect(mergeKevRemoved(null, [], new Set(), now).removed).toEqual([]);
  });
});

describe('parseKevRemoved', () => {
  it('parseKevRemoved drops malformed entries and rejects non-objects', () => {
    expect(parseKevRemoved(null)).toBeNull();
    expect(parseKevRemoved([])).toBeNull();
    expect(parseKevRemoved('x')).toBeNull();
    expect(parseKevRemoved({ version: 1, generatedAt: '2026-12-27T00:00:00Z' })).toBeNull();
    const good = removedEntry('CVE-2026-0001', '2026-12-27');
    const { cve: _cve, ...noCve } = good;
    const out = parseKevRemoved({
      version: 1,
      generatedAt: '2026-12-27T00:00:00Z',
      removed: [good, noCve, { ...good, removedOn: '27/12/2026' }, { ...good, dateAdded: 5 }, { ...good, cve: 'CVE-26-1' }, null, 'x'],
    });
    expect(out).toEqual({ version: 1, generatedAt: '2026-12-27T00:00:00Z', removed: [good] });
  });

  it('keeps only the known fields', () => {
    const good = removedEntry('CVE-2026-0001', '2026-12-27');
    expect(parseKevRemoved({ version: 1, generatedAt: '2026-12-27T00:00:00Z', removed: [{ ...good, __proto__x: 1, extra: 'y' }] })?.removed).toEqual([good]);
  });
});
