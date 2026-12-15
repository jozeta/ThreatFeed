import { describe, expect, it } from 'vitest';
import { feedLogAfterSave, feedLogForImport, feedUrlKey, feedsToDropOnSync, mergeFeeds } from './feedSync';
import { feed } from '../../test/fixtures';

const recent = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe('feedUrlKey', () => {
  it('ignores host case, scheme and a trailing slash', () => {
    expect(feedUrlKey('https://Example.COM/feed/')).toBe(feedUrlKey('http://example.com/feed'));
    expect(feedUrlKey('https://example.com/feed?a=1')).not.toBe(feedUrlKey('https://example.com/feed'));
    expect(feedUrlKey('https://example.com/Feed')).not.toBe(feedUrlKey('https://example.com/feed'));
  });
});

describe('mergeFeeds', () => {
  it('does not resurrect a feed removed on another device', () => {
    const log = { 'custom-1-a': { removed: true, at: recent(1) } };
    const out = mergeFeeds([feed({ id: 'x', url: 'https://x.test/rss' })], [feed({ id: 'custom-1-a', url: 'https://y.test/rss' }), feed({ id: 'x', url: 'https://x.test/rss' })], log);
    expect(out.map(f => f.id)).toEqual(['x']);
  });

  it('keeps a feed added again after the removal', () => {
    const log = { d: { removed: false, at: recent(0) } };
    expect(mergeFeeds([], [feed({ id: 'd' })], log).map(f => f.id)).toEqual(['d']);
  });

  it('keeps one copy of a URL added on two devices: the default id, else the earliest custom id', () => {
    const a = feed({ id: 'custom-1700000000200-aaaaa', url: 'https://Blog.test/feed/', isCustom: true });
    const b = feed({ id: 'custom-1700000000100-bbbbb', url: 'https://blog.test/feed', isCustom: true });
    expect(mergeFeeds([a], [b], {}).map(f => f.id)).toEqual([b.id]);
    expect(mergeFeeds([b], [a], {}).map(f => f.id)).toEqual([b.id]);
    const def = feed({ id: 'krebs', url: 'https://blog.test/feed' });
    expect(mergeFeeds([b], [def], {}).map(f => f.id)).toEqual(['krebs']);
  });

  it('merges as a plain union when there is no feed log (older Gist files)', () => {
    const out = mergeFeeds([feed({ id: 'x', url: 'https://x.test/a' })], [feed({ id: 'y', url: 'https://y.test/b' })], undefined);
    expect(out.map(f => f.id)).toEqual(['x', 'y']);
  });

  it('keeps the local copy when both sides have the same id', () => {
    const out = mergeFeeds([feed({ id: 'x', name: 'Mine' })], [feed({ id: 'x', name: 'Theirs' })], {});
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('Mine');
  });
});

describe('feedsToDropOnSync', () => {
  it('drops stored feeds removed elsewhere or replaced by a duplicate, never a feed added meanwhile', () => {
    const stored = [
      feed({ id: 'gone', url: 'https://gone.test/' }),
      feed({ id: 'custom-2-b', url: 'https://dup.test/rss' }),
      feed({ id: 'new-meanwhile', url: 'https://new.test/rss' }),
      feed({ id: 'kept', url: 'https://kept.test/rss' }),
    ];
    const merged = [feed({ id: 'custom-1-a', url: 'https://dup.test/rss/' }), feed({ id: 'kept', url: 'https://kept.test/rss' })];
    const log = { gone: { removed: true, at: recent(1) } };
    expect(feedsToDropOnSync(stored, merged, log).sort()).toEqual(['custom-2-b', 'gone']);
  });
});

describe('feed log events', () => {
  const now = new Date();
  it('records an add for ids that were not stored before, and nothing for existing ones', () => {
    const log = feedLogAfterSave({ x: { removed: true, at: recent(1) } }, ['a'], ['a', 'x', 'y'], now);
    expect(log.x).toEqual({ removed: false, at: now.toISOString() });
    expect(log.y).toEqual({ removed: false, at: now.toISOString() });
    expect(log.a).toBeUndefined();
  });

  it('a backup restore merges logs and marks the restored feeds as added now', () => {
    const log = feedLogForImport({ x: { removed: true, at: recent(2) } }, { z: { removed: true, at: recent(1) }, bad: 'junk' }, ['x'], now);
    expect(log.x).toEqual({ removed: false, at: now.toISOString() });
    expect(log.z!.removed).toBe(true);
    expect(log.bad).toBeUndefined();
  });
});
