/**
 * View models for the Apple and Android patch views (Vulnerabilities → Apple, Android): Apple releases grouped into
 * patch days, Android bulletins summarised per month. "Exploited" keeps its source: Apple's own flag versus a listing
 * in the CISA KEV catalog; the Android data has no exploitation flag, so there it is KEV only.
 */
import type { AndroidBulletin, AndroidCve, AppleRelease } from '../types/signals';
import { compareAppleVersions } from './deviceCheck';

export const APPLE_OS_ORDER: AppleRelease['os'][] = ['iOS', 'iPadOS', 'macOS', 'Safari', 'tvOS', 'watchOS', 'visionOS'];

export interface ApplePatchDay {
  date: string; // YYYY-MM-DD
  releases: AppleRelease[]; // by OS, then newest version first
  cves: number; // distinct CVEs fixed that day
  exploited: string[]; // CVEs Apple says may have been exploited
  kev: string[]; // CVEs in the CISA KEV catalog
}

const osRank = (os: AppleRelease['os']) => APPLE_OS_ORDER.indexOf(os);

/** The operating systems the releases cover, in a fixed order */
export function appleOsOptions(releases: AppleRelease[]): AppleRelease['os'][] {
  const present = new Set(releases.map(r => r.os));
  return APPLE_OS_ORDER.filter(os => present.has(os));
}

export function applePatchDays(releases: AppleRelease[], kevIds: ReadonlySet<string>, os?: AppleRelease['os']): ApplePatchDay[] {
  const byDate = new Map<string, AppleRelease[]>();
  for (const r of releases) {
    if (os && r.os !== os) continue;
    const list = byDate.get(r.date);
    if (list) list.push(r);
    else byDate.set(r.date, [r]);
  }
  return [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => {
      const sorted = [...list].sort((a, b) => osRank(a.os) - osRank(b.os) || compareAppleVersions(b.version, a.version));
      const cves = new Set<string>();
      const exploited = new Set<string>();
      const kev = new Set<string>();
      for (const r of sorted) {
        for (const c of r.exploited) exploited.add(c);
        for (const c of [...r.cves, ...r.exploited]) {
          cves.add(c);
          if (kevIds.has(c)) kev.add(c);
        }
      }
      return { date, releases: sorted, cves: cves.size, exploited: [...exploited], kev: [...kev] };
    });
}

export const ANDROID_SEVERITY_ORDER = ['Critical', 'High', 'Moderate', 'Low'];
/** Below this many CVEs a month is probably not the whole story (see `partial`) */
export const ANDROID_PARTIAL_BELOW = 40;

export interface AndroidMonthSummary {
  total: number;
  asb: number; // from the Android Security Bulletin
  pixel: number; // from the Pixel Update Bulletin
  bySeverity: [string, number][];
  byType: [string, number][];
  byComponent: [string, number][];
  critical: AndroidCve[];
  kev: AndroidCve[]; // in the CISA KEV catalog
  partial: boolean; // few CVEs: Google now lists only high-risk issues in the monthly bulletin
  patchLevels: string[]; // the patch levels the month's fixes need, oldest first
}

function counts(cves: AndroidCve[], key: (c: AndroidCve) => string, order?: string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const c of cves) m.set(key(c), (m.get(key(c)) ?? 0) + 1);
  const rank = (k: string) => (order && order.includes(k) ? order.indexOf(k) : Infinity);
  return [...m.entries()].sort((a, b) =>
    order ? rank(a[0]) - rank(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0]) : b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Distinct CVEs in a month (one listed by both the ASB and the Pixel bulletin counts once), for the month picker */
export function androidMonthCveCount(bulletin: AndroidBulletin): number {
  return new Set(bulletin.cves.map(c => c.id)).size;
}

export function androidMonthSummary(bulletin: AndroidBulletin, kevIds: ReadonlySet<string>): AndroidMonthSummary {
  // A CVE listed in both the ASB and the Pixel bulletin counts once, as the ASB's
  const byId = new Map<string, AndroidCve>();
  for (const c of bulletin.cves) {
    const prev = byId.get(c.id);
    if (!prev || (prev.pixel && !c.pixel)) byId.set(c.id, c);
  }
  const cves = [...byId.values()];
  const pixel = cves.filter(c => c.pixel).length;
  return {
    total: cves.length,
    asb: cves.length - pixel,
    pixel,
    bySeverity: counts(cves, c => c.severity ?? 'Not rated', ANDROID_SEVERITY_ORDER),
    byType: counts(cves, c => c.type ?? 'Not stated'),
    byComponent: counts(cves, c => c.component ?? 'Not stated'),
    critical: cves.filter(c => c.severity === 'Critical'),
    kev: cves.filter(c => kevIds.has(c.id)),
    partial: cves.length < ANDROID_PARTIAL_BELOW,
    patchLevels: [...new Set(cves.map(c => c.spl))].sort(),
  };
}
