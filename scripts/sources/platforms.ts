/**
 * data/platforms.json: Apple security releases (SOFA), Android bulletins (OSV) and end-of-support data
 * (endoflife.date). Each section is fetched only when it is due (Apple every 4 hours, the others daily) and is
 * otherwise carried over from the published copy, as it is when its fetch fails.
 *
 * If the published copy can't be read (other than a 404, a first run) and a section then fails, nothing is
 * written: the file would lose that section, and the deploy workflow restores the published one instead.
 */
import { parsePlatformData } from '../../src/services/platforms';
import { readPrevious, type PreviousRead } from '../../src/services/snapshotCarryOver';
import type { DataSourceStatus } from '../../src/types';
import type { AndroidBulletin, AppleRelease, EolEntry, PlatformData } from '../../src/types/signals';
import { fetchApple } from './apple';
import { fetchAndroid, type FetchZip } from './android';
import { fetchEol } from './eol';

type Section = 'apple' | 'android' | 'eol';
type Result<T> = Promise<{ data: T[]; detail?: string }>;
export interface PlatformFetchers {
  apple: (previous: AppleRelease[], since: string) => Result<AppleRelease>;
  android: (previous: AndroidBulletin[], previousAt: string | undefined, sinceMonth: string) => Result<AndroidBulletin>;
  eol: (previous: EolEntry[], since: string) => Result<EolEntry>;
}

const HOUR_MS = 3600 * 1000;
const DUE_AFTER_MS: Record<Section, number> = { apple: 4 * HOUR_MS, android: 24 * HOUR_MS, eol: 24 * HOUR_MS };
const LABELS: Record<Section, string> = {
  apple: 'Apple security releases (SOFA)',
  android: 'Android security bulletins (OSV)',
  eol: 'End of support (endoflife.date)',
};
const SECTIONS: Section[] = ['apple', 'android', 'eol'];
export const PLATFORMS_USER_AGENT = 'ThreatFeed-snapshot/1.1 (+https://github.com/jozeta/ThreatFeed)';

/** How far back each section reaches: 24 months of releases and bulletins, 8 years of support data */
export function windows(nowMs: number) {
  const now = new Date(nowMs);
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate();
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  return {
    appleSince: iso(new Date(Date.UTC(y - 2, m, d))),
    androidSinceMonth: iso(new Date(Date.UTC(y, m - 23, 1))).slice(0, 7),
    eolSince: iso(new Date(Date.UTC(y - 8, m, d))),
  };
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

export async function buildPlatforms(previous: PreviousRead<PlatformData>, fetchers: PlatformFetchers, nowMs: number): Promise<{ data: PlatformData | null; statuses: DataSourceStatus[]; reason?: string }> {
  const nowIso = new Date(nowMs).toISOString();
  const w = windows(nowMs);
  const prev = previous.data;
  const updates: PlatformData['updates'] = {};
  const statuses: DataSourceStatus[] = [];
  const out: Pick<PlatformData, Section> = { apple: [], android: [], eol: [] };
  const lost: Section[] = [];

  const run = async <T>(section: Section, fetch: () => Result<T>, keep: T[]) => {
    const id = `platforms-${section}`, label = LABELS[section];
    const at = prev?.updates[section];
    const age = at ? nowMs - Date.parse(at) : Infinity;
    if (keep.length && age >= 0 && age < DUE_AFTER_MS[section]) {
      updates[section] = at;
      statuses.push({ id, label, status: 'cached', count: keep.length, detail: `not due, fetched ${at}` });
      return keep;
    }
    try {
      const r = await fetch();
      if (!r.data.length) throw new Error('no entries');
      updates[section] = nowIso;
      statuses.push({ id, label, status: 'ok', count: r.data.length, detail: r.detail });
      return r.data;
    } catch (err) {
      if (keep.length) {
        if (at) updates[section] = at;
        statuses.push({ id, label, status: 'cached', count: keep.length, detail: `${errorText(err)}; kept the data from ${at ?? 'the published file'}` });
        return keep;
      }
      lost.push(section);
      statuses.push({ id, label, status: 'failed', detail: errorText(err) });
      return [];
    }
  };

  // One section at a time: they hit different hosts, but the Android archive is large
  out.apple = await run('apple', () => fetchers.apple(prev?.apple ?? [], w.appleSince), prev?.apple ?? []);
  out.android = await run('android', () => fetchers.android(prev?.android ?? [], prev?.updates.android, w.androidSinceMonth), prev?.android ?? []);
  out.eol = await run('eol', () => fetchers.eol(prev?.eol ?? [], w.eolSince), prev?.eol ?? []);

  if (previous.error && lost.length) {
    return { data: null, statuses, reason: `the published platforms.json couldn't be read (${previous.error}) and ${lost.join(', ')} failed` };
  }
  if (SECTIONS.every(s => !out[s].length)) return { data: null, statuses, reason: 'no data' };
  return { data: { generatedAt: nowIso, updates, ...out }, statuses };
}

// ---------- Network ----------

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { 'User-Agent': PLATFORMS_USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const fetchZip: FetchZip = async (url, ifModifiedSince) => {
  const headers: Record<string, string> = { 'User-Agent': PLATFORMS_USER_AGENT };
  if (ifModifiedSince) headers['If-Modified-Since'] = ifModifiedSince;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(180000) });
  if (res.status !== 200) return { status: res.status };
  return { status: 200, body: new Uint8Array(await res.arrayBuffer()) };
};

export const networkFetchers: PlatformFetchers = {
  apple: (previous, since) => fetchApple(fetchJson, previous, since),
  android: (previous, previousAt, sinceMonth) => fetchAndroid(fetchZip, previous, previousAt, sinceMonth),
  eol: (previous, since) => fetchEol(fetchJson, previous, since),
};

/**
 * The snapshot job's entry point: reads the published copy (`previousBase` + platforms.json), builds the file and
 * reports each section. `json` is null when nothing should be written.
 */
export async function loadPlatforms(
  previousBase: string | undefined,
  getJson: (url: string) => Promise<unknown>,
  report: (status: DataSourceStatus) => void,
  fetchers: PlatformFetchers = networkFetchers,
  nowMs = Date.now(),
): Promise<{ json: string | null; summary: string }> {
  const previous = await readPrevious(getJson, previousBase && `${previousBase}platforms.json`, parsePlatformData);
  const built = await buildPlatforms(previous, fetchers, nowMs);
  built.statuses.forEach(report);
  if (!built.data) return { json: null, summary: `Platforms: not written, ${built.reason}` };
  const d = built.data;
  const json = JSON.stringify(d);
  const cves = d.android.reduce((n, b) => n + b.cves.length, 0);
  return {
    json,
    summary: `Platforms: ${d.apple.length} Apple releases, ${d.android.length} Android bulletins (${cves} CVEs), ${d.eol.length} support entries, ${(json.length / 1024).toFixed(0)} KB`,
  };
}
