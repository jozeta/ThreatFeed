export interface EmptyReasonInput {
  /** Articles in the store, before any filter or setting */
  totalArticles: number;
  readArticles: number;
  hasActiveFilters: boolean;
  isUnread: boolean;
  /** Front page without a category filter, where hidden categories apply */
  onFrontPage: boolean;
  hideReadArticles: boolean;
  mutedKeywords: number;
  hiddenCategories: number;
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
  if (i.mutedKeywords > 0) causes.push('muted');
  if (i.onFrontPage && i.hiddenCategories > 0) causes.push('categories');
  return { kind: 'hidden', causes };
}
