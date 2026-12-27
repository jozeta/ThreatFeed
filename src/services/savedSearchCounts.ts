import type { Article } from '../types';
import { buildSearchIndex, searchScores } from './articles/search';

const DAY_MS = 24 * 60 * 60 * 1000;
const time = (iso?: string) => (iso ? new Date(iso).getTime() || 0 : 0);

export interface SavedSearchCount {
  newCount: number;
  newest: Article[];
}

/** The header search box's full-text matching, run once per saved query */
export function savedSearchMatcher(articles: Article[], queries: readonly string[]): (a: Article, q: string) => boolean {
  const index = buildSearchIndex(articles);
  const hits = new Map(queries.map((q) => [q, searchScores(index, q)]));
  return (a, q) => hits.get(q)?.has(a.id) ?? false;
}

/**
 * Per saved query: how many matches arrived since it was last opened (the last 24 hours if it never was),
 * and its 3 newest matches.
 */
export function savedSearchCounts(
  queries: readonly string[],
  articles: readonly Article[],
  seen: Readonly<Record<string, string>>,
  now: number,
  match: (a: Article, q: string) => boolean
): Record<string, SavedSearchCount> {
  const newestFirst = [...articles].sort((a, b) => time(b.publishedAt) - time(a.publishedAt));
  // fromEntries and hasOwn: a query may be called "constructor" or "__proto__"
  return Object.fromEntries(queries.map((q) => {
    const since = Object.prototype.hasOwnProperty.call(seen, q) ? time(seen[q]) : now - DAY_MS;
    const matches = newestFirst.filter((a) => match(a, q));
    const newCount = matches.filter((a) => time(a.fetchedAt ?? a.publishedAt) > since).length;
    return [q, { newCount, newest: matches.slice(0, 3) }];
  }));
}

export function badgeCount(n: number): string {
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(n);
}
