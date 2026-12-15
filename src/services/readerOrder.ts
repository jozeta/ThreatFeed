import type { Article } from '../types';

/**
 * The ids the reader's Next/Prev walk: the visible list the article was opened from, or just the
 * article itself when no list was given or the list does not hold it.
 */
export function readerOrderFor(article: Article, list?: readonly Article[]): string[] {
  const ids = list?.map((a) => a.id) ?? [];
  return ids.includes(article.id) ? ids : [article.id];
}
