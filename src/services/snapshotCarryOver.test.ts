import { describe, expect, it, vi } from 'vitest';
import { decodePreviousIntel, decodePreviousKev, decodePreviousSnapshot, hasActorsData, hasMsrcData, pickKev, readPrevious } from './snapshotCarryOver';
import type { ActorProfile, KevEntry, PatchMonth } from '../types';

const fast = { retryDelayMs: 0 };
const asIs = (raw: unknown) => (raw && typeof raw === 'object' ? raw : null);

describe('readPrevious', () => {
  it('returns no data and no error without a url (a local run)', async () => {
    const fetchJson = vi.fn();
    expect(await readPrevious(fetchJson, undefined, asIs, fast)).toEqual({ data: null });
    expect(fetchJson).not.toHaveBeenCalled();
  });

  it('treats a 404 as a first run: no data, no error, no retry', async () => {
    const fetchJson = vi.fn().mockRejectedValue(new Error('HTTP 404'));
    expect(await readPrevious(fetchJson, 'https://x/snapshot.json', asIs, fast)).toEqual({ data: null });
    expect(fetchJson).toHaveBeenCalledTimes(1);
  });

  it('retries a transient failure and returns the data once it comes in', async () => {
    const fetchJson = vi.fn()
      .mockRejectedValueOnce(new Error('HTTP 503'))
      .mockRejectedValueOnce(new Error('This operation was aborted'))
      .mockResolvedValue({ incidents: { victims: [] } });
    expect(await readPrevious(fetchJson, 'https://x/snapshot.json', asIs, fast)).toEqual({ data: { incidents: { victims: [] } } });
    expect(fetchJson).toHaveBeenCalledTimes(3);
  });

  it('reports an error when every attempt fails, so the run does not publish a truncated history', async () => {
    const fetchJson = vi.fn().mockRejectedValue(new Error('HTTP 502'));
    expect(await readPrevious(fetchJson, 'https://x/snapshot.json', asIs, fast)).toEqual({ data: null, error: 'HTTP 502' });
    expect(fetchJson).toHaveBeenCalledTimes(3);
  });

  it('reports a malformed file as an error, not as a first run', async () => {
    const fetchJson = vi.fn().mockResolvedValue('<html>');
    expect(await readPrevious(fetchJson, 'https://x/snapshot.json', asIs, fast)).toEqual({ data: null, error: 'malformed file' });
  });
});

describe('decodePreviousSnapshot', () => {
  it('accepts an object and rejects anything else', () => {
    expect(decodePreviousSnapshot({ version: 1, incidents: {} })).toEqual({ version: 1, incidents: {} });
    expect(decodePreviousSnapshot(null)).toBeNull();
    expect(decodePreviousSnapshot([1])).toBeNull();
    expect(decodePreviousSnapshot('x')).toBeNull();
  });
});

describe('decodePreviousIntel', () => {
  it('accepts ransomware intel with a groups object and rejects anything else', () => {
    expect(decodePreviousIntel({ groups: {}, attacks: [] })).toEqual({ groups: {}, attacks: [] });
    expect(decodePreviousIntel({ groups: null })).toBeNull();
    expect(decodePreviousIntel({})).toBeNull();
    expect(decodePreviousIntel(null)).toBeNull();
  });
});

const kev = (cve: string): KevEntry => ({ cve, vendor: 'Acme', product: 'Widget', name: `${cve} flaw`, dateAdded: '2026-12-01', ransomware: false, cwes: ['CWE-79'] });

describe('decodePreviousKev', () => {
  it('reads the kev list of a published vulns.json, keeping the catalog fields and dropping the enrichment', () => {
    const published = { version: 1, kev: [{ ...kev('CVE-2026-0001'), epss: 0.5, cvss: 9.8, products: ['Acme Widget'] }, { cve: 'nope' }, null] };
    expect(decodePreviousKev(published)).toEqual([kev('CVE-2026-0001')]);
  });

  it('rejects a file without KEV entries', () => {
    expect(decodePreviousKev({ version: 1, kev: [] })).toBeNull();
    expect(decodePreviousKev({ version: 1 })).toBeNull();
    expect(decodePreviousKev(null)).toBeNull();
  });
});

describe('pickKev', () => {
  it('uses the fresh catalog when CISA answered', () => {
    expect(pickKev([kev('CVE-2026-0001')], { data: [kev('CVE-2025-0001')] })).toEqual({ entries: [kev('CVE-2026-0001')], source: 'fresh', write: true });
  });

  it('falls back to the published list when CISA failed, instead of marking every CVE not exploited', () => {
    expect(pickKev(null, { data: [kev('CVE-2025-0001')] })).toEqual({ entries: [kev('CVE-2025-0001')], source: 'previous', write: true });
  });

  it('has no entries and does not write vulns.json when neither could be read', () => {
    expect(pickKev(null, { data: null, error: 'HTTP 503' })).toEqual({ entries: [], source: 'none', write: false });
    expect(pickKev(null, { data: null })).toEqual({ entries: [], source: 'none', write: false });
  });
});

describe('hasActorsData / hasMsrcData', () => {
  it('say an empty result (nothing built, nothing carried over) is not worth writing over the published file', () => {
    expect(hasActorsData({ actors: [], malware: [], updates: {} })).toBe(false);
    expect(hasActorsData({ actors: [{ id: 'G0001' } as ActorProfile], malware: [] })).toBe(true);
    expect(hasMsrcData({ months: [], updates: {}, attempts: { '2026-Dec': '2026-12-10T00:00:00Z' } })).toBe(false);
    expect(hasMsrcData({ months: [{ id: '2026-Dec' } as PatchMonth] })).toBe(true);
  });
});
