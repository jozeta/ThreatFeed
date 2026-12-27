/** Decoding data/threat.json, the threat level the snapshot job computes (ThreatData in src/types). */
import type { ThreatData, ThreatLevelId, ZeroDayPlatform } from '../types';
import { CVE_ID } from './cveSignals';

const LEVELS: readonly ThreatLevelId[] = ['green', 'yellow', 'orange', 'red'];
const PLATFORMS: readonly ZeroDayPlatform[] = ['apple', 'android', 'chrome', 'microsoft'];
const MAX_ZERO_DAYS = 50;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** The file's contents, malformed zero-day entries dropped and at most 50 kept; null when it isn't a threat file */
export function parseThreatData(raw: unknown): ThreatData | null {
  if (!isObject(raw)) return null;
  const { version, generatedAt, level, kev7d, zeroDays7d, recentZeroDays } = raw;
  if (version !== 1 || typeof generatedAt !== 'string' || !ISO_TIME.test(generatedAt) || isNaN(Date.parse(generatedAt))) return null;
  if (!LEVELS.includes(level as ThreatLevelId) || !isCount(kev7d) || !isCount(zeroDays7d) || !Array.isArray(recentZeroDays)) return null;

  const entries: ThreatData['recentZeroDays'] = [];
  for (const e of recentZeroDays) {
    if (entries.length === MAX_ZERO_DAYS) break;
    if (!isObject(e) || typeof e.cve !== 'string' || !CVE_ID.test(e.cve)) continue;
    if (!PLATFORMS.includes(e.platform as ZeroDayPlatform) || typeof e.date !== 'string' || !DAY.test(e.date)) continue;
    entries.push({ cve: e.cve, platform: e.platform as ZeroDayPlatform, date: e.date });
  }
  return { version: 1, generatedAt, level: level as ThreatLevelId, kev7d, zeroDays7d, recentZeroDays: entries };
}
