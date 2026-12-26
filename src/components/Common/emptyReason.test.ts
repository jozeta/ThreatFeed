import { describe, expect, it } from 'vitest';
import { emptyReason, EmptyReasonInput, hiddenArticleCounts } from './emptyReason';
import type { Article, Feed } from '../../types';

const base: EmptyReasonInput = {
  totalArticles: 10,
  readArticles: 0,
  hasActiveFilters: false,
  isUnread: false,
  onFrontPage: true,
  hideReadArticles: false,
  mutedArticles: 0,
  categoryArticles: 0,
};

describe('emptyReason', () => {
  it('says nothing has been fetched only when there are no articles at all', () => {
    expect(emptyReason({ ...base, totalArticles: 0 })).toEqual({ kind: 'none-fetched' });
  });

  it('puts the unread page and active filters first', () => {
    expect(emptyReason({ ...base, isUnread: true, hasActiveFilters: true })).toEqual({ kind: 'caught-up' });
    expect(emptyReason({ ...base, hasActiveFilters: true, mutedArticles: 2 })).toEqual({ kind: 'filters' });
  });

  it('names the settings that hide everything when articles exist', () => {
    expect(emptyReason({ ...base, hideReadArticles: true, readArticles: 10 })).toEqual({ kind: 'hidden', causes: ['read'] });
    expect(emptyReason({ ...base, mutedArticles: 3, categoryArticles: 2 })).toEqual({ kind: 'hidden', causes: ['muted', 'categories'] });
  });

  it('ignores hide-read with nothing read, and hidden categories off the front page', () => {
    expect(emptyReason({ ...base, hideReadArticles: true, readArticles: 0, categoryArticles: 1, onFrontPage: false })).toEqual({ kind: 'hidden', causes: [] });
  });
});

describe('hiddenArticleCounts', () => {
  const art = (id: string, sourceId: string, title = 'Ransomware hits hospital'): Article => ({
    id, title, url: `https://x.test/${id}`, sourceId, sourceName: sourceId, publishedAt: '2026-12-26T10:00:00Z',
    tags: [], categories: [], read: true, viewed: false, bookmarked: false,
  });
  const feeds = [
    { id: 'sec', category: 'Security News' },
    { id: 'gad', category: 'Gadgets' },
  ] as Feed[];

  it('counts only articles a setting actually hides', () => {
    const articles = [art('1', 'sec'), art('2', 'sec', 'Weekly deal roundup')];
    // Gadgets is hidden from the front page but no article comes from it; "deal" mutes one
    expect(hiddenArticleCounts(articles, feeds, ['deal'], ['Gadgets', 'Consumer Tech'])).toEqual({ muted: 1, categories: 0 });
    expect(hiddenArticleCounts([...articles, art('3', 'gad')], feeds, [], ['Gadgets'])).toEqual({ muted: 0, categories: 1 });
  });

  it('a default hidden-category list that hides nothing is not blamed', () => {
    const counts = hiddenArticleCounts([art('1', 'sec')], feeds, [], ['Gadgets', 'Consumer Tech', 'Swedish Tech']);
    const r = emptyReason({ ...base, hideReadArticles: true, readArticles: 1, totalArticles: 1, mutedArticles: counts.muted, categoryArticles: counts.categories });
    expect(r).toEqual({ kind: 'hidden', causes: ['read'] });
  });
});
