import { describe, expect, it } from 'vitest';
import type { Article } from '../types';
import { badgeCount, savedSearchCounts, savedSearchMatcher } from './savedSearchCounts';

const NOW = Date.parse('2026-12-27T12:00:00Z');
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
const art = (id: string, title: string, fetched: number | null, published = fetched ?? 0): Article => ({
  id, title, url: `https://example.com/${id}`, sourceId: 's', sourceName: 'Source', tags: [], categories: [],
  publishedAt: ago(published), ...(fetched === null ? {} : { fetchedAt: ago(fetched) }),
  read: false, viewed: false, bookmarked: false,
});
const byTitle = (a: Article, q: string) => a.title.includes(q);

describe('savedSearchCounts', () => {
  const articles = [art('a', 'flaw one', 1), art('b', 'flaw two', 23), art('c', 'flaw three', 25), art('d', 'flaw four', 100), art('e', 'other', 1)];

  it('counts the last 24 hours for a search never opened, and lists the 3 newest matches', () => {
    const { flaw } = savedSearchCounts(['flaw'], articles, {}, NOW, byTitle);
    expect(flaw.newCount).toBe(2);
    expect(flaw.newest.map((a) => a.id)).toEqual(['a', 'b', 'c']);
  });

  it('counts what was fetched after the search was last opened', () => {
    expect(savedSearchCounts(['flaw'], articles, { flaw: ago(2) }, NOW, byTitle).flaw.newCount).toBe(1);
    expect(savedSearchCounts(['flaw'], articles, { flaw: ago(200) }, NOW, byTitle).flaw.newCount).toBe(4);
  });

  it('goes by fetch time, falling back to publication time, and lists by publication time', () => {
    const late = art('late', 'flaw', 1, 72);
    const unfetched = art('pub', 'flaw', null, 3);
    const { flaw } = savedSearchCounts(['flaw'], [late, unfetched], { flaw: ago(5) }, NOW, byTitle);
    expect(flaw.newCount).toBe(2);
    expect(flaw.newest.map((a) => a.id)).toEqual(['pub', 'late']);
  });

  it('treats a search named like an object property as never opened', () => {
    const list = [art('p', 'constructor __proto__', 1)];
    const counts = savedSearchCounts(['constructor', '__proto__'], list, {}, NOW, byTitle);
    expect(Object.entries(counts).map(([q, c]) => [q, c.newCount])).toEqual([['constructor', 1], ['__proto__', 1]]);
  });
});

describe('savedSearchMatcher', () => {
  const articles = [art('a', 'Critical c++ parser flaw', 1), art('b', 'A (foo) library was "quoted" today', 1), art('c', 'Ransomware hits hospital', 1)];

  it('matches queries with regex and quote characters without throwing', () => {
    const queries = ['c++', '(foo', '"quoted"'];
    const counts = savedSearchCounts(queries, articles, {}, NOW, savedSearchMatcher(articles, queries));
    expect(counts['(foo'].newest.map((a) => a.id)).toEqual(['b']);
    expect(counts['"quoted"'].newest.map((a) => a.id)).toEqual(['b']);
    expect(counts['c++'].newest.map((a) => a.id)).toContain('a');
  });

  it('matches like the search box: typo tolerant', () => {
    const match = savedSearchMatcher(articles, ['ransomwar']);
    expect(articles.filter((a) => match(a, 'ransomwar')).map((a) => a.id)).toEqual(['c']);
  });
});

describe('badgeCount', () => {
  it.each([[0, ''], [1, '1'], [99, '99'], [100, '99+'], [5000, '99+']])('%i → "%s"', (n, text) => {
    expect(badgeCount(n)).toBe(text);
  });
});
