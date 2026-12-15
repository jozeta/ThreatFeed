/**
 * Reading back the published copies of the snapshot's outputs, so the snapshot build can carry history over.
 *
 * A 404 means there is nothing published yet (a first run) and the build starts fresh. Any other failure
 * (a timeout, a 5xx, a malformed file) is retried, and if it persists `error` is set: the build must then not
 * write that output, since what it would build without the history is truncated, and the next run would
 * carry the truncated copy over for good. The deploy workflow restores the published copy instead.
 */
import type { ActorsData, KevEntry, MsrcData, RansomwareIntel } from '../types';

export interface PreviousRead<T> {
  data: T | null;
  /** Set when a published copy may exist but couldn't be read */
  error?: string;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

export async function readPrevious<T>(
  fetchJson: (url: string) => Promise<unknown>,
  url: string | undefined,
  decode: (raw: unknown) => T | null,
  { attempts = 3, retryDelayMs = 5000 }: { attempts?: number; retryDelayMs?: number } = {},
): Promise<PreviousRead<T>> {
  if (!url) return { data: null };
  let error = '';
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0 && retryDelayMs > 0) await new Promise(r => setTimeout(r, retryDelayMs));
    try {
      const data = decode(await fetchJson(url));
      if (data) return { data };
      error = 'malformed file';
    } catch (err) {
      error = errorText(err);
      if (error === 'HTTP 404') return { data: null }; // first run
    }
  }
  return { data: null, error };
}

/** The previous snapshot.json: any object (its victims are validated one by one where they are used) */
export function decodePreviousSnapshot(raw: unknown): Record<string, any> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, any>) : null;
}

/** The previous ransomware.json: it needs a groups object */
export function decodePreviousIntel(raw: unknown): RansomwareIntel | null {
  const groups = (raw as { groups?: unknown } | null)?.groups;
  return raw && typeof raw === 'object' && groups && typeof groups === 'object' ? (raw as RansomwareIntel) : null;
}

/**
 * The kev list of the previous vulns.json, for a run where the CISA catalog can't be read. Only the catalog's
 * own fields are kept (EPSS, CVSS and NVD data are added again by the run); null when it has no valid entry.
 */
export function decodePreviousKev(raw: unknown): KevEntry[] | null {
  const list = (raw as { kev?: unknown } | null)?.kev;
  if (!Array.isArray(list)) return null;
  const entries: KevEntry[] = [];
  for (const k of list) {
    if (!k || typeof k.cve !== 'string' || !/^CVE-\d{4}-\d{4,}$/.test(k.cve) || typeof k.dateAdded !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k.dateAdded)) continue;
    if (typeof k.vendor !== 'string' || typeof k.product !== 'string' || typeof k.name !== 'string') continue;
    entries.push({
      cve: k.cve,
      vendor: k.vendor,
      product: k.product,
      name: k.name,
      dateAdded: k.dateAdded,
      dueDate: typeof k.dueDate === 'string' ? k.dueDate : undefined,
      ransomware: k.ransomware === true,
      cwes: Array.isArray(k.cwes) ? k.cwes.filter((c: unknown): c is string => typeof c === 'string') : [],
    });
  }
  return entries.length ? entries : null;
}

/**
 * The KEV entries of this run: the fresh catalog (null when it couldn't be read), else the published list. With
 * neither, vulns.json isn't written: an empty list would show every CVE as not exploited, so the workflow keeps
 * the published file instead.
 */
export function pickKev(fresh: KevEntry[] | null, previous: PreviousRead<KevEntry[]>): { entries: KevEntry[]; source: 'fresh' | 'previous' | 'none'; write: boolean } {
  if (fresh?.length) return { entries: fresh, source: 'fresh', write: true };
  if (previous.data?.length) return { entries: previous.data, source: 'previous', write: true };
  return { entries: [], source: 'none', write: false };
}

/**
 * Whether this run's actors.json / msrc.json has anything in it. Empty means the upstream fetch failed and there
 * was nothing to carry over (the published copy couldn't be read): the file is then not written, so the deploy
 * workflow restores the published one instead of shipping an empty, valid-looking file.
 */
export const hasActorsData = (data: ActorsData) => data.actors.length > 0 || data.malware.length > 0;
export const hasMsrcData = (data: MsrcData) => data.months.length > 0;
