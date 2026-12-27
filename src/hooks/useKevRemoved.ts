import { useEffect, useState } from 'react';
import { useFeeds } from '../context/FeedContext';
import { parseKevRemoved } from '../services/intelligence/kevRemoved';
import type { KevRemovedData } from '../types';

const EMPTY: KevRemovedData = { version: 1, generatedAt: '', removed: [] };

// One request per snapshot, shared by every view that asks; a failed load is tried again on the next call
let request: Promise<KevRemovedData> | null = null;
let requestKey: string | undefined;
let lastGood: KevRemovedData | null = null;

/**
 * data/kev-removed.json, fetched once per snapshot (`snapshotKey`, the snapshot's generatedAt) and validated. No file
 * means no removals; other failures serve the last copy that loaded, and reject when there is none.
 */
export function loadKevRemoved(snapshotKey?: string): Promise<KevRemovedData> {
  if (request && snapshotKey !== undefined && snapshotKey !== requestKey) request = null;
  if (!request) {
    if (snapshotKey !== undefined) requestKey = snapshotKey;
    const pending: Promise<KevRemovedData> = fetch(`${import.meta.env.BASE_URL}data/kev-removed.json`, { cache: 'no-cache' })
      .then(async res => {
        if (res.status === 404) return EMPTY;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = parseKevRemoved(await res.json());
        if (!data) throw new Error('malformed kev-removed.json');
        return (lastGood = data);
      })
      .catch(err => {
        if (request === pending) request = null; // try the file again on the next call
        if (lastGood) return lastGood;
        throw err;
      });
    request = pending;
    pending.catch(() => {}); // handled above; callers see the rejection
  }
  return request;
}

/** The KEV removals, telling "still loading" (no data) from "couldn't be loaded" (`failed`) */
export function useKevRemovedState(): { data: KevRemovedData | null; failed: boolean } {
  const { snapshotGeneratedAt } = useFeeds();
  const [state, setState] = useState<{ data: KevRemovedData | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    let active = true;
    loadKevRemoved(snapshotGeneratedAt ?? undefined).then(
      data => { if (active) setState({ data, failed: false }); },
      () => { if (active) setState({ data: null, failed: true }); },
    );
    return () => { active = false; };
  }, [snapshotGeneratedAt]);
  return state;
}

/** The KEV removals; null while loading, empty when the file can't be loaded */
export function useKevRemoved(): KevRemovedData | null {
  const { data, failed } = useKevRemovedState();
  return failed ? EMPTY : data;
}

/** The CVE IDs CISA has taken out of KEV */
export function kevRemovedSet(data: KevRemovedData | null): ReadonlySet<string> {
  return new Set(data?.removed.map(e => e.cve));
}

/** The CVE IDs CISA has taken out of KEV, each with the date it was removed */
export function kevRemovedMap(data: KevRemovedData | null): ReadonlyMap<string, string> {
  return new Map(data?.removed.map(e => [e.cve, e.removedOn]));
}

/** For tests */
export function resetKevRemovedCache() {
  request = null;
  requestKey = undefined;
  lastGood = null;
}
