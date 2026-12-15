import { describe, expect, it } from 'vitest';
import { isStateExpired, sanitizeArticleState, statesToKeep, staleStateIds, withSanitizedStateFields } from './articleState';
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

describe('article state pruning', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const read = (id: string, d: number, extra: object = {}) => ({ id, read: true, viewed: true, bookmarked: false, readAt: daysAgo(d), updatedAt: daysAgo(d), ...extra });

  it('expires plain read/viewed states older than the article age limit', () => {
    expect(isStateExpired(read('a', 31), now, 30)).toBe(true);
    expect(isStateExpired(read('a', 29), now, 30)).toBe(false);
    expect(isStateExpired({ id: 'legacy', read: true, viewed: false, bookmarked: false }, now, 30)).toBe(true);
  });

  it('never expires bookmarks, tags, notes or folders, nor anything when the age limit is off', () => {
    expect(isStateExpired(read('b', 400, { bookmarked: true }), now, 30)).toBe(false);
    expect(isStateExpired(read('t', 400, { customTags: ['apt'] }), now, 30)).toBe(false);
    expect(isStateExpired(read('n', 400, { bookmarkNotes: 'why' }), now, 30)).toBe(false);
    expect(isStateExpired(read('f', 400, { bookmarkFolder: 'Work' }), now, 30)).toBe(false);
    expect(isStateExpired(read('x', 400), now, 0)).toBe(false);
    expect(isStateExpired(read('t', 400, { customTags: [] }), now, 30)).toBe(true);
  });

  it('prunes only expired states whose article is gone', () => {
    const states = [read('old-gone', 60), read('old-cached', 60), read('new-gone', 1), read('saved', 60, { bookmarked: true })];
    expect(staleStateIds(states, new Set(['old-cached']), now, 30)).toEqual(['old-gone']);
  });

  it('exports the same states that survive pruning', () => {
    const states = [read('old-gone', 60), read('old-cached', 60), read('new-gone', 1), read('saved', 60, { bookmarked: true })];
    expect(statesToKeep(states, new Set(['old-cached']), now, 30).map(s => s.id)).toEqual(['old-cached', 'new-gone', 'saved']);
  });
});
