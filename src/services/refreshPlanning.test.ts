import { describe, expect, it } from 'vitest';
import { isPastCooldown, isRefreshDue, isSnapshotFresh, shouldPauseWhenHidden, PendingFeedQueue, shouldApplySnapshot, snapshotApplyKey, snapshotCoveredFeedIds, snapshotUsableFeedIds, snapshotArticlesToApply, SNAPSHOT_FRESH_MS } from './refreshPlanning';

describe('snapshotApplyKey / shouldApplySnapshot', () => {
  it('is independent of feed order and duplicates', () => {
    expect(snapshotApplyKey('t1', ['b', 'a', 'b'])).toBe(snapshotApplyKey('t1', ['a', 'b']));
  });

  it('applies when nothing was applied before', () => {
    expect(shouldApplySnapshot(snapshotApplyKey('t1', ['a']), null)).toBe(true);
    expect(shouldApplySnapshot(snapshotApplyKey('t1', ['a']), undefined)).toBe(true);
  });

  it('skips the same snapshot with the same covered feeds', () => {
    const key = snapshotApplyKey('t1', ['a', 'b']);
    expect(shouldApplySnapshot(key, snapshotApplyKey('t1', ['b', 'a']))).toBe(false);
  });

  it('re-applies when the snapshot is newer', () => {
    expect(shouldApplySnapshot(snapshotApplyKey('t2', ['a']), snapshotApplyKey('t1', ['a']))).toBe(true);
  });

  it('re-applies when the covered feed set changed (category toggled, feed added or removed)', () => {
    const last = snapshotApplyKey('t1', ['a', 'b']);
    expect(shouldApplySnapshot(snapshotApplyKey('t1', ['a']), last)).toBe(true);
    expect(shouldApplySnapshot(snapshotApplyKey('t1', ['a', 'b', 'c']), last)).toBe(true);
  });
});

describe('isRefreshDue', () => {
  const min = 60 * 1000;
  it('is due once the interval has passed', () => {
    expect(isRefreshDue(0, 30 * min, 30)).toBe(true);
    expect(isRefreshDue(0, 30 * min - 1, 30)).toBe(false);
  });
  it('is never due when auto-refresh is off', () => {
    expect(isRefreshDue(0, 999 * min, 0)).toBe(false);
  });
});

describe('PendingFeedQueue', () => {
  it('collects ids without duplicates and drains once', () => {
    const q = new PendingFeedQueue();
    q.add(['a', 'b']);
    q.add(['b', 'c']);
    expect(q.size).toBe(3);
    expect(q.drain()).toEqual(['a', 'b', 'c']);
    expect(q.size).toBe(0);
    expect(q.drain()).toEqual([]);
  });
});

describe('PendingFeedQueue follow-up flow', () => {
  it('keeps requests made during a refresh and hands each out only once', () => {
    const q = new PendingFeedQueue();
    q.add(['custom-1']);
    q.add(['custom-2', 'custom-3']);
    q.add(['custom-1']);
    expect(q.drain()).toEqual(['custom-1', 'custom-2', 'custom-3']);
    // Requests arriving after the drain belong to the next follow-up
    q.add(['custom-4']);
    expect(q.drain()).toEqual(['custom-4']);
  });
});

describe('shouldPauseWhenHidden', () => {
  const notifying = [{ enabled: true, notify: true }];
  it('never pauses a visible tab', () => {
    expect(shouldPauseWhenHidden(false, 'default', [])).toBe(false);
  });
  it('pauses a hidden tab that cannot notify', () => {
    expect(shouldPauseWhenHidden(true, undefined, notifying)).toBe(true);
    expect(shouldPauseWhenHidden(true, 'default', notifying)).toBe(true);
    expect(shouldPauseWhenHidden(true, 'denied', notifying)).toBe(true);
    expect(shouldPauseWhenHidden(true, 'granted', [])).toBe(true);
    expect(shouldPauseWhenHidden(true, 'granted', [{ enabled: true, notify: false }, { enabled: false, notify: true }])).toBe(true);
  });
  it('keeps a hidden tab refreshing when permission is granted and an enabled rule notifies', () => {
    expect(shouldPauseWhenHidden(true, 'granted', [{ enabled: false, notify: false }, ...notifying])).toBe(false);
  });
});

describe('snapshotCoveredFeedIds', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  const feeds = [
    { id: 'a', enabled: true },
    { id: 'b', enabled: true },
    { id: 'c', enabled: false },
  ];
  const health = {
    a: { status: 'healthy' },
    b: { status: 'error' },
    c: { status: 'healthy' },
  };

  it('covers enabled feeds the snapshot fetched successfully while it is recent', () => {
    const generatedAt = new Date(now - 60 * 60 * 1000).toISOString();
    expect([...snapshotCoveredFeedIds(feeds, health, generatedAt, now)]).toEqual(['a']);
  });

  it('covers nothing once the snapshot is older than the limit, so every feed is fetched live', () => {
    const generatedAt = new Date(now - SNAPSHOT_FRESH_MS - 1).toISOString();
    expect(snapshotCoveredFeedIds(feeds, health, generatedAt, now).size).toBe(0);
    const old = new Date(now - 48 * 24 * 60 * 60 * 1000).toISOString();
    expect(snapshotCoveredFeedIds(feeds, health, old, now).size).toBe(0);
  });

  it('a stale snapshot still offers its articles from feeds it fetched successfully, as a fallback', () => {
    // Shown until the live fetch brings newer ones; those feeds are not covered, so they are still fetched live
    expect([...snapshotUsableFeedIds(feeds, health)]).toEqual(['a']);
  });

  it('treats an unreadable build time as stale', () => {
    expect(snapshotCoveredFeedIds(feeds, health, 'garbage', now).size).toBe(0);
  });

  it('isSnapshotFresh tolerates small clock skew but not a build far in the future', () => {
    expect(isSnapshotFresh(new Date(now + 5 * 60 * 1000).toISOString(), now)).toBe(true);
    expect(isSnapshotFresh(new Date(now + 3 * 24 * 60 * 60 * 1000).toISOString(), now)).toBe(false);
  });
});

describe('isPastCooldown', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  it('is due without a successful fetch, or when the last one is older than the cooldown', () => {
    expect(isPastCooldown(undefined, 1, now)).toBe(true);
    expect(isPastCooldown({ lastSuccessAt: new Date(now - 2 * 3600_000).toISOString() }, 1, now)).toBe(true);
    expect(isPastCooldown({ lastSuccessAt: new Date(now - 10 * 60_000).toISOString() }, 1, now)).toBe(false);
    expect(isPastCooldown({ lastSuccessAt: new Date(now - 10 * 60_000).toISOString() }, 0, now)).toBe(true);
  });
});

describe('snapshotArticlesToApply', () => {
  const arts = [{ id: '1', sourceId: 'a' }, { id: '2', sourceId: 'a' }, { id: '3', sourceId: 'b' }];
  const usable = new Set(['a']);

  it('a fresh snapshot applies every article of its usable feeds', () => {
    expect(snapshotArticlesToApply(arts, usable, false, new Set(['1'])).map(a => a.id)).toEqual(['1', '2']);
  });

  it('a stale snapshot only fills gaps: articles already stored (maybe fetched live since) are left alone', () => {
    expect(snapshotArticlesToApply(arts, usable, true, new Set(['1'])).map(a => a.id)).toEqual(['2']);
  });
});
