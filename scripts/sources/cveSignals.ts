/**
 * data/cve-signals.json (CveSignals in src/types/signals.ts): who besides CISA KEV says a CVE is exploited (EUVD,
 * VulnCheck KEV, Microsoft, Chrome), Exploit-DB IDs and cvemon's trending list.
 *
 * Each section has its own cadence, kept in `updates`: EUVD every 6 h (incrementally after the first full read),
 * VulnCheck KEV and Exploit-DB daily, cvemon hourly. A fetch that ran but didn't finish (EUVD's page cap) is kept in
 * `attempts` and waits out the same cadence before the next try, without counting as an update. Between refreshes, and when a fetch fails, the section is
 * carried over from the published copy. Vendor flags are re-derived from this run's Patch Tuesday data and Chrome
 * Releases articles and accumulate, since those only cover the last months.
 */
import type { CveSignals, ExploitedSourceId } from '../../src/types/signals';
import type { Article, DataSourceStatus, MsrcData } from '../../src/types';
import { parseCveSignals } from '../../src/services/cveSignals';
import { readPrevious, type PreviousRead } from '../../src/services/snapshotCarryOver';
import { pickPreviousTrends } from '../../src/services/intelligence/trends';
import { fetchEuvdExploited, type CveFlag } from './euvd';
import { fetchVulncheckKev } from './vulncheck';
import { EXPLOITDB_CSV_URL, mapExploitDb } from './exploitDb';
import { CVEMON_URL, parseCvemonRss } from './cvemon';
import { chromeExploited, msrcExploited } from './vendorExploited';

const HOUR_MS = 3600_000;
const CADENCE_HOURS = { euvd: 6, vulncheck: 24, exploitdb: 24, trending: 1 } as const;
/** Exploit-DB IDs are kept for CVEs of the last ten years plus the ones `keepExploitDb` names (KEV), not all 28 000 */
export const EXPLOITDB_YEARS = 10;

export interface CveSignalsDeps {
  now: number;
  previous: CveSignals | null;
  getJson: (url: string, headers?: Record<string, string>) => Promise<unknown>;
  getText: (url: string) => Promise<string>;
  vulncheckKey?: string;
  msrc: MsrcData | null;
  articles: Article[];
  keepExploitDb?: (cve: string) => boolean;
  report: (status: DataSourceStatus) => void;
  delayMs?: number; // between pages of one source
  euvdMaxPages?: number;
}

/** Adds flags: one entry per source and CVE, the earliest date winning (a dated entry beats an undated one) */
export function mergeFlags(into: CveSignals['exploited'], flags: CveFlag[]) {
  for (const { cve, source } of flags) {
    const list = (into[cve] ??= []);
    const existing = list.find(s => s.source === source.source);
    if (!existing) list.push({ ...source });
    else if (source.date && (!existing.date || source.date < existing.date)) existing.date = source.date;
  }
}

/** Drops every flag from one source (before a full list from it replaces them) */
function dropSource(exploited: CveSignals['exploited'], source: ExploitedSourceId) {
  for (const [cve, list] of Object.entries(exploited)) {
    const kept = list.filter(s => s.source !== source);
    if (kept.length) exploited[cve] = kept;
    else delete exploited[cve];
  }
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);
const age = (iso: string, now: number) => `${Math.max(0, Math.round((now - Date.parse(iso)) / HOUR_MS))} h ago`;

export async function buildCveSignals(d: CveSignalsDeps): Promise<CveSignals> {
  const nowIso = new Date(d.now).toISOString();
  const prev = d.previous;
  const updates: CveSignals['updates'] = { ...prev?.updates };
  const attempts: NonNullable<CveSignals['attempts']> = { ...prev?.attempts };
  const exploited: CveSignals['exploited'] = structuredClone(prev?.exploited ?? {});
  let exploitDb = prev?.exploitDb ?? {};
  let trending = prev?.trending ?? [];
  let trendingAt = prev?.trendingAt;

  /** The later of the last update and the last unfinished attempt */
  const lastTry = (key: keyof typeof CADENCE_HOURS) =>
    [updates[key], attempts[key]].filter((t): t is string => !!t).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const due = (key: keyof typeof CADENCE_HOURS) => {
    const last = lastTry(key);
    return !last || d.now - Date.parse(last) >= CADENCE_HOURS[key] * HOUR_MS - 5 * 60_000; // runs drift a few minutes
  };
  /** One section: skipped while not due, else fetched; a failure keeps what was carried over */
  const section = async (key: keyof typeof CADENCE_HOURS, id: string, label: string, hasPrevious: boolean, run: () => Promise<{ count: number; detail?: string; complete?: boolean }>) => {
    if (!due(key)) {
      const last = lastTry(key)!;
      const what = last === updates[key] ? 'last fetched' : 'last read stopped early';
      d.report({ id, label, status: 'cached', detail: `${what} ${age(last, d.now)}, refreshed every ${CADENCE_HOURS[key]} h` });
      return;
    }
    try {
      const r = await run();
      if (r.complete === false) {
        attempts[key] = nowIso;
        d.report({ id, label, status: 'failed', count: r.count, detail: r.detail });
        return;
      }
      updates[key] = nowIso;
      delete attempts[key];
      d.report({ id, label, status: 'ok', count: r.count, detail: r.detail });
    } catch (err) {
      d.report({ id, label, status: hasPrevious ? 'cached' : 'failed', detail: `${errorText(err)}${hasPrevious ? '; kept the previous data' : ''}` });
    }
  };

  const hasFlags = (source: ExploitedSourceId) => Object.values(exploited).some(l => l.some(s => s.source === source));

  await section('euvd', 'euvd', 'ENISA EUVD exploited vulnerabilities', hasFlags('euvd'), async () => {
    const last = updates.euvd;
    // Incremental after a complete read: everything updated since the day before the last one
    const since = last ? new Date(Date.parse(last) - 24 * HOUR_MS).toISOString().slice(0, 10) : undefined;
    const r = await fetchEuvdExploited(u => d.getJson(u), { since, delayMs: d.delayMs, maxPages: d.euvdMaxPages });
    if (!since && r.complete) dropSource(exploited, 'euvd');
    mergeFlags(exploited, r.entries);
    return {
      count: r.entries.length,
      complete: r.complete,
      detail: `${since ? `updated since ${since}` : 'full read'}, ${r.requests} requests${r.complete ? '' : ', stopped at the page cap'}`,
    };
  });

  if (d.vulncheckKey) {
    const key = d.vulncheckKey;
    await section('vulncheck', 'vulncheck-kev', 'VulnCheck KEV', hasFlags('vulncheck'), async () => {
      const r = await fetchVulncheckKev(key, (u, h) => d.getJson(u, h), { delayMs: d.delayMs });
      dropSource(exploited, 'vulncheck');
      mergeFlags(exploited, r.entries);
      return { count: r.entries.length, detail: `${r.requests} requests` };
    });
  }

  // Vendor flags from this run's data, on top of the carried-over ones
  mergeFlags(exploited, [...msrcExploited(d.msrc), ...chromeExploited(d.articles)]);

  const minYear = new Date(d.now).getUTCFullYear() - EXPLOITDB_YEARS;
  const keep = (cve: string) => Number(cve.slice(4, 8)) >= minYear || (d.keepExploitDb?.(cve) ?? false);
  await section('exploitdb', 'exploitdb', 'Exploit-DB index', Object.keys(exploitDb).length > 0, async () => {
    const map = mapExploitDb(await d.getText(EXPLOITDB_CSV_URL), keep);
    if (!Object.keys(map).length) throw new Error('no CVEs in the Exploit-DB index');
    exploitDb = map;
    return { count: Object.keys(map).length, detail: `CVEs since ${minYear} and KEV` };
  });

  await section('trending', 'cvemon', 'Intruder cvemon trending CVEs', trending.length > 0, async () => {
    const r = parseCvemonRss(await d.getText(CVEMON_URL));
    if (!r.trending.length) throw new Error('empty trending list');
    trending = r.trending;
    trendingAt = r.trendingAt;
    return { count: r.trending.length };
  });

  const out: CveSignals = { generatedAt: nowIso, updates, exploited, exploitDb, trending };
  if (trendingAt) out.trendingAt = trendingAt;
  if (Object.keys(attempts).length) out.attempts = attempts;
  return out;
}

// ---------- The snapshot job's entry point ----------

const USER_AGENT = 'ThreatFeed snapshot bot (+https://github.com/jozeta/ThreatFeed)';

async function httpGet(url: string, accept: string, headers: Record<string, string> = {}, timeoutMs = 60_000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': USER_AGENT, Accept: accept, ...headers } });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

const getJson = async (url: string, headers?: Record<string, string>) => {
  const text = await httpGet(url, 'application/json', headers);
  if (/^\s*</.test(text)) throw new Error('got HTML instead of JSON');
  return JSON.parse(text) as unknown;
};

/**
 * What to build on: the newer of the workflow's cached copy (`cachedText`, the file's text or null) and the published
 * one. `write` is false when neither could be read and the published one may exist (not a 404), so a bad read never
 * replaces the accumulated vendor flags with a fresh, truncated file.
 */
export function previousCveSignals(cachedText: string | null, published: PreviousRead<CveSignals>) {
  let cached: CveSignals | null = null;
  try {
    cached = cachedText === null ? null : parseCveSignals(JSON.parse(cachedText));
  } catch {
    cached = null; // a broken cache counts as none
  }
  return pickPreviousTrends(cached, published);
}

/**
 * Reads the published cve-signals.json (`previousUrl`) and the workflow's cached copy (`cachedText`), refreshes the
 * sections that are due and returns the file's JSON, or null when neither copy could be read and the published one
 * exists: the file is then not written and the deploy workflow restores it (or stops), so a bad read never drops
 * the carried-over flags.
 */
export async function runCveSignals(o: {
  previousUrl: string | undefined;
  cachedText?: string | null;
  msrc: MsrcData | null;
  articles: Article[];
  kevCves: Iterable<string>;
  report: (status: DataSourceStatus) => void;
  vulncheckKey?: string;
}): Promise<{ json: string | null; signals: CveSignals | null }> {
  const published = await readPrevious(u => getJson(u), o.previousUrl, parseCveSignals);
  const previous = previousCveSignals(o.cachedText ?? null, published);
  if (!previous.write) {
    o.report({ id: 'cve-signals', label: 'CVE signals (EUVD, VulnCheck, Exploit-DB, cvemon)', status: 'failed', detail: `previous file unreadable (${published.error}), not written` });
    return { json: null, signals: null };
  }
  if (published.error) console.log(`  cve-signals: published copy unreadable (${published.error}), building on the Action cache`);
  const kev = new Set(o.kevCves);
  const signals = await buildCveSignals({
    now: Date.now(),
    previous: previous.base,
    getJson,
    getText: url => httpGet(url, url === CVEMON_URL ? 'application/rss+xml, application/xml' : 'text/csv, text/plain', {}, 180_000),
    vulncheckKey: o.vulncheckKey || undefined,
    msrc: o.msrc,
    articles: o.articles,
    keepExploitDb: cve => kev.has(cve),
    report: o.report,
  });
  return { json: JSON.stringify(signals), signals };
}
