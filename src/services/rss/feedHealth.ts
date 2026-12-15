import type { FeedHealth } from '../../types';

/**
 * Combines a fresh fetch result with the feed's previous health record: counts failed refreshes in a row,
 * and keeps the last success time through failures (a failed fetch carries none of its own).
 */
export function withHealthHistory(fresh: FeedHealth, previous: FeedHealth | undefined): FeedHealth {
  const healthy = fresh.status === 'healthy';
  return {
    ...fresh,
    lastSuccessAt: fresh.lastSuccessAt ?? previous?.lastSuccessAt,
    consecutiveFailures: healthy ? 0 : (previous?.consecutiveFailures ?? 0) + 1,
  };
}
