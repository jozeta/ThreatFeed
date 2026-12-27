/**
 * KEV removals: CVEs that were in the previous run's CISA catalog and are gone from this one. The snapshot job
 * records them in data/kev-removed.json for 90 days; the app reads that file to tell watchers a CVE left KEV.
 */
import type { KevEntry, KevRemovedData, KevRemovedEntry } from '../../types';

export const KEV_REMOVED_KEEP_DAYS = 90;
/** More removals than this in one run is more likely a truncated catalog than CISA's doing */
export const MAX_REMOVALS_PER_RUN = 25;

const DAY_MS = 24 * 60 * 60 * 1000;
const CVE_RE = /^CVE-\d{4}-\d{4,}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The CVEs of `previous` missing from `fresh`, removed on `today` (YYYY-MM-DD). A catalog that shrank by more
 * than 10% or lost more than MAX_REMOVALS_PER_RUN entries is suspect: nothing is recorded then.
 */
export function diffKevRemovals(previous: readonly KevEntry[], fresh: readonly KevEntry[], today: string): { removed: KevRemovedEntry[]; suspect: boolean } {
  const freshIds = new Set(fresh.map((k) => k.cve));
  const gone = previous.filter((k) => !freshIds.has(k.cve));
  if (gone.length > MAX_REMOVALS_PER_RUN || fresh.length < 0.9 * previous.length) return { removed: [], suspect: true };
  return {
    removed: gone.map(({ cve, vendor, product, name, dateAdded }) => ({ cve, vendor, product, name, dateAdded, removedOn: today })),
    suspect: false,
  };
}

/**
 * The previous file with this run's removals added: one entry per CVE (its latest removal), none for CVEs back in
 * the catalog (`freshIds`), none removed more than KEV_REMOVED_KEEP_DAYS ago, newest first.
 */
export function mergeKevRemoved(previous: KevRemovedData | null, removed: readonly KevRemovedEntry[], freshIds: ReadonlySet<string>, now: number): KevRemovedData {
  const cutoff = new Date(now - KEV_REMOVED_KEEP_DAYS * DAY_MS).toISOString().slice(0, 10);
  const byCve = new Map<string, KevRemovedEntry>();
  for (const entry of [...(previous?.removed ?? []), ...removed]) {
    if (freshIds.has(entry.cve) || entry.removedOn < cutoff) continue;
    const seen = byCve.get(entry.cve);
    if (!seen || entry.removedOn >= seen.removedOn) byCve.set(entry.cve, entry);
  }
  return {
    version: 1,
    generatedAt: new Date(now).toISOString(),
    removed: [...byCve.values()].sort((a, b) => b.removedOn.localeCompare(a.removedOn) || a.cve.localeCompare(b.cve)),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string';

/** data/kev-removed.json, validated: null unless it has a generatedAt and a removed list; malformed entries are dropped */
export function parseKevRemoved(raw: unknown): KevRemovedData | null {
  if (!isObj(raw) || !str(raw.generatedAt) || !Array.isArray(raw.removed)) return null;
  const removed: KevRemovedEntry[] = [];
  for (const e of raw.removed) {
    if (!isObj(e) || !str(e.cve) || !CVE_RE.test(e.cve) || !str(e.vendor) || !str(e.product) || !str(e.name)) continue;
    if (!str(e.dateAdded) || !DAY_RE.test(e.dateAdded) || !str(e.removedOn) || !DAY_RE.test(e.removedOn)) continue;
    removed.push({ cve: e.cve, vendor: e.vendor, product: e.product, name: e.name, dateAdded: e.dateAdded, removedOn: e.removedOn });
  }
  return { version: 1, generatedAt: raw.generatedAt, removed };
}
