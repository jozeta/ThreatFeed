import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadCveSignals, resetCveSignalsCache } from './useCveSignals';

const file = { generatedAt: '2026-12-16T06:00:00.000Z', exploited: { 'CVE-2026-1001': [{ source: 'euvd' }] } };

afterEach(() => {
  resetCveSignalsCache();
  vi.unstubAllGlobals();
});

describe('loadCveSignals', () => {
  it('fetches the file once and shares the result', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(file), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const [a, b] = await Promise.all([loadCveSignals(), loadCveSignals()]);
    const c = await loadCveSignals();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toMatch(/data\/cve-signals\.json$/);
    expect(a).toBe(b);
    expect(c).toBe(a);
    expect(a.exploited['CVE-2026-1001']).toEqual([{ source: 'euvd' }]);
  });

  it('rejects on HTTP errors and malformed files, and tries again next time', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })));
    await expect(loadCveSignals()).rejects.toThrow('HTTP 404');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[1]', { status: 200 })));
    await expect(loadCveSignals()).rejects.toThrow('malformed');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(file), { status: 200 })));
    await expect(loadCveSignals()).resolves.toMatchObject({ generatedAt: file.generatedAt });
  });
});

describe('loadCveSignals per snapshot', () => {
  const body = (n: number) => ({ generatedAt: '2026-12-16T00:00:00Z', updates: {}, exploited: {}, exploitDb: { 'CVE-2026-0001': [n] }, trending: [] });

  it('fetches once per snapshot and again when the snapshot changes', async () => {
    let n = 0;
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body(++n))));
    vi.stubGlobal('fetch', fetchMock);
    expect((await loadCveSignals('snap-1')).exploitDb['CVE-2026-0001']).toEqual([1]);
    expect((await loadCveSignals('snap-1')).exploitDb['CVE-2026-0001']).toEqual([1]);
    await loadCveSignals(); // no key: whatever is cached
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await loadCveSignals('snap-2')).exploitDb['CVE-2026-0001']).toEqual([2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('loadCveSignals keeps the last good copy', () => {
  it('serves the previous snapshot\'s data when reloading for a new snapshot fails', async () => {
    const good = { generatedAt: '2026-12-16T00:00:00Z', updates: {}, exploited: {}, exploitDb: { 'CVE-2026-0001': [5] }, trending: [] };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(good)))
      .mockResolvedValueOnce(new Response('', { status: 503 })));
    await loadCveSignals('snap-1');
    expect((await loadCveSignals('snap-2')).exploitDb['CVE-2026-0001']).toEqual([5]);
  });
});

describe('loadCveSignals after a fallback', () => {
  it('tries the file again on the next call', async () => {
    const v = (n: number) => ({ generatedAt: '2026-12-16T00:00:00Z', updates: {}, exploited: {}, exploitDb: { 'CVE-2026-0001': [n] }, trending: [] });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(v(1))))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(v(2))));
    vi.stubGlobal('fetch', fetchMock);
    await loadCveSignals('snap-1');
    expect((await loadCveSignals('snap-2')).exploitDb['CVE-2026-0001']).toEqual([1]);
    expect((await loadCveSignals('snap-2')).exploitDb['CVE-2026-0001']).toEqual([2]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
