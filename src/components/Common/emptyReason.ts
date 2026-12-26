import type { Article, Feed } from '../../types';
import { checkWatchlistMatch } from '../../services/intelligence/watchlist';

export interface EmptyReasonInput {
  /** Articles in the store, before any filter or setting */
  totalArticles: number;
  readArticles: number;
  hasActiveFilters: boolean;
  isUnread: boolean;
  /** Front page without a category filter, where hidden categories apply */
  onFrontPage: boolean;
  hideReadArticles: boolean;
  /** Articles the muted keywords hide (bookmarks are never muted) */
  mutedArticles: number;
  /** Articles in categories hidden from the front page */
  categoryArticles: number;
}

export type HiddenCause = 'read' | 'muted' | 'categories';

export type EmptyReason =
  | { kind: 'none-fetched' }
  | { kind: 'caught-up' }
  | { kind: 'filters' }
  | { kind: 'hidden'; causes: HiddenCause[] };

/** Why a list of articles is empty, so the empty state can point to what to change */
export function emptyReason(i: EmptyReasonInput): EmptyReason {
  if (i.isUnread) return { kind: 'caught-up' };
  if (i.hasActiveFilters) return { kind: 'filters' };
  if (i.totalArticles === 0) return { kind: 'none-fetched' };
  const causes: HiddenCause[] = [];
  if (i.hideReadArticles && i.readArticles > 0) causes.push('read');
  if (i.mutedArticles > 0) causes.push('muted');
  if (i.onFrontPage && i.categoryArticles > 0) causes.push('categories');
  return { kind: 'hidden', causes };
}

/** How many articles the mute rules and the front-page hidden categories actually hide (same rules as filterSort) */
export function hiddenArticleCounts(
  articles: readonly Article[],
  feeds: readonly Pick<Feed, 'id' | 'category'>[],
  mutedKeywords: string[],
  hiddenCategories: readonly string[]
): { muted: number; categories: number } {
  const hidden = new Set(hiddenCategories);
  const category = new Map(feeds.map(f => [f.id, f.category]));
  let muted = 0;
  let categories = 0;
  for (const a of articles) {
    if (mutedKeywords.length > 0 && !a.bookmarked && checkWatchlistMatch(a, mutedKeywords).matched) muted++;
    if (hidden.size > 0 && hidden.has(category.get(a.sourceId) || '')) categories++;
  }
  return { muted, categories };
}
