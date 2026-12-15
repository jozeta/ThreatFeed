import type { Feed } from '../../types';
import { cleanEvents, mergeEvents, type Events } from './syncLog';

/**
 * Feed removals for Gist sync. Feeds are merged by id, so without a record of removals a feed deleted on one
 * device comes back from the other. The feed log (latest add/remove per feed id) is kept in its own stored value,
 * outside the settings record, and travels as the top-level `feedLog` of backups and the Gist file. Data without
 * a feed log (older clients and backups) merges as a plain union.
 */

/** Stored-value key of this device's feed log */
export const FEED_LOG_KEY = 'feedSyncLog';

/** One key per feed address: scheme, host case and a trailing slash don't make a different feed */
export function feedUrlKey(url: string): string {
  try {
    const u = new URL(url.trim());
    return `${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return url.trim().toLowerCase().replace(/\/+$/, '');
  }
}

// Defined as an own property, so a feed id like "__proto__" from untrusted data stays an ordinary entry
const setEvent = (log: Events, id: string, removed: boolean, now: Date) =>
  Object.defineProperty(log, id, { value: { removed, at: now.toISOString() }, enumerable: true, writable: true, configurable: true });

const isCustomId = (id: string) => id.startsWith('custom-');
const customTime = (id: string) => Number(id.split('-')[1]) || Number.MAX_SAFE_INTEGER;

/** Which of two feeds with the same address to keep: a default feed's id, else the earliest-created custom id */
function preferred(a: Feed, b: Feed): Feed {
  if (isCustomId(a.id) !== isCustomId(b.id)) return isCustomId(a.id) ? b : a;
  const ta = customTime(a.id);
  const tb = customTime(b.id);
  if (ta !== tb) return ta < tb ? a : b;
  return a.id <= b.id ? a : b;
}

const isFeedLike = (f: unknown): f is Feed =>
  !!f && typeof f === 'object' && typeof (f as Feed).id === 'string' && typeof (f as Feed).url === 'string';

/**
 * Both devices' feeds (local wins for the same id), minus feeds whose latest event is a removal, with one feed per
 * address. The same result comes out whichever device merges, so both settle on the same ids.
 */
export function mergeFeeds(local: unknown, remote: unknown, log: Events | undefined): Feed[] {
  const byId = new Map<string, Feed>();
  for (const f of [...(Array.isArray(local) ? local : []), ...(Array.isArray(remote) ? remote : [])]) {
    if (isFeedLike(f) && !byId.has(f.id) && !(log && Object.prototype.hasOwnProperty.call(log, f.id) && log[f.id].removed)) {
      byId.set(f.id, f);
    }
  }
  const byUrl = new Map<string, Feed>();
  for (const f of byId.values()) {
    const key = feedUrlKey(f.url);
    const have = byUrl.get(key);
    byUrl.set(key, have ? preferred(have, f) : f);
  }
  return [...byUrl.values()];
}

/**
 * Stored feeds a synced import must delete: those the merged log says were removed and those replaced by a
 * duplicate of the same address. A feed added here after the export (not in the merge at all) is left alone.
 */
export function feedsToDropOnSync(stored: Feed[], merged: Feed[], log: Events | undefined): string[] {
  const mergedIds = new Set(merged.map(f => f.id));
  const mergedUrls = new Set(merged.map(f => feedUrlKey(f.url)));
  return stored
    .filter(f => !mergedIds.has(f.id))
    .filter(f => (log && Object.prototype.hasOwnProperty.call(log, f.id) && log[f.id].removed) || mergedUrls.has(feedUrlKey(f.url)))
    .map(f => f.id);
}

/** The feed log after saving feeds: an add event now for every id that wasn't stored before */
export function feedLogAfterSave(current: unknown, storedIds: string[], savedIds: string[], now: Date): Events {
  const log = { ...cleanEvents(current, now) };
  const before = new Set(storedIds);
  for (const id of savedIds) if (!before.has(id)) setEvent(log, id, false, now);
  return log;
}

/** The feed log after deleting a feed: a removal event now */
export function feedLogAfterDelete(current: unknown, feedId: string, now: Date): Events {
  return setEvent({ ...cleanEvents(current, now) }, feedId, true, now);
}

/** A backup restore: both logs merged, plus an add event now for every restored feed so an older removal can't undo it */
export function feedLogForImport(current: unknown, imported: unknown, restoredIds: string[], now: Date): Events {
  const log = mergeEvents(cleanEvents(current, now), cleanEvents(imported, now), now);
  for (const id of restoredIds) setEvent(log, id, false, now);
  return log;
}
