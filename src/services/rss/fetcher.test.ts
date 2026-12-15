import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAllFeeds } from './fetcher';
import { resetGatewayPacing } from './gatewayPacer';
import { feed } from '../../test/fixtures';

const feedXml = (u: string) =>
  `<rss version="2.0"><channel><item><title>Item ${u}</title><link>${u}/1</link><guid>${u}</guid><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`;

afterEach(() => vi.unstubAllGlobals());

describe('fetchAllFeeds via a rate-limited proxy', () => {
  it('backs off on 429 and gets every feed', async () => {
    resetGatewayPacing();
    let calls = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.startsWith('https://proxy.corsfix.com/')) throw new TypeError('Failed to fetch');
      calls++;
      // Every third request is rate-limited
      if (calls % 3 === 0) return new Response('slow down', { status: 429, headers: { 'Retry-After': '0' } });
      return new Response(feedXml(decodeURIComponent(url.split('url=')[1])), { status: 200 });
    });
    const feeds = Array.from({ length: 12 }, (_, i) => feed({ id: `f${i}`, url: `https://site${i}.example/feed` }));
    const { healthMap } = await fetchAllFeeds(feeds, 'corsfix', undefined, undefined, 25, 0);
    expect(Object.values(healthMap).every(h => h.status === 'healthy')).toBe(true);
  }, 30000);

  it('reports a proxy that cannot reach the site', async () => {
    resetGatewayPacing();
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.startsWith('https://proxy.corsfix.com/')) {
        return new Response('{"corsfix_error":"target_unreachable"}', { status: 502 });
      }
      throw new TypeError('Failed to fetch');
    });
    const { healthMap } = await fetchAllFeeds([feed()], 'corsfix', undefined, undefined, 25, 0);
    expect(healthMap['test-feed'].status).toBe('proxy_unreachable');
  });

  it('skips a gateway whose Retry-After is long instead of waiting for it', async () => {
    resetGatewayPacing();
    // Only timers and the clock: Response bodies are read through real setImmediate/streams
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      let corsfixCalls = 0;
      let rss2jsonCalls = 0;
      vi.stubGlobal('fetch', async (url: string) => {
        if (url.startsWith('https://proxy.corsfix.com/')) {
          corsfixCalls++;
          return new Response('slow down', { status: 429, headers: { 'Retry-After': '3600' } });
        }
        if (url.startsWith('https://api.rss2json.com/')) {
          rss2jsonCalls++;
          const u = decodeURIComponent(url.split('rss_url=')[1]);
          return new Response(JSON.stringify({ status: 'ok', items: [{ title: `Item ${u}`, link: `${u}/1`, guid: u, pubDate: new Date().toISOString() }] }), { status: 200 });
        }
        throw new TypeError('Failed to fetch');
      });
      const feeds = Array.from({ length: 10 }, (_, i) => feed({ id: `f${i}`, url: `https://site${i}.example/feed` }));
      const start = Date.now();
      const done = fetchAllFeeds(feeds, 'corsfix', undefined, undefined, 25, 0);
      let finished = false;
      done.then(() => { finished = true; }, () => { finished = true; });
      // Step the clock up to two simulated hours, stopping as soon as the refresh is done
      for (let step = 0; step < 7200 && !finished; step++) await vi.advanceTimersByTimeAsync(1000);
      const { healthMap } = await done;
      // One 429 is enough to learn the gateway is closed for an hour: no retries, no waiting
      expect(corsfixCalls).toBeLessThanOrEqual(2);
      expect(Date.now() - start).toBeLessThan(60_000);
      expect(rss2jsonCalls).toBe(10);
      expect(Object.values(healthMap).every(h => h.status === 'healthy')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauses only the feed whose own server answers 429, not other feeds", async () => {
    resetGatewayPacing();
    const calls: Record<string, number> = {};
    vi.stubGlobal('fetch', async (url: string) => {
      calls[url] = (calls[url] ?? 0) + 1;
      if (url.startsWith('https://busy.example/')) {
        return new Response('slow down', { status: 429, headers: { 'Retry-After': '3600' } });
      }
      return new Response(feedXml(url), { status: 200 });
    });
    const feeds = [
      feed({ id: 'busy', url: 'https://busy.example/feed' }),
      ...Array.from({ length: 4 }, (_, i) => feed({ id: `ok${i}`, url: `https://ok${i}.example/feed` })),
    ];
    const { healthMap } = await fetchAllFeeds(feeds, 'direct', undefined, undefined, 25, 0);
    expect(healthMap.busy.status).toBe('http_error');
    expect(calls['https://busy.example/feed']).toBe(1);
    expect(feeds.slice(1).every(f => healthMap[f.id].status === 'healthy')).toBe(true);
  });
});
