import { describe, expect, it } from 'vitest';
import { emptyReason, EmptyReasonInput } from './emptyReason';

const base: EmptyReasonInput = {
  totalArticles: 10,
  readArticles: 0,
  hasActiveFilters: false,
  isUnread: false,
  onFrontPage: true,
  hideReadArticles: false,
  mutedKeywords: 0,
  hiddenCategories: 0,
};

describe('emptyReason', () => {
  it('says nothing has been fetched only when there are no articles at all', () => {
    expect(emptyReason({ ...base, totalArticles: 0 })).toEqual({ kind: 'none-fetched' });
  });

  it('puts the unread page and active filters first', () => {
    expect(emptyReason({ ...base, isUnread: true, hasActiveFilters: true })).toEqual({ kind: 'caught-up' });
    expect(emptyReason({ ...base, hasActiveFilters: true, mutedKeywords: 2 })).toEqual({ kind: 'filters' });
  });

  it('names the settings that hide everything when articles exist', () => {
    expect(emptyReason({ ...base, hideReadArticles: true, readArticles: 10 })).toEqual({ kind: 'hidden', causes: ['read'] });
    expect(emptyReason({ ...base, mutedKeywords: 3, hiddenCategories: 2 })).toEqual({ kind: 'hidden', causes: ['muted', 'categories'] });
  });

  it('ignores hide-read with nothing read, and hidden categories off the front page', () => {
    expect(emptyReason({ ...base, hideReadArticles: true, readArticles: 0, hiddenCategories: 1, onFrontPage: false })).toEqual({ kind: 'hidden', causes: [] });
  });
});
