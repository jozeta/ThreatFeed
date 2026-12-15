import { describe, expect, it } from 'vitest';
import { sanitizeArticleState, withSanitizedStateFields } from './articleState';
import { article } from '../../test/fixtures';

describe('sanitizeArticleState', () => {
  it('keeps a valid state from an older backup unchanged', () => {
    const state = {
      id: 'a1', read: true, viewed: true, bookmarked: true, customTags: ['apt', 'triage'],
      readAt: '2026-10-01T10:00:00.000Z', viewedAt: '2026-10-01T10:00:00.000Z', bookmarkedAt: '2026-10-02T10:00:00.000Z',
      bookmarkFolder: 'General', bookmarkNotes: 'look at this', updatedAt: '2026-10-02T10:00:00.000Z',
    };
    expect(sanitizeArticleState(state)).toEqual(state);
    expect(sanitizeArticleState({ id: 'b', read: true, viewed: false, bookmarked: false })).toEqual({ id: 'b', read: true, viewed: false, bookmarked: false });
  });

  it('rejects a state without a string id', () => {
    expect(sanitizeArticleState(null)).toBeNull();
    expect(sanitizeArticleState('x')).toBeNull();
    expect(sanitizeArticleState({ id: 7, read: true })).toBeNull();
    expect(sanitizeArticleState({ id: '' })).toBeNull();
  });

  it('drops malformed fields that would crash Saved and the reader', () => {
    const s = sanitizeArticleState({
      id: 'a', read: 'yes', viewed: 1, bookmarked: true, customTags: 'x', bookmarkNotes: {}, bookmarkFolder: ['f'],
      readAt: 12, viewedAt: 'not a date', bookmarkedAt: { t: 1 }, updatedAt: null, extra: '<script>',
    });
    expect(s).toEqual({ id: 'a', read: false, viewed: false, bookmarked: true });
  });

  it('keeps only string tags, trimmed, deduped case-insensitively and capped', () => {
    const many = Array.from({ length: 80 }, (_, i) => `t${i}`);
    expect(sanitizeArticleState({ id: 'a', customTags: [' apt ', 'APT', 3, '', null, 'x'.repeat(500)] })!.customTags)
      .toEqual(['apt', 'x'.repeat(100)]);
    expect(sanitizeArticleState({ id: 'a', customTags: many })!.customTags).toHaveLength(50);
  });

  it('caps folder and note length', () => {
    const s = sanitizeArticleState({ id: 'a', bookmarkFolder: 'f'.repeat(1000), bookmarkNotes: 'n'.repeat(50_000) })!;
    expect(s.bookmarkFolder).toHaveLength(200);
    expect(s.bookmarkNotes).toHaveLength(20_000);
  });
});

describe('withSanitizedStateFields', () => {
  it('cleans the state fields of a backed-up article and keeps the rest', () => {
    const raw = { ...article('1', { bookmarked: true }), bookmarkNotes: {} as any, bookmarkFolder: 5 as any, customTags: ['ok', 1] as any };
    const cleaned = withSanitizedStateFields(raw);
    expect(cleaned.bookmarkNotes).toBeUndefined();
    expect(cleaned.bookmarkFolder).toBeUndefined();
    expect(cleaned.customTags).toEqual(['ok']);
    expect(cleaned.title).toBe('Article 1');
    expect(cleaned.bookmarked).toBe(true);
  });
});
