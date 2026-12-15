import { describe, expect, it } from 'vitest';
import { withHealthHistory } from './feedHealth';
import type { FeedHealth } from '../../types';

const health = (overrides: Partial<FeedHealth>): FeedHealth => ({
  feedId: 'f', status: 'healthy', articleCount: 3, lastFetchedAt: '2026-12-15T12:00:00.000Z', ...overrides,
});

describe('withHealthHistory', () => {
  it('keeps the last success time when a fetch fails', () => {
    const before = health({ lastSuccessAt: '2026-12-15T11:00:00.000Z', consecutiveFailures: 0 });
    const failed = health({ status: 'network_error', articleCount: 0, lastFetchedAt: '2026-12-15T12:00:00.000Z' });
    expect(withHealthHistory(failed, before)).toMatchObject({
      status: 'network_error', lastSuccessAt: '2026-12-15T11:00:00.000Z', consecutiveFailures: 1,
    });
  });

  it('takes the new success time and resets the failure count on success', () => {
    const before = health({ status: 'timeout', lastSuccessAt: '2026-12-14T11:00:00.000Z', consecutiveFailures: 4 });
    const ok = health({ lastSuccessAt: '2026-12-15T12:00:00.000Z' });
    expect(withHealthHistory(ok, before)).toMatchObject({ lastSuccessAt: '2026-12-15T12:00:00.000Z', consecutiveFailures: 0 });
  });

  it('has no last success for a feed that never worked', () => {
    const failed = health({ status: 'http_error' });
    const result = withHealthHistory(failed, undefined);
    expect(result.lastSuccessAt).toBeUndefined();
    expect(result.consecutiveFailures).toBe(1);
  });
});
