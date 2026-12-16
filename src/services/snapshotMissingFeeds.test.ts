import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSnapshot } from './snapshot';

afterEach(() => vi.unstubAllGlobals());

const serve = (body: object) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
const base = { generatedAt: '2026-12-16T06:00:00.000Z', feedHealth: {}, articles: [] };

describe('loadSnapshot: missingFeeds', () => {
  it('reads the coverage list, dropping malformed entries', async () => {
    serve({ ...base, missingFeeds: [{ id: 'b', reason: 'HTTP 403' }, { nope: 1 }] });
    expect((await loadSnapshot())?.missingFeeds).toEqual([{ id: 'b', reason: 'HTTP 403' }]);
  });

  it('is empty for snapshots built before the check existed', async () => {
    serve(base);
    expect((await loadSnapshot())?.missingFeeds).toEqual([]);
  });
});
