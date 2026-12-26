/**
 * Decoding data/cve-signals.json (see CveSignals in src/types/signals.ts): exploitation flags from sources besides
 * CISA KEV, Exploit-DB IDs and cvemon's trending list. The snapshot job reads its previous copy with the same
 * function, so a malformed entry is dropped on both sides instead of breaking a view or the carry-over.
 */
import type { CveSignals, ExploitedSource, ExploitedSourceId } from '../types/signals';

export const CVE_ID = /^CVE-\d{4}-\d{4,}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const EXPLOITED_SOURCES: readonly ExploitedSourceId[] = ['euvd', 'vulncheck', 'msrc', 'apple', 'chrome'];
const UPDATE_KEYS = ['euvd', 'vulncheck', 'exploitdb', 'trending'] as const;

/** `map[key]` when `key` is the map's own entry: never something inherited such as `constructor` */
export const ownEntry = <T>(map: Record<string, T> | null | undefined, key: string): T | undefined =>
  map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && !isNaN(Date.parse(v));

function parseSource(raw: unknown): ExploitedSource | null {
  if (!isObject(raw) || !EXPLOITED_SOURCES.includes(raw.source as ExploitedSourceId)) return null;
  const source: ExploitedSource = { source: raw.source as ExploitedSourceId };
  if (typeof raw.date === 'string' && DAY.test(raw.date)) source.date = raw.date;
  return source;
}

/** The file's contents with every malformed entry dropped; null when it isn't a signals file at all */
export function parseCveSignals(raw: unknown): CveSignals | null {
  if (!isObject(raw) || !isTime(raw.generatedAt)) return null;

  const updates: CveSignals['updates'] = {};
  if (isObject(raw.updates)) for (const key of UPDATE_KEYS) if (isTime(raw.updates[key])) updates[key] = raw.updates[key] as string;
  const attempts: NonNullable<CveSignals['attempts']> = {};
  if (isObject(raw.attempts)) for (const key of UPDATE_KEYS) if (isTime(raw.attempts[key])) attempts[key] = raw.attempts[key] as string;

  // Only CVE IDs pass as keys, so nothing like __proto__ gets in; no prototype, so a lookup by any other key
  // (a watched entry, a URL parameter) finds nothing instead of Object.prototype's members
  const exploited: CveSignals['exploited'] = Object.create(null);
  if (isObject(raw.exploited)) {
    for (const [cve, list] of Object.entries(raw.exploited)) {
      if (!CVE_ID.test(cve) || !Array.isArray(list)) continue;
      const sources = list.map(parseSource).filter((s): s is ExploitedSource => s !== null);
      if (sources.length) exploited[cve] = sources;
    }
  }

  const exploitDb: CveSignals['exploitDb'] = Object.create(null);
  if (isObject(raw.exploitDb)) {
    for (const [cve, ids] of Object.entries(raw.exploitDb)) {
      if (!CVE_ID.test(cve) || !Array.isArray(ids)) continue;
      const valid = ids.filter((id): id is number => Number.isSafeInteger(id) && id > 0);
      if (valid.length) exploitDb[cve] = valid;
    }
  }

  const trending = (Array.isArray(raw.trending) ? raw.trending : [])
    .filter((t): t is { cve: string; rank: number } => isObject(t) && typeof t.cve === 'string' && CVE_ID.test(t.cve) && Number.isSafeInteger(t.rank) && (t.rank as number) > 0)
    .map(t => ({ cve: t.cve, rank: t.rank }));

  const signals: CveSignals = { generatedAt: raw.generatedAt, updates, exploited, exploitDb, trending };
  if (isTime(raw.trendingAt)) signals.trendingAt = raw.trendingAt;
  if (Object.keys(attempts).length) signals.attempts = attempts;
  return signals;
}
