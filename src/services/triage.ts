import { CVE_ID } from './cveSignals';

/** Per-CVE triage status the user sets; stored in settings, carried by backups and Gist sync */
export type TriageStatus = 'not-affected' | 'investigating' | 'patched' | 'exploited';

/** One CVE's triage; `cleared` is a tombstone so a cleared status also clears on other devices */
export interface CveTriage {
  status: TriageStatus | 'cleared';
  note?: string;
  updatedAt: string; // ISO time
}

export const TRIAGE_LABELS: Record<TriageStatus, string> = {
  'not-affected': 'Not affected',
  investigating: 'Investigating',
  patched: 'Patched',
  exploited: 'Exploited here',
};

export const MAX_TRIAGE = 5000;
export const MAX_TRIAGE_NOTE = 280;
export const TRIAGE_TOMBSTONE_DAYS = 90;

const STATUSES: ReadonlySet<string> = new Set(['not-affected', 'investigating', 'patched', 'exploited', 'cleared']);
const DAY_MS = 86_400_000;
const FUTURE_SLACK_MS = DAY_MS;

const own = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function cleanEntry(raw: unknown, now: number): CveTriage | null {
  if (!isRecord(raw)) return null;
  const status = own(raw, 'status') ? raw.status : undefined;
  const updatedAt = own(raw, 'updatedAt') ? raw.updatedAt : undefined;
  if (typeof status !== 'string' || !STATUSES.has(status)) return null;
  if (typeof updatedAt !== 'string') return null;
  const t = Date.parse(updatedAt);
  if (!Number.isFinite(t) || t > now + FUTURE_SLACK_MS) return null;
  if (status === 'cleared' && t < now - TRIAGE_TOMBSTONE_DAYS * DAY_MS) return null;
  const entry: CveTriage = { status: status as CveTriage['status'], updatedAt };
  const note = own(raw, 'note') && typeof raw.note === 'string' ? raw.note.trim().slice(0, MAX_TRIAGE_NOTE) : '';
  if (note) entry.note = note;
  return entry;
}

/** A null-prototype map turned into a plain object with data properties only (no __proto__ setter involved) */
const toPlain = (map: Record<string, CveTriage>): Record<string, CveTriage> => Object.fromEntries(Object.entries(map));

/**
 * Validates triage from saved settings, a backup or a Gist (all untrusted): valid CVE keys (upper-cased), known status,
 * a parseable time at most 24 h ahead, note trimmed to 280 characters, tombstones older than 90 days dropped, and only
 * the 5000 most recent entries kept.
 */
export function cleanCveTriage(raw: unknown, now: number): Record<string, CveTriage> {
  if (!isRecord(raw)) return {};
  const out: Record<string, CveTriage> = Object.create(null);
  for (const key of Object.keys(raw)) {
    const id = key.trim().toUpperCase();
    if (!CVE_ID.test(id)) continue;
    const entry = cleanEntry(raw[key], now);
    if (!entry) continue;
    const prev = out[id];
    if (!prev || Date.parse(entry.updatedAt) > Date.parse(prev.updatedAt)) out[id] = entry;
  }
  const entries = Object.entries(out);
  if (entries.length <= MAX_TRIAGE) return toPlain(out);
  entries.sort((a, b) => Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt));
  return Object.fromEntries(entries.slice(0, MAX_TRIAGE));
}

/** Per CVE the newest updatedAt wins; a tie goes to remote. Both sides are expected to be cleaned already */
export function mergeCveTriage(local: Record<string, CveTriage>, remote: Record<string, CveTriage>): Record<string, CveTriage> {
  const out: Record<string, CveTriage> = Object.create(null);
  for (const key of Object.keys(local)) out[key] = local[key];
  for (const key of Object.keys(remote)) {
    const mine = out[key];
    if (!mine || Date.parse(remote[key].updatedAt) >= Date.parse(mine.updatedAt)) out[key] = remote[key];
  }
  return toPlain(out);
}

/** The CVE's triage, or undefined when it has none or it was cleared */
export function activeTriage(map: Record<string, CveTriage>, cve: string): CveTriage | undefined {
  const id = cve.trim().toUpperCase();
  if (!own(map, id)) return undefined;
  const entry = map[id];
  return entry && entry.status !== 'cleared' ? entry : undefined;
}
