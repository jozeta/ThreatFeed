/**
 * Android Security Bulletin and Pixel Update Bulletin CVEs from OSV's Android data (CC-BY 4.0):
 * https://osv-vulnerabilities.storage.googleapis.com/Android/all.zip, one JSON record per ASB-/PUB- ID.
 */
import { unzipSync } from 'fflate';
import { CVE_ID } from '../../src/services/platforms';
import type { AndroidBulletin, AndroidCve } from '../../src/types/signals';

export const OSV_ANDROID_URL = 'https://osv-vulnerabilities.storage.googleapis.com/Android/all.zip';
const MAX_ZIP_BYTES = 100 * 1024 * 1024;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SEVERITY_RANK: Record<string, number> = { Critical: 0, High: 1, Moderate: 2, Low: 3 };
const TYPES = new Set(['EoP', 'RCE', 'ID', 'DoS']);

/** The bulletin page of a month (YYYY-MM): from 2026 the pages sit in yearly folders */
export function bulletinUrl(month: string, pixel: boolean): string {
  const base = `https://source.android.com/docs/security/bulletin/${pixel ? 'pixel/' : ''}`;
  return month >= '2026' ? `${base}${month.slice(0, 4)}/${month}-01` : `${base}${month}-01`;
}

/** The bulletin's component heading, as near as the record says (OSV has no component field) */
function component(pkg: string, versions: string[], aliases: string[]): string | undefined {
  if (pkg === ':linux_kernel:') return 'Kernel';
  const vendorKernel = pkg.match(/^:linux_kernel:(\w[\w ]{0,30})$/);
  if (vendorKernel) return `${vendorKernel[1]} components`;
  if (pkg.startsWith('platform/frameworks/')) return 'Framework';
  if (/qcom|qualcomm/i.test(pkg)) return 'Qualcomm components';
  if (pkg.startsWith('platform/')) return 'System';
  if (versions.includes('Pixel-family specific')) return 'Pixel';
  if (versions.includes('Kernel')) return 'Kernel';
  if (aliases.some(a => /^(m-\s*)?(ALPS|MOLY|AUTO|DTV)/i.test(a))) return 'MediaTek components';
  if (aliases.some(a => a.startsWith('U-'))) return 'Unisoc components';
  return undefined;
}

/** The CVEs of one OSV Android record (one per CVE alias); empty when it has no CVE or no patch level */
export function osvToCves(raw: unknown): AndroidCve[] {
  if (!isObj(raw) || typeof raw.id !== 'string' || !Array.isArray(raw.affected)) return [];
  const aliases = Array.isArray(raw.aliases) ? raw.aliases.filter((a): a is string => typeof a === 'string') : [];
  const ids = [...new Set([raw.id, ...aliases].filter(a => CVE_ID.test(a)))];
  if (!ids.length) return [];
  let spl = '';
  let severity: string | undefined;
  let type: string | undefined;
  let comp: string | undefined;
  for (const a of raw.affected) {
    if (!isObj(a)) continue;
    const es = isObj(a.ecosystem_specific) ? a.ecosystem_specific : {};
    if (typeof es.spl === 'string' && DAY.test(es.spl) && (!spl || es.spl < spl)) spl = es.spl;
    if (typeof es.severity === 'string' && es.severity in SEVERITY_RANK && (!severity || SEVERITY_RANK[es.severity] < SEVERITY_RANK[severity])) severity = es.severity;
    if (!type && Array.isArray(es.types)) type = es.types.find((t): t is string => typeof t === 'string' && TYPES.has(t));
    if (!comp) {
      const pkg = isObj(a.package) && typeof a.package.name === 'string' ? a.package.name : '';
      const versions = Array.isArray(a.versions) ? a.versions.filter((v): v is string => typeof v === 'string') : [];
      comp = component(pkg, versions, aliases);
    }
  }
  if (!spl) return [];
  const pixel = raw.id.startsWith('PUB-');
  return ids.map(id => {
    const cve: AndroidCve = { id, spl };
    if (severity) cve.severity = severity;
    if (comp) cve.component = comp;
    if (type) cve.type = type;
    if (pixel) cve.pixel = true;
    return cve;
  });
}

const rank = (c: AndroidCve) => SEVERITY_RANK[c.severity ?? ''] ?? 9;

/** CVEs grouped into monthly bulletins by patch level, months `sinceMonth` (YYYY-MM) or later, newest first */
export function groupBulletins(cves: AndroidCve[], sinceMonth: string): AndroidBulletin[] {
  const months = new Map<string, Map<string, AndroidCve>>();
  for (const c of cves) {
    const month = c.spl.slice(0, 7);
    if (month < sinceMonth) continue;
    const list = months.get(month) ?? new Map<string, AndroidCve>();
    const key = `${c.id}|${c.pixel ? 'p' : ''}`;
    if (!list.has(key)) list.set(key, c);
    months.set(month, list);
  }
  return [...months.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, list]) => {
      const sorted = [...list.values()].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id, 'en', { numeric: true }));
      const bulletin: AndroidBulletin = { month, url: bulletinUrl(month, false), cves: sorted };
      if (sorted.some(c => c.pixel)) bulletin.pixelUrl = bulletinUrl(month, true);
      return bulletin;
    });
}

/** The JSON records of OSV's all.zip; `broken` counts entries that weren't valid JSON */
export function readOsvZip(zip: Uint8Array): { records: unknown[]; broken: number } {
  const files = unzipSync(zip, { filter: f => f.name.endsWith('.json') && f.originalSize < 1024 * 1024 });
  const decoder = new TextDecoder();
  const records: unknown[] = [];
  let broken = 0;
  for (const data of Object.values(files)) {
    try {
      records.push(JSON.parse(decoder.decode(data)));
    } catch {
      broken++;
    }
  }
  return { records, broken };
}

export type FetchZip = (url: string, ifModifiedSince?: string) => Promise<{ status: number; body?: Uint8Array }>;

/**
 * The bulletins from OSV's archive. With previous data it asks If-Modified-Since the last fetch and keeps the
 * previous bulletins on a 304. Throws on a failed download or an archive that yields no bulletin.
 */
export async function fetchAndroid(fetchZip: FetchZip, previous: AndroidBulletin[], previousAt: string | undefined, sinceMonth: string): Promise<{ data: AndroidBulletin[]; detail?: string }> {
  const since = previous.length && previousAt && !Number.isNaN(Date.parse(previousAt)) ? new Date(previousAt).toUTCString() : undefined;
  const res = await fetchZip(OSV_ANDROID_URL, since);
  if (res.status === 304 && since) return { data: previous.filter(b => b.month >= sinceMonth), detail: 'not modified since the last fetch' };
  if (res.status !== 200 || !res.body) throw new Error(`HTTP ${res.status}`);
  if (res.body.length > MAX_ZIP_BYTES) throw new Error('archive too large');
  const { records, broken } = readOsvZip(res.body);
  const data = groupBulletins(records.flatMap(osvToCves), sinceMonth);
  if (!data.length) throw new Error(`no bulletins in the archive (${records.length} records)`);
  return { data, detail: broken ? `${broken} unreadable records skipped` : undefined };
}
