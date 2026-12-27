/**
 * "Is my device patched?": compares an Apple OS version or an Android security patch level with the releases in
 * data/platforms.json. Runs in the browser only; nothing about the device leaves it.
 */
import type { MyDevice } from '../types';
import type { AndroidBulletin, AndroidCve, AppleRelease } from '../types/signals';

export type DevicePlatform = MyDevice['platform'];

export const PLATFORM_LABEL: Record<DevicePlatform, string> = { ios: 'iPhone / iPad', macos: 'Mac', android: 'Android' };
const APPLE_OS: Record<'ios' | 'macos', AppleRelease['os'][]> = { ios: ['iOS', 'iPadOS'], macos: ['macOS'] };

// ---- Apple versions ----

export interface AppleVersion {
  parts: number[]; // 26.3.1 → [26, 3, 1]
  bsi: string; // a Background Security Improvement's letter ("26.3.1 (a)" → "a"), '' for a full release
}

/** "26.7.2", "iOS 27", "26.3.1 (a)"; null when it isn't a version */
export function parseAppleVersion(input: string): AppleVersion | null {
  const m = /^(?:[a-z]+\s+)?(\d{1,3}(?:\.\d{1,4}){0,3})(?:\s*\(([a-z])\))?$/i.exec(input.trim());
  if (!m) return null;
  return { parts: m[1].split('.').map(Number), bsi: (m[2] ?? '').toLowerCase() };
}

function compareParsed(a: AppleVersion, b: AppleVersion): number {
  for (let i = 0; i < 4; i++) {
    const d = (a.parts[i] ?? 0) - (b.parts[i] ?? 0);
    if (d) return d;
  }
  // A BSI comes after its base version: '' < 'a' < 'b'
  return a.bsi === b.bsi ? 0 : a.bsi < b.bsi ? -1 : 1;
}

/** Negative when a is older than b; unreadable versions sort first */
export function compareAppleVersions(a: string, b: string): number {
  const pa = parseAppleVersion(a);
  const pb = parseAppleVersion(b);
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0;
  return compareParsed(pa, pb);
}

/** A CVE the device is missing that is exploited, and the first release that fixes it */
export interface MissingExploited {
  cve: string;
  fixedIn: string; // version
  apple: boolean; // Apple says it may have been exploited
  kev: boolean; // in the CISA KEV catalog
}

export interface AppleCheck {
  // unknown-line: no releases for that major version in the data; no-data: none for the OS at all
  status: 'invalid' | 'up-to-date' | 'behind' | 'unknown-line' | 'no-data';
  missing: AppleRelease[]; // releases of the same major version after the device's, oldest first
  exploited: MissingExploited[];
  totalCves: number; // distinct CVEs fixed in `missing`
  latestInLine?: AppleRelease; // the update that fixes everything in `missing`
  newerMajor?: AppleRelease; // the newest release of a newer major version, when there is one
}

export function checkApple(releases: AppleRelease[], platform: 'ios' | 'macos', version: string, kevIds: ReadonlySet<string>): AppleCheck {
  const empty: AppleCheck = { status: 'invalid', missing: [], exploited: [], totalCves: 0 };
  const mine = parseAppleVersion(version);
  if (!mine) return empty;
  const oses = APPLE_OS[platform];
  const seen = new Set<string>();
  const parsed = releases
    .filter(r => oses.includes(r.os))
    .map(r => ({ r, v: parseAppleVersion(r.version) }))
    .filter((x): x is { r: AppleRelease; v: AppleVersion } => {
      // iOS and iPadOS share version numbers: one release per version
      if (!x.v || seen.has(x.r.version)) return false;
      seen.add(x.r.version);
      return true;
    })
    .sort((a, b) => compareParsed(a.v, b.v));
  if (!parsed.length) return { ...empty, status: 'no-data' };

  const major = mine.parts[0];
  const line = parsed.filter(x => x.v.parts[0] === major);
  const newest = parsed[parsed.length - 1];
  const newerMajor = newest.v.parts[0] > major ? newest.r : undefined;
  if (!line.length) {
    return { ...empty, status: compareParsed(mine, newest.v) >= 0 ? 'up-to-date' : 'unknown-line', newerMajor };
  }

  const missing = line.filter(x => compareParsed(x.v, mine) > 0).map(x => x.r);
  const exploited: MissingExploited[] = [];
  const all = new Set<string>();
  for (const r of missing) {
    const flagged = new Set(r.exploited);
    for (const cve of r.cves) {
      if (all.has(cve)) continue;
      all.add(cve);
      if (flagged.has(cve) || kevIds.has(cve)) exploited.push({ cve, fixedIn: r.version, apple: flagged.has(cve), kev: kevIds.has(cve) });
    }
    // Apple sometimes flags a CVE it doesn't list among the release's fixes
    for (const cve of r.exploited) {
      if (all.has(cve)) continue;
      all.add(cve);
      exploited.push({ cve, fixedIn: r.version, apple: true, kev: kevIds.has(cve) });
    }
  }
  return {
    status: missing.length ? 'behind' : 'up-to-date',
    missing,
    exploited,
    totalCves: all.size,
    latestInLine: line[line.length - 1].r,
    newerMajor,
  };
}

// ---- Android security patch levels ----

/** "2026-10-05", or "2026-10" read as the first of the month; null when it isn't a date */
export function parseSpl(input: string): string | null {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(input.trim());
  if (!m) return null;
  const [, y, mo, d = '01'] = m;
  const date = new Date(`${y}-${mo}-${d}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getUTCMonth() + 1 !== Number(mo) || date.getUTCDate() !== Number(d)) return null;
  return `${y}-${mo}-${d}`;
}

export interface AndroidCheck {
  status: 'invalid' | 'up-to-date' | 'behind';
  missing: { bulletin: AndroidBulletin; cves: AndroidCve[] }[]; // months with fixes after the patch level, newest first
  exploited: AndroidCve[]; // in the CISA KEV catalog (the bulletins' own data has no exploitation flag)
  critical: AndroidCve[];
  totalCves: number;
  latestSpl?: string; // the newest patch level in the data
}

const SEVERITY_RANK = ['Critical', 'High', 'Moderate', 'Low'];
const severityRank = (s?: string) => (s && SEVERITY_RANK.includes(s) ? SEVERITY_RANK.indexOf(s) : SEVERITY_RANK.length);

/** `a` fixes the CVE first: the earlier patch level, the ASB over the Pixel bulletin on a tie */
const fixesFirst = (a: AndroidCve, b: AndroidCve) => a.spl < b.spl || (a.spl === b.spl && !a.pixel && !!b.pixel);

/**
 * `pixel`: include the Pixel Update Bulletin's fixes, which other phones don't get.
 * A CVE can be listed in more than one bulletin (again in a later month, or in both the ASB and the Pixel bulletin):
 * it counts once, at the earliest patch level that fixes it, with the highest severity any listing gives it.
 */
export function checkAndroid(bulletins: AndroidBulletin[], spl: string, kevIds: ReadonlySet<string>, pixel: boolean): AndroidCheck {
  const level = parseSpl(spl);
  if (!level) return { status: 'invalid', missing: [], exploited: [], critical: [], totalCves: 0 };
  const sorted = [...bulletins].sort((a, b) => b.month.localeCompare(a.month));
  let latestSpl: string | undefined;
  const first = new Map<string, { cve: AndroidCve; severity?: string }>();
  for (const bulletin of sorted) {
    for (const c of bulletin.cves) {
      if (!pixel && c.pixel) continue;
      if (!latestSpl || c.spl > latestSpl) latestSpl = c.spl;
      const prev = first.get(c.id);
      const severity = prev && severityRank(prev.severity) <= severityRank(c.severity) ? prev.severity : c.severity;
      first.set(c.id, !prev || fixesFirst(c, prev.cve) ? { cve: c, severity } : { ...prev, severity });
    }
  }
  // The listing that counts for each missing CVE → what to show for it
  const counted = new Map<AndroidCve, AndroidCve>();
  for (const { cve, severity } of first.values()) {
    if (cve.spl > level) counted.set(cve, severity === cve.severity ? cve : { ...cve, severity });
  }
  const missing: AndroidCheck['missing'] = [];
  for (const bulletin of sorted) {
    const cves = bulletin.cves.flatMap(c => counted.get(c) ?? []);
    if (cves.length) missing.push({ bulletin, cves });
  }
  const flat = missing.flatMap(m => m.cves);
  return {
    status: flat.length ? 'behind' : 'up-to-date',
    missing,
    exploited: flat.filter(c => kevIds.has(c.id)),
    critical: flat.filter(c => c.severity === 'Critical'),
    totalCves: flat.length,
    latestSpl,
  };
}

/** A Pixel gets the Pixel Update Bulletin's fixes as well; read from the name the user gave the device */
export const isPixelLabel = (label: string) => /\bpixel\b/i.test(label);

// ---- Saved devices (settings) ----

export const MAX_DEVICES = 10;
const MAX_LABEL = 60;
const MAX_ID = 64;
const PLATFORMS: ReadonlySet<string> = new Set<DevicePlatform>(['ios', 'macos', 'android']);

/** The version as stored: the cleaned input, or null when it doesn't read for the platform */
export function normalizeDeviceVersion(platform: DevicePlatform, version: string): string | null {
  const v = version.trim();
  if (platform === 'android') return parseSpl(v);
  return v.length <= 32 && parseAppleVersion(v) ? v : null;
}

/** A stored, imported or restored `myDevices` value (untrusted): valid devices with unique ids, at most 10 */
export function cleanMyDevices(raw: unknown): MyDevice[] {
  if (!Array.isArray(raw)) return [];
  const out: MyDevice[] = [];
  const ids = new Set<string>();
  for (const d of raw) {
    if (out.length >= MAX_DEVICES) break;
    if (!d || typeof d !== 'object') continue;
    const { id, platform, label, version } = d as Record<string, unknown>;
    if (typeof id !== 'string' || !id || id.length > MAX_ID || ids.has(id)) continue;
    if (typeof platform !== 'string' || !PLATFORMS.has(platform) || typeof version !== 'string') continue;
    const p = platform as DevicePlatform;
    const v = normalizeDeviceVersion(p, version);
    if (!v) continue;
    const name = typeof label === 'string' ? label.trim().slice(0, MAX_LABEL) : '';
    ids.add(id);
    out.push({ id, platform: p, label: name || PLATFORM_LABEL[p], version: v });
  }
  return out;
}
