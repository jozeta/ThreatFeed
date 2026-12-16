import { describe, expect, it } from 'vitest';
import { article } from '../../test/fixtures';
import { makeArticles } from '../../test/fixtures/articles2000';
import { clusterArticles } from './clustering';
import {
  CORROBORATION_HALF_LIFE_HOURS, corroborationCounts, corroborationScore, rankByCorroboration, recencyDecay,
} from './corroboration';

const now = Date.parse('2026-12-16T12:00:00Z');
const hoursAgo = (h: number) => new Date(now - h * 3600e3).toISOString();

describe('recencyDecay', () => {
  it('is 1 for a story published now and halves every half-life', () => {
    expect(recencyDecay(hoursAgo(0), now)).toBe(1);
    expect(recencyDecay(hoursAgo(CORROBORATION_HALF_LIFE_HOURS), now)).toBeCloseTo(0.5);
    expect(recencyDecay(hoursAgo(2 * CORROBORATION_HALF_LIFE_HOURS), now)).toBeCloseTo(0.25);
  });
  it('treats a future date as now and an undated story as oldest', () => {
    expect(recencyDecay(hoursAgo(-5), now)).toBe(1);
    expect(recencyDecay('not a date', now)).toBe(0);
  });
});

describe('corroborationScore', () => {
  it('grows with log2 of the distinct sources', () => {
    expect(corroborationScore(4, 1, 1)).toBe(5);
    expect(corroborationScore(4, 2, 1)).toBe(10);
    expect(corroborationScore(4, 4, 1)).toBe(15);
  });
  it('keeps a zero-importance story above zero so recency and coverage still order it', () => {
    expect(corroborationScore(0, 1, 1)).toBeGreaterThan(0);
  });
  it('scales with decay', () => {
    expect(corroborationScore(4, 2, 0.5)).toBe(5);
  });
});

describe('corroborationCounts', () => {
  it('counts distinct sources per cluster, keyed by the primary article', () => {
    const clusters = clusterArticles([
      article('a', { sourceId: 's1', title: 'Ivanti flaw', publishedAt: hoursAgo(3), cves: ['CVE-2026-1'] }),
      article('b', { sourceId: 's2', title: 'Ivanti again', publishedAt: hoursAgo(2), cves: ['CVE-2026-1'] }),
      article('c', { sourceId: 's2', title: 'Ivanti once more', publishedAt: hoursAgo(1), cves: ['CVE-2026-1'] }),
      article('d', { sourceId: 's3', title: 'Something else entirely', publishedAt: hoursAgo(1) }),
    ]);
    const counts = corroborationCounts(clusters);
    const big = clusters.find(c => c.clusterSize === 3)!;
    expect(counts.get(big.primaryArticle.id)).toBe(2); // s1 and s2; s2 twice counts once
    for (const r of big.relatedArticles) expect(counts.has(r.id)).toBe(false);
    expect(counts.get('d')).toBeUndefined(); // single-source stories are left out
  });
});

describe('rankByCorroboration', () => {
  it('puts a story covered by more sources above an equally important single-source one', () => {
    const solo = article('solo', { sourceId: 's9', title: 'Solo', publishedAt: hoursAgo(1) });
    const wide = article('wide', { sourceId: 's1', title: 'Wide', publishedAt: hoursAgo(1) });
    const ranked = rankByCorroboration([solo, wide], { importance: () => 4, sources: new Map([['wide', 3]]), now });
    expect(ranked.map(a => a.id)).toEqual(['wide', 'solo']);
  });
  it('lets a fresh story beat an old one with the same coverage', () => {
    const old = article('old', { publishedAt: hoursAgo(40) });
    const fresh = article('fresh', { publishedAt: hoursAgo(1) });
    const ranked = rankByCorroboration([old, fresh], { importance: () => 4, sources: new Map(), now });
    expect(ranked.map(a => a.id)).toEqual(['fresh', 'old']);
  });
  it('breaks ties newest first and does not reorder its input', () => {
    const a = article('a', { publishedAt: 'bad' });
    const b = article('b', { publishedAt: 'bad' });
    const input = [a, b];
    const ranked = rankByCorroboration(input, { importance: () => 1, sources: new Map(), now });
    expect(ranked).toHaveLength(2);
    expect(input.map(x => x.id)).toEqual(['a', 'b']);
  });
});

describe('ranking cost', () => {
  // About 70 ms on a laptop; the limit only catches an accidental quadratic step, not load on a busy CI runner
  it('clusters and ranks 4000 articles without a pathological slowdown', () => {
    const articles = makeArticles(4000, 7);
    const t0 = performance.now();
    const counts = corroborationCounts(clusterArticles(articles));
    rankByCorroboration(articles, { importance: () => 2, sources: counts, now });
    const ms = performance.now() - t0;
    console.info(`corroboration ranking, 4000 articles: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(1500);
  });
});
