// Pure decisions for the refresh flow in FeedContext, kept here so they can be unit-tested.

/** Identifies what applying a snapshot would write: the snapshot build plus the feeds it covers. */
export function snapshotApplyKey(generatedAt: string, coveredFeedIds: Iterable<string>): string {
  return `${generatedAt}|${[...new Set(coveredFeedIds)].sort().join(',')}`;
}

/** False when the snapshot with this key was already applied, so re-applying would only burn CPU. */
export function shouldApplySnapshot(key: string, lastAppliedKey: string | null | undefined): boolean {
  return key !== lastAppliedKey;
}

/** True when a visible tab has gone longer than the auto-refresh interval without a refresh. */
export function isRefreshDue(lastRefreshStartedAt: number, now: number, intervalMinutes: number): boolean {
  return intervalMinutes > 0 && now - lastRefreshStartedAt >= intervalMinutes * 60 * 1000;
}

/**
 * True when a hidden tab should skip the auto-refresh. A tab that can send desktop notifications keeps
 * refreshing: alert checks run on that tab's in-memory data, so pausing it would silence them.
 */
export function shouldPauseWhenHidden(
  hidden: boolean,
  notificationPermission: NotificationPermission | undefined,
  rules: ReadonlyArray<{ enabled: boolean; notify: boolean }>
): boolean {
  if (!hidden) return false;
  const canNotify = notificationPermission === 'granted' && rules.some(r => r.enabled && r.notify);
  return !canNotify;
}

/**
 * Feed ids requested while a refresh was running. They are fetched in one follow-up refresh
 * once the running one ends.
 */
export class PendingFeedQueue {
  private ids = new Set<string>();

  add(feedIds: Iterable<string>): void {
    for (const id of feedIds) this.ids.add(id);
  }

  /** Returns the queued ids and empties the queue. */
  drain(): string[] {
    const out = [...this.ids];
    this.ids.clear();
    return out;
  }

  get size(): number {
    return this.ids.size;
  }
}

/**
 * How long a server snapshot stands in for live fetches. The scheduled job rebuilds it every 30 minutes, so past
 * this it is stale (a stopped job, an old local copy) and every in-use feed is fetched live instead.
 */
export const SNAPSHOT_FRESH_MS = 6 * 60 * 60 * 1000;
// A build time this far ahead of the local clock is clock skew; further ahead it is not trusted
const SNAPSHOT_CLOCK_SKEW_MS = 60 * 60 * 1000;

/** True while a snapshot built at `generatedAt` is recent enough to replace live fetches. */
export function isSnapshotFresh(generatedAt: string, now: number = Date.now()): boolean {
  const built = Date.parse(generatedAt);
  if (!Number.isFinite(built)) return false;
  const age = now - built;
  return age <= SNAPSHOT_FRESH_MS && age >= -SNAPSHOT_CLOCK_SKEW_MS;
}

/**
 * Feeds the snapshot covers, so the live fetch skips them: enabled feeds it fetched successfully, and only while
 * the snapshot is fresh. A stale snapshot covers none.
 */
export function snapshotCoveredFeedIds(
  feeds: ReadonlyArray<{ id: string; enabled: boolean }>,
  feedHealth: Readonly<Record<string, { status: string } | undefined>>,
  generatedAt: string,
  now: number = Date.now()
): Set<string> {
  if (!isSnapshotFresh(generatedAt, now)) return new Set();
  return snapshotUsableFeedIds(feeds, feedHealth);
}

/**
 * Enabled feeds the snapshot fetched successfully, however old it is: their articles are applied as a fallback
 * (a stale snapshot still beats an empty page while the live fetch runs), but only a fresh snapshot covers them.
 */
export function snapshotUsableFeedIds(
  feeds: ReadonlyArray<{ id: string; enabled: boolean }>,
  feedHealth: Readonly<Record<string, { status: string } | undefined>>
): Set<string> {
  return new Set(feeds.filter(f => f.enabled && feedHealth[f.id]?.status === 'healthy').map(f => f.id));
}

/** True when a feed's last successful fetch is older than the cooldown (or it never succeeded). */
export function isPastCooldown(health: { lastSuccessAt?: string } | undefined, cooldownHours: number, now: number = Date.now()): boolean {
  if (cooldownHours <= 0) return true;
  const last = health?.lastSuccessAt ? Date.parse(health.lastSuccessAt) : NaN;
  return !Number.isFinite(last) || last <= now - cooldownHours * 60 * 60 * 1000;
}

/**
 * The snapshot articles to merge: those of its usable feeds. A stale snapshot only fills gaps, so it never replaces a
 * stored copy that may have been fetched live since it was built.
 */
export function snapshotArticlesToApply<A extends { id: string; sourceId: string }>(
  articles: readonly A[],
  usable: ReadonlySet<string>,
  stale: boolean,
  storedIds: ReadonlySet<string>
): A[] {
  return articles.filter(a => usable.has(a.sourceId) && !(stale && storedIds.has(a.id)));
}
