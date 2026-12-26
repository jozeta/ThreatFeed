/**
 * Apple security releases from SOFA (Mac Admins Open Source, Apache-2.0): https://sofafeed.macadmins.io/v2/.
 * SOFA lists iOS and iPadOS together ("iOS 27.3 and iPadOS 27.3"), so they are one 'iOS' line here.
 */
import { CVE_ID, webUrl } from '../../src/services/platforms';
import type { AppleRelease } from '../../src/types/signals';

type AppleOs = AppleRelease['os'];
const SOFA = 'https://sofafeed.macadmins.io/v2';
export const SOFA_FEEDS: { os: AppleOs; url: string }[] = [
  { os: 'macOS', url: `${SOFA}/macos_data_feed.json` },
  { os: 'iOS', url: `${SOFA}/ios_data_feed.json` },
  { os: 'Safari', url: `${SOFA}/safari_data_feed.json` },
  { os: 'tvOS', url: `${SOFA}/tvos_data_feed.json` },
  { os: 'watchOS', url: `${SOFA}/watchos_data_feed.json` },
  { os: 'visionOS', url: `${SOFA}/visionos_data_feed.json` },
];
const OS_ORDER: AppleOs[] = ['iOS', 'iPadOS', 'macOS', 'Safari', 'watchOS', 'tvOS', 'visionOS'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const short = (v: unknown, max = 120): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
/** CVE IDs from SOFA's CVEs object (keyed by CVE) or a list */
const cves = (v: unknown) => [...new Set((Array.isArray(v) ? v : isObj(v) ? Object.keys(v) : []).filter((c): c is string => typeof c === 'string' && CVE_ID.test(c)))];

function release(r: unknown, os: AppleOs): AppleRelease | null {
  if (!isObj(r) || !short(r.ProductVersion, 40) || !short(r.UpdateName)) return null;
  const date = day(r.ReleaseDate);
  if (!date) return null;
  const out: AppleRelease = { os, version: r.ProductVersion.trim(), name: r.UpdateName.trim(), date, cves: cves(r.CVEs), exploited: cves(r.ActivelyExploitedCVEs) };
  const url = webUrl(r.SecurityInfo);
  if (url) out.url = url;
  return out;
}

/** A Background Security Improvement ("26.3.1 (a)"), from the feed's BackgroundSecurityImprovements by major version */
function bsi(b: unknown, os: AppleOs): AppleRelease | null {
  if (!isObj(b) || !short(b.Version, 40)) return null;
  const date = day(b.PostingDate);
  if (!date) return null;
  const version = [b.Version, short(b.VersionExtra, 20) ? b.VersionExtra : ''].join(' ').trim();
  const out: AppleRelease = { os, version, name: `${os} ${version}`, date, cves: cves(b.CVEs), exploited: [], bsi: true };
  const url = webUrl(b.SecurityInfo);
  if (url) out.url = url;
  return out;
}

/** The releases of one SOFA feed dated `since` (YYYY-MM-DD) or later, newest first; null when it isn't a SOFA feed */
export function mapSofaFeed(raw: unknown, os: AppleOs, since: string): AppleRelease[] | null {
  if (!isObj(raw)) return null;
  const versions = Array.isArray(raw.OSVersions) ? raw.OSVersions : Array.isArray(raw.AppVersions) ? raw.AppVersions : null;
  if (!versions) return null;
  const out: AppleRelease[] = [];
  for (const v of versions) {
    if (!isObj(v) || !Array.isArray(v.SecurityReleases)) continue;
    for (const r of v.SecurityReleases) {
      const rel = release(r, os);
      if (rel) out.push(rel);
    }
  }
  if (isObj(raw.BackgroundSecurityImprovements)) {
    for (const list of Object.values(raw.BackgroundSecurityImprovements)) {
      if (!Array.isArray(list)) continue;
      for (const b of list) {
        const rel = bsi(b, os);
        if (rel) out.push(rel);
      }
    }
  }
  return mergeApple(out, since);
}

const versionParts = (v: string) => v.split(/[^\d]+/).filter(Boolean).map(Number);
function compareVersionDesc(a: string, b: string) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (y[i] ?? 0) - (x[i] ?? 0);
    if (d) return d;
  }
  return b.localeCompare(a);
}

/** Releases dated `since` or later without duplicates (OS, version, BSI), newest first */
export function mergeApple(releases: AppleRelease[], since: string): AppleRelease[] {
  const seen = new Set<string>();
  return releases
    .filter(r => r.date >= since)
    .filter(r => {
      const key = `${r.os}|${r.version}|${r.bsi ? 'bsi' : ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || OS_ORDER.indexOf(a.os) - OS_ORDER.indexOf(b.os) || compareVersionDesc(a.version, b.version));
}

/**
 * Every SOFA feed. An OS whose feed can't be read, isn't valid, or has no releases in the window while the previous
 * data had some (a renamed or emptied feed) keeps its previous releases (`detail` says which); throws when no feed
 * could be read.
 */
export async function fetchApple(fetchJson: (url: string) => Promise<unknown>, previous: AppleRelease[], since: string): Promise<{ data: AppleRelease[]; detail?: string }> {
  const results = await Promise.all(SOFA_FEEDS.map(async f => {
    try {
      const releases = mapSofaFeed(await fetchJson(f.url), f.os, since);
      if (!releases) throw new Error('not a SOFA feed');
      if (!releases.length && previous.some(p => p.os === f.os && p.date >= since)) throw new Error('no releases');
      return { os: f.os, releases };
    } catch (err) {
      return { os: f.os, error: (err instanceof Error ? err.message : String(err)).slice(0, 100) };
    }
  }));
  const failed = results.filter(r => r.error);
  if (failed.length === results.length) throw new Error(`every SOFA feed failed (${failed[0].error})`);
  const data = mergeApple([
    ...results.flatMap(r => r.releases ?? []),
    ...previous.filter(p => failed.some(f => f.os === p.os)),
  ], since);
  return { data, detail: failed.length ? `kept the previous ${failed.map(f => `${f.os} (${f.error})`).join(', ')}` : undefined };
}
