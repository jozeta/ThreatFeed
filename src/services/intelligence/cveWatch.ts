import { Article, CveIntel, VulnData } from '../../types';
import { getStoredValue, saveStoredValue } from '../storage/indexeddb';
import { localDayKey } from '../../utils/date';

/** What the app knows about one watched CVE at a point in time */
export interface CveWatchState {
  kev: boolean;
  kevDateAdded?: string;
  kevGoneSince?: string; // local day (YYYY-MM-DD) a carried KEV listing was first missing without a confirmed removal
  kevRemovedAt?: string; // ISO time of the alert check that last saw a KEV removal confirmed
  epss?: number;
  articleIds: string[];
}

export interface CveChange {
  cve: string;
  kind: 'kev' | 'kev-removed' | 'epss' | 'news';
  text: string;
}

/**
 * Two baselines per CVE: `notified` moves on every check (so a change notifies once), `seen` only when
 * the user marks the Watching tab as seen (so changes stay highlighted until then).
 */
export interface CveWatchStore {
  notified: Record<string, CveWatchState>;
  seen: Record<string, CveWatchState>;
}

const STORE_KEY = 'cveWatch';
export const CVE_WATCH_EVENT = 'threatfeed:cve-watch'; // fired on window when the store changes

// An EPSS move is worth flagging when it rises 10 points, or at least doubles by 2 points or more
const EPSS_ABSOLUTE_JUMP = 0.1;
const EPSS_MIN_RELATIVE_JUMP = 0.02;

// How long a KEV listing is carried while missing from the catalog with no confirmed removal
const KEV_GONE_DAYS = 14;

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
const isDay = (day: unknown): day is string =>
  typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(dayNumber(day)) &&
  new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);
const isTime = (time: unknown): time is string =>
  typeof time === 'string' && !Number.isNaN(Date.parse(time)) && new Date(time).toISOString() === time;

const pct = (p: number) => `${(p * 100).toFixed(p >= 0.1 ? 0 : 1)}%`;

/**
 * What changed between two states. `removed` (CVE → removedOn, from data/kev-removed.json) confirms a KEV removal:
 * a CVE that only went missing from KEV is never reported as removed.
 */
export function diffCveWatch(cve: string, before: CveWatchState | undefined, now: CveWatchState, removed?: ReadonlyMap<string, string>): CveChange[] {
  if (!before) return []; // first sighting is the baseline
  const changes: CveChange[] = [];
  if (now.kev && !before.kev) changes.push({ cve, kind: 'kev', text: `added to CISA KEV${now.kevDateAdded ? ` on ${now.kevDateAdded}` : ''}` });
  const removedOn = removed?.get(cve);
  if (before.kev && !now.kev && removedOn !== undefined) changes.push({ cve, kind: 'kev-removed', text: `removed from CISA KEV on ${removedOn}` });
  if (before.epss !== undefined && now.epss !== undefined) {
    const rise = now.epss - before.epss;
    if (rise >= EPSS_ABSOLUTE_JUMP || (now.epss >= 2 * before.epss && rise >= EPSS_MIN_RELATIVE_JUMP)) {
      changes.push({ cve, kind: 'epss', text: `EPSS rose from ${pct(before.epss)} to ${pct(now.epss)}` });
    }
  }
  const known = new Set(before.articleIds);
  const fresh = now.articleIds.filter((id) => !known.has(id)).length;
  if (fresh > 0) changes.push({ cve, kind: 'news', text: `${fresh} new article${fresh === 1 ? '' : 's'}` });
  return changes;
}

/**
 * The current state of one watched CVE. A CVE that was in KEV (`previous`, the caller's baseline) stays in KEV until
 * its removal is confirmed (in `removed`, with vulns.json loaded): missing data or a short catalog is no removal, and
 * keeping the baseline means its return isn't reported as a new listing either. That lasts KEV_GONE_DAYS: removals
 * can go unrecorded (or age out of the file), so after that the listing is dropped, without reporting a removal.
 */
export function buildWatchState(
  cve: string,
  vulns: VulnData | null,
  cveIntel: Record<string, CveIntel>,
  articles: Article[],
  epss: Map<string, number>,
  previous?: CveWatchState,
  removed?: ReadonlySet<string>,
  today: string = localDayKey(new Date())
): CveWatchState {
  const kev = vulns?.kev.find((k) => k.cve === cve);
  const intel = cveIntel[cve];
  const confirmedRemoved = Boolean(vulns && !kev && removed?.has(cve));
  let inKev = Boolean(kev || (intel?.kev && !confirmedRemoved));
  let kevDateAdded = kev?.dateAdded ?? (inKev ? intel?.kevDateAdded : undefined);
  let kevGoneSince: string | undefined;
  if (!inKev && previous?.kev && !confirmedRemoved) {
    // Without vulns.json there is nothing to judge: the clock stays as it was
    kevGoneSince = previous.kevGoneSince;
    if (vulns) kevGoneSince = kevGoneSince && kevGoneSince <= today ? kevGoneSince : today;
    inKev = !vulns || dayNumber(today) - dayNumber(kevGoneSince!) < KEV_GONE_DAYS;
    if (inKev) kevDateAdded = previous.kevDateAdded;
    else kevGoneSince = undefined;
  }
  return {
    kev: inKev,
    kevDateAdded,
    ...(kevGoneSince ? { kevGoneSince } : {}),
    epss: epss.get(cve) ?? kev?.epss ?? intel?.epss,
    articleIds: articles.filter((a) => a.cves?.includes(cve)).map((a) => a.id),
  };
}

/**
 * The `seen` baseline only moves when the user marks it, so the clock of an unconfirmed KEV absence is kept up to
 * date in it separately; nothing else in it changes. A confirmed removal is left for the user to see.
 */
export function ageSeenBaseline(
  cve: string,
  seen: CveWatchState,
  vulns: VulnData | null,
  cveIntel: Record<string, CveIntel>,
  removed: ReadonlySet<string>,
  today?: string
): CveWatchState {
  if (!seen.kev) return seen;
  const now = buildWatchState(cve, vulns, cveIntel, [], new Map(), seen, removed, today);
  if (!now.kev && removed.has(cve)) return seen;
  const { kevGoneSince: _since, kevDateAdded, ...rest } = seen;
  if (!now.kev) return { ...rest, kev: false };
  return { ...rest, kevDateAdded, ...(now.kevGoneSince ? { kevGoneSince: now.kevGoneSince } : {}) };
}

/** Stored baselines, with a `kevGoneSince` that isn't a real day, or a `kevRemovedAt` that isn't a real time, dropped */
export function cleanWatchStates(states: Record<string, CveWatchState> | undefined): Record<string, CveWatchState> {
  return Object.fromEntries(Object.entries(states ?? {}).map(([cve, state]) => {
    const clean = { ...state };
    if (clean.kevGoneSince !== undefined && !isDay(clean.kevGoneSince)) delete clean.kevGoneSince;
    if (clean.kevRemovedAt !== undefined && !isTime(clean.kevRemovedAt)) delete clean.kevRemovedAt;
    return [cve, clean];
  }));
}

export async function loadWatchStore(): Promise<CveWatchStore> {
  const stored = await getStoredValue<CveWatchStore>(STORE_KEY);
  return { notified: cleanWatchStates(stored?.notified), seen: cleanWatchStates(stored?.seen) };
}

export async function saveWatchStore(store: CveWatchStore): Promise<void> {
  await saveStoredValue(STORE_KEY, store);
  window.dispatchEvent(new Event(CVE_WATCH_EVENT));
}

// Current EPSS straight from FIRST (it allows browser requests), so any watched CVE has one, not only
// the ones in the snapshot. Cached for half an hour: scores change once a day.
const EPSS_TTL_MS = 30 * 60 * 1000;
const epssCache = new Map<string, { value: number | undefined; at: number }>();

export async function fetchEpssScores(cves: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const stale: string[] = [];
  for (const cve of cves) {
    const hit = epssCache.get(cve);
    if (hit && Date.now() - hit.at < EPSS_TTL_MS) {
      if (hit.value !== undefined) result.set(cve, hit.value);
    } else stale.push(cve);
  }
  for (let i = 0; i < stale.length; i += 100) {
    const batch = stale.slice(i, i + 100);
    try {
      const res = await fetch(`https://api.first.org/data/v1/epss?cve=${batch.map(encodeURIComponent).join(',')}`);
      if (!res.ok) continue;
      const rows: any[] = (await res.json())?.data ?? [];
      const found = new Map(rows.map((r) => [String(r.cve).toUpperCase(), Number(r.epss)]));
      for (const cve of batch) {
        const value = found.get(cve);
        epssCache.set(cve, { value: value !== undefined && !isNaN(value) ? value : undefined, at: Date.now() });
        if (value !== undefined && !isNaN(value)) result.set(cve, value);
      }
    } catch {
      // Offline or rate limited: fall back to the snapshot's EPSS values
    }
  }
  return result;
}

export const isCveId = (value: string) => /^CVE-\d{4}-\d{4,}$/.test(value);

const epssHistory = new Map<string, Promise<{ date: string; epss: number }[]>>();

/** The last 30 days of EPSS scores for one CVE, oldest first (empty when FIRST has none or is unreachable) */
export function fetchEpssHistory(cve: string): Promise<{ date: string; epss: number }[]> {
  const cached = epssHistory.get(cve);
  if (cached) return cached;
  const request = fetch(`https://api.first.org/data/v1/epss?cve=${encodeURIComponent(cve)}&scope=time-series`)
    .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then(data => {
      const row = data?.data?.[0];
      if (!row) return [];
      const points = [{ date: row.date, epss: row.epss }, ...(Array.isArray(row['time-series']) ? row['time-series'] : [])]
        .map((p: any) => ({ date: String(p.date), epss: Number(p.epss) }))
        .filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && !isNaN(p.epss));
      return [...new Map(points.map(p => [p.date, p])).values()].sort((a, b) => a.date.localeCompare(b.date));
    })
    .catch(() => {
      epssHistory.delete(cve);
      return [];
    });
  epssHistory.set(cve, request);
  return request;
}
