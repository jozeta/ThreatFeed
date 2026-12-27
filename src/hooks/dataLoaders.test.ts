import { act, createElement } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kevRemovedMap, kevRemovedSet, loadKevRemoved, resetKevRemovedCache, useKevRemoved, useKevRemovedState } from './useKevRemoved';
import { loadThreat, resetThreatCache, useThreat } from './useThreat';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
function renderHook<T>(hook: () => T) {
  const result = {} as { current: T };
  function H() { result.current = hook(); return null; }
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  const rerender = () => act(() => root.render(createElement(H)));
  rerender();
  return { result, rerender, unmount: () => act(() => root.unmount()) };
}
// Each poll is its own act, so React applies the pending updates before the check
const waitFor = (check: () => void) => vi.waitFor(async () => {
  await act(async () => {});
  check();
});

const feeds = vi.hoisted(() => ({ snapshotGeneratedAt: null as string | null }));
vi.mock('../context/FeedContext', () => ({ useFeeds: () => feeds }));

const entry = { cve: 'CVE-2026-1001', vendor: 'Acme', product: 'Widget', name: 'Bug', dateAdded: '2026-12-01', removedOn: '2026-12-20' };
const removed = { version: 1, generatedAt: '2026-12-27T06:00:00.000Z', removed: [entry] };
const threat = { version: 1, generatedAt: '2026-12-27T06:00:00.000Z', level: 'yellow', kev7d: 12, zeroDays7d: 0, recentZeroDays: [] };
const respond = (body: unknown, status = 200) => vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));

beforeEach(() => { feeds.snapshotGeneratedAt = 'snap-1'; });
afterEach(() => {
  roots.splice(0).forEach(r => act(() => r.unmount()));
  resetKevRemovedCache();
  resetThreatCache();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('loadKevRemoved', () => {
  it('parses the file and reuses the request until the snapshot changes', async () => {
    const fetchMock = respond(removed);
    vi.stubGlobal('fetch', fetchMock);
    const [a, b] = await Promise.all([loadKevRemoved('snap-1'), loadKevRemoved('snap-1')]);
    expect(a).toEqual(removed);
    expect(b).toBe(a);
    expect(await loadKevRemoved()).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/data\/kev-removed\.json$/);
    await loadKevRemoved('snap-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('resolves to an empty list when there is no file', async () => {
    vi.stubGlobal('fetch', respond('nope', 404));
    await expect(loadKevRemoved()).resolves.toEqual({ version: 1, generatedAt: '', removed: [] });
  });

  it('rejects other failures and tries again next time', async () => {
    vi.stubGlobal('fetch', respond('', 503));
    await expect(loadKevRemoved()).rejects.toThrow('HTTP 503');
    vi.stubGlobal('fetch', respond([1]));
    await expect(loadKevRemoved()).rejects.toThrow('malformed');
    vi.stubGlobal('fetch', respond(removed));
    await expect(loadKevRemoved()).resolves.toEqual(removed);
  });

  it('serves the last good copy when a reload fails, then tries again', async () => {
    vi.stubGlobal('fetch', respond(removed));
    await loadKevRemoved('snap-1');
    vi.stubGlobal('fetch', respond('', 503));
    await expect(loadKevRemoved('snap-2')).resolves.toEqual(removed);
    const next = respond({ ...removed, removed: [] });
    vi.stubGlobal('fetch', next);
    await expect(loadKevRemoved('snap-2')).resolves.toMatchObject({ removed: [] });
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('useKevRemoved', () => {
  it('is null while loading, then the data, and reloads for a newer snapshot', async () => {
    vi.stubGlobal('fetch', respond(removed));
    const { result, rerender } = renderHook(() => useKevRemoved());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toEqual(removed));
    vi.stubGlobal('fetch', respond({ ...removed, removed: [] }));
    feeds.snapshotGeneratedAt = 'snap-2';
    rerender();
    await waitFor(() => expect(result.current?.removed).toEqual([]));
  });

  it('is empty when the file cannot be loaded', async () => {
    vi.stubGlobal('fetch', respond('', 503));
    const { result } = renderHook(() => useKevRemoved());
    await waitFor(() => expect(result.current).toEqual({ version: 1, generatedAt: '', removed: [] }));
  });
});

describe('useKevRemovedState', () => {
  it('tells loading, loaded and unavailable apart', async () => {
    vi.stubGlobal('fetch', respond('', 503));
    const failing = renderHook(() => useKevRemovedState());
    expect(failing.result.current).toEqual({ data: null, failed: false });
    await waitFor(() => expect(failing.result.current).toEqual({ data: null, failed: true }));
    vi.stubGlobal('fetch', respond(removed));
    const ok = renderHook(() => useKevRemovedState());
    await waitFor(() => expect(ok.result.current).toEqual({ data: removed, failed: false }));
  });
});

describe('kevRemovedSet', () => {
  it('holds the removed CVE IDs', () => {
    expect([...kevRemovedSet({ ...removed, version: 1 })]).toEqual(['CVE-2026-1001']);
    expect(kevRemovedSet(null).size).toBe(0);
  });
});

describe('kevRemovedMap', () => {
  it('maps each removed CVE to its removal date', () => {
    expect(kevRemovedMap({ ...removed, version: 1 }).get('CVE-2026-1001')).toBe(removed.removed[0].removedOn);
    expect(kevRemovedMap(null).size).toBe(0);
  });
});

describe('loadThreat', () => {
  it('fetches once per snapshot', async () => {
    const fetchMock = respond(threat);
    vi.stubGlobal('fetch', fetchMock);
    expect(await loadThreat('snap-1')).toEqual(threat);
    await loadThreat('snap-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/data\/threat\.json$/);
    await loadThreat('snap-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('is null on failure, and the last good copy after one', async () => {
    vi.stubGlobal('fetch', respond('', 404));
    expect(await loadThreat('snap-1')).toBeNull();
    vi.stubGlobal('fetch', respond(threat));
    expect(await loadThreat('snap-1')).toEqual(threat);
    vi.stubGlobal('fetch', respond({ level: 'purple' }));
    expect(await loadThreat('snap-2')).toEqual(threat);
  });
});

describe('useThreat', () => {
  it('waits for an idle moment before fetching', async () => {
    let idle: (() => void) | undefined;
    const requestIdle = vi.fn((cb: () => void) => { idle = cb; return 7; });
    vi.stubGlobal('requestIdleCallback', requestIdle);
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    const fetchMock = respond(threat);
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useThreat());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(requestIdle).toHaveBeenCalledWith(expect.any(Function), { timeout: 2000 }); // a busy page can't put it off for good
    act(() => idle?.());
    await waitFor(() => expect(result.current).toEqual(threat));
  });

  it('cancels the idle callback on unmount', () => {
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', () => 7);
    vi.stubGlobal('cancelIdleCallback', cancel);
    renderHook(() => useThreat()).unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('falls back to a timeout, cleared on unmount', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const fetchMock = respond(threat);
    vi.stubGlobal('fetch', fetchMock);
    renderHook(() => useThreat()).unmount();
    act(() => { vi.runAllTimers(); });
    expect(fetchMock).not.toHaveBeenCalled();
    renderHook(() => useThreat());
    expect(fetchMock).not.toHaveBeenCalled();
    act(() => { vi.runAllTimers(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
