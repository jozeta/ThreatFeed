import { useEffect, useState } from 'react';
import { parseCveSignals } from '../services/cveSignals';
import type { CveSignals } from '../types/signals';

// One request per snapshot, shared by every view that asks; a failed load is tried again on the next call
let request: Promise<CveSignals> | null = null;
let requestKey: string | undefined;
// The last file that loaded: a failed reload serves it, so alert rules don't lose Exploit-DB matches for one check
let lastGood: CveSignals | null = null;

/**
 * data/cve-signals.json, fetched once and validated (malformed entries dropped). `snapshotKey` (the snapshot's
 * generatedAt) fetches it again when a newer snapshot is out, so a tab left open keeps up; without a key the cached copy is used.
 */
export function loadCveSignals(snapshotKey?: string): Promise<CveSignals> {
  if (request && snapshotKey !== undefined && snapshotKey !== requestKey) request = null;
  if (!request) {
    if (snapshotKey !== undefined) requestKey = snapshotKey;
    const pending: Promise<CveSignals> = fetch(`${import.meta.env.BASE_URL}data/cve-signals.json`, { cache: 'no-cache' })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(raw => parseCveSignals(raw) ?? Promise.reject(new Error('malformed cve-signals.json')))
      .then(data => (lastGood = data), err => {
        if (request === pending) request = null; // try the file again on the next call
        return lastGood ?? Promise.reject(err);
      });
    request = pending;
    pending.catch(() => {}); // handled above; callers see the rejection
  }
  return request;
}

/**
 * Exploit-DB IDs per CVE for alert rules, loaded only once `enabled` (the vulns data is in); undefined until then or
 * when the file can't be loaded, so the rules simply don't count Exploit-DB.
 */
export function useExploitDb(enabled: boolean, snapshotKey?: string): Record<string, number[]> | undefined {
  const [map, setMap] = useState<Record<string, number[]> | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    // Kept as it was when a reload fails; a new snapshot (or the next mount) tries again
    loadCveSignals(snapshotKey).then(s => { if (active) setMap(s.exploitDb); }, () => {});
    return () => { active = false; };
  }, [enabled, snapshotKey]);
  return map;
}

/** For tests */
export function resetCveSignalsCache() {
  request = null;
  requestKey = undefined;
  lastGood = null;
}

/**
 * Exploitation flags besides CISA KEV, Exploit-DB IDs and trending CVEs (data/cve-signals.json), loaded on first use.
 * `data` stays null while loading and when the file can't be loaded (`error` then says why).
 */
export function useCveSignals(): { data: CveSignals | null; loading: boolean; error: string | null } {
  const [state, setState] = useState<{ data: CveSignals | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  useEffect(() => {
    let active = true;
    loadCveSignals().then(
      data => { if (active) setState({ data, loading: false, error: null }); },
      (err: unknown) => { if (active) setState({ data: null, loading: false, error: err instanceof Error ? err.message : String(err) }); },
    );
    return () => { active = false; };
  }, []);
  return state;
}
