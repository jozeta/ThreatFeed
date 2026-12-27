import { useEffect, useState } from 'react';
import { useFeeds } from '../context/FeedContext';
import { parseThreatData } from '../services/threatData';
import type { ThreatData } from '../types';

// One request per snapshot, shared by every view that asks; a failed load is tried again on the next call
let request: Promise<ThreatData | null> | null = null;
let requestKey: string | undefined;
let lastGood: ThreatData | null = null;

/**
 * data/threat.json, fetched once per snapshot (`snapshotKey`, the snapshot's generatedAt) and validated. A failed
 * load gives the last copy that loaded, or null when there is none.
 */
export function loadThreat(snapshotKey?: string): Promise<ThreatData | null> {
  if (request && snapshotKey !== undefined && snapshotKey !== requestKey) request = null;
  if (!request) {
    if (snapshotKey !== undefined) requestKey = snapshotKey;
    const pending: Promise<ThreatData | null> = fetch(`${import.meta.env.BASE_URL}data/threat.json`, { cache: 'no-cache' })
      .then(async res => (res.ok ? parseThreatData(await res.json()) : null))
      .catch(() => null)
      .then(data => {
        if (data) return (lastGood = data);
        if (request === pending) request = null; // try the file again on the next call
        return lastGood;
      });
    request = pending;
  }
  return request;
}

/** The published threat level, fetched after first paint; null until then and when it can't be loaded */
export function useThreat(): ThreatData | null {
  const { snapshotGeneratedAt } = useFeeds();
  const [data, setData] = useState<ThreatData | null>(null);
  useEffect(() => {
    let active = true;
    const load = () => {
      void loadThreat(snapshotGeneratedAt ?? undefined).then(d => { if (active) setData(d); });
    };
    const idle = typeof window.requestIdleCallback === 'function';
    const handle = idle ? window.requestIdleCallback(load, { timeout: 2000 }) : window.setTimeout(load, 0);
    return () => {
      active = false;
      if (idle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [snapshotGeneratedAt]);
  return data;
}

/** For tests */
export function resetThreatCache() {
  request = null;
  requestKey = undefined;
  lastGood = null;
}
