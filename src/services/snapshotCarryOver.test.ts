import { describe, expect, it, vi } from 'vitest';
import { decodePreviousIntel, decodePreviousSnapshot, readPrevious } from './snapshotCarryOver';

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
