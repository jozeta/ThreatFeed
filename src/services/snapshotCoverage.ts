/**
 * The snapshot's coverage check: default feeds that the snapshot job couldn't fetch. Every visitor's browser then
 * fetches them live through the gateway, so the job lists them in snapshot.json (`missingFeeds`), warns in the
 * Actions log, and Feed Health shows them.
 */
import type { Feed, FeedHealth } from '../types';

export interface MissingFeed {
  id: string;
  reason: string;
}

/** Enabled feeds without a healthy fetch in this run (a healthy feed with no recent articles is covered) */
export function missingFeeds(feeds: Feed[], health: Record<string, FeedHealth | undefined>): MissingFeed[] {
  return feeds
    .filter(f => f.enabled && health[f.id]?.status !== 'healthy')
    .map(f => {
      const h = health[f.id];
      return { id: f.id, reason: (h ? h.errorMessage || h.status.replace(/_/g, ' ') : 'not fetched').slice(0, 200) };
    });
}

/** A `::warning::` line for the Actions log; null when every feed is covered */
export function missingFeedsWarning(missing: MissingFeed[]): string | null {
  if (!missing.length) return null;
  const list = missing.map(m => `${m.id} (${m.reason})`).join(', ').replace(/[\r\n]+/g, ' ');
  return `::warning::${missing.length} default feed${missing.length === 1 ? ' is' : 's are'} not in the snapshot (fetched live by every visitor): ${list}`;
}

/** The snapshot's list as the app reads it: malformed entries dropped */
export function decodeMissingFeeds(raw: unknown): MissingFeed[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is { id: string; reason?: unknown } => !!m && typeof m === 'object' && typeof (m as { id?: unknown }).id === 'string')
    .slice(0, 500)
    .map(m => ({ id: m.id.slice(0, 100), reason: typeof m.reason === 'string' ? m.reason.slice(0, 200) : '' }));
}
