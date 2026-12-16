import { useEffect, useState } from 'react';
import { parseCveSignals } from '../services/cveSignals';
import type { CveSignals } from '../types/signals';

// One request per page load, shared by every view that asks; a failed load is tried again on the next mount
let request: Promise<CveSignals> | null = null;

/** data/cve-signals.json, fetched once and validated (malformed entries dropped) */
export function loadCveSignals(): Promise<CveSignals> {
  if (!request) {
    request = fetch(`${import.meta.env.BASE_URL}data/cve-signals.json`, { cache: 'no-cache' })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(raw => parseCveSignals(raw) ?? Promise.reject(new Error('malformed cve-signals.json')));
    request.catch(() => { request = null; });
  }
  return request;
}

/**
 * Exploit-DB IDs per CVE for alert rules, loaded only once `enabled` (the vulns data is in); undefined until then or
 * when the file can't be loaded, so the rules simply don't count Exploit-DB.
 */
export function useExploitDb(enabled: boolean): Record<string, number[]> | undefined {
  const [map, setMap] = useState<Record<string, number[]> | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    loadCveSignals().then(s => { if (active) setMap(s.exploitDb); }, () => {});
    return () => { active = false; };
  }, [enabled]);
  return map;
}

/** For tests */
export function resetCveSignalsCache() {
  request = null;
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
