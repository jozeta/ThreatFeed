import { describe, expect, it } from 'vitest';
import type { Feed, FeedHealth } from '../types';
import { decodeMissingFeeds, missingFeeds, missingFeedsWarning } from './snapshotCoverage';

const feed = (id: string, enabled = true) => ({ id, name: id.toUpperCase(), url: `https://${id}.example/feed`, category: 'News', tags: [], enabled }) as unknown as Feed;
const health = (feedId: string, over: Partial<FeedHealth> = {}): FeedHealth => ({ feedId, status: 'healthy', articleCount: 3, ...over });

describe('missingFeeds', () => {
  it('lists the enabled default feeds the snapshot could not fetch, with why', () => {
    const feeds = [feed('a'), feed('b'), feed('c'), feed('d'), feed('e'), feed('off', false)];
    const healths = {
      a: health('a'),
      b: health('b', { status: 'http_error', httpStatus: 403, errorMessage: 'HTTP 403', articleCount: 0 }),
      c: health('c', { status: 'timeout', errorMessage: 'Timed out after 20000ms', articleCount: 0 }),
      d: health('d', { status: 'invalid_xml', articleCount: 0 }),
      off: health('off', { status: 'network_error' }),
    };
    expect(missingFeeds(feeds, healths)).toEqual([
      { id: 'b', reason: 'HTTP 403' },
      { id: 'c', reason: 'Timed out after 20000ms' },
      { id: 'd', reason: 'invalid xml' },
      { id: 'e', reason: 'not fetched' },
    ]);
  });

  it('counts a fetched feed with no recent articles as covered (the app does not fetch it again)', () => {
    expect(missingFeeds([feed('a')], { a: health('a', { articleCount: 0 }) })).toEqual([]);
  });
});

describe('missingFeedsWarning', () => {
  it('is a GitHub Actions warning line, or nothing when every feed is covered', () => {
    expect(missingFeedsWarning([{ id: 'b', reason: 'HTTP 403' }, { id: 'c', reason: 'timeout' }]))
      .toBe('::warning::2 default feeds are not in the snapshot (fetched live by every visitor): b (HTTP 403), c (timeout)');
    expect(missingFeedsWarning([])).toBeNull();
  });

  it('keeps the line to one line', () => {
    expect(missingFeedsWarning([{ id: 'b', reason: 'bad\nthing' }])).toBe('::warning::1 default feed is not in the snapshot (fetched live by every visitor): b (bad thing)');
  });
});

describe('decodeMissingFeeds', () => {
  it('keeps valid entries and drops the rest', () => {
    expect(decodeMissingFeeds([{ id: 'b', reason: 'HTTP 403' }, { id: 5 }, null, { id: 'c', reason: 'x'.repeat(500) }, { id: 'd' }]))
      .toEqual([{ id: 'b', reason: 'HTTP 403' }, { id: 'c', reason: 'x'.repeat(200) }, { id: 'd', reason: '' }]);
    expect(decodeMissingFeeds(undefined)).toEqual([]);
    expect(decodeMissingFeeds({})).toEqual([]);
  });
});
