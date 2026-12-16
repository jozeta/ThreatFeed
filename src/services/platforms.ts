/**
 * data/platforms.json (Apple releases from SOFA, Android bulletins from OSV, end-of-support from endoflife.date):
 * validation of the file as the client loads it. The snapshot job reads its previous published copy through the
 * same parser. Malformed entries are dropped one by one; the file is rejected only when it isn't one at all.
 */
import type { AndroidBulletin, AndroidCve, AppleRelease, EolEntry, PlatformData } from '../types/signals';

const APPLE_OS: ReadonlySet<string> = new Set<AppleRelease['os']>(['macOS', 'iOS', 'iPadOS', 'Safari', 'tvOS', 'watchOS', 'visionOS']);
const EOL_PRODUCTS: ReadonlySet<string> = new Set<EolEntry['product']>(['ios', 'ipados', 'macos', 'android', 'iphone', 'ipad', 'pixel', 'samsung-mobile', 'windows', 'chrome']);
const SECTIONS = ['apple', 'android', 'eol'] as const;

export const CVE_ID = /^CVE-\d{4}-\d{4,}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_TEXT = 200;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT;
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v));

/** An http(s) link, or undefined */
export function webUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 500) return undefined;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const cveList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string' && CVE_ID.test(c)) : []);

function appleRelease(raw: unknown): AppleRelease | null {
  if (!isObj(raw) || typeof raw.os !== 'string' || !APPLE_OS.has(raw.os) || !text(raw.version) || !text(raw.name) || !isDay(raw.date)) return null;
  const out: AppleRelease = { os: raw.os as AppleRelease['os'], version: raw.version, name: raw.name, date: raw.date, cves: cveList(raw.cves), exploited: cveList(raw.exploited) };
  const url = webUrl(raw.url);
  if (url) out.url = url;
  if (raw.bsi === true) out.bsi = true;
  return out;
}

function androidCve(raw: unknown): AndroidCve | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !CVE_ID.test(raw.id) || !isDay(raw.spl)) return null;
  const out: AndroidCve = { id: raw.id, spl: raw.spl };
  if (text(raw.severity)) out.severity = raw.severity;
  if (text(raw.component)) out.component = raw.component;
  if (text(raw.type)) out.type = raw.type;
  if (raw.pixel === true) out.pixel = true;
  return out;
}

function androidBulletin(raw: unknown): AndroidBulletin | null {
  if (!isObj(raw) || typeof raw.month !== 'string' || !MONTH.test(raw.month)) return null;
  const url = webUrl(raw.url);
  if (!url) return null;
  const out: AndroidBulletin = { month: raw.month, url, cves: Array.isArray(raw.cves) ? raw.cves.map(androidCve).filter((c): c is AndroidCve => c !== null) : [] };
  const pixelUrl = webUrl(raw.pixelUrl);
  if (pixelUrl) out.pixelUrl = pixelUrl;
  return out;
}

function eolEntry(raw: unknown): EolEntry | null {
  if (!isObj(raw) || typeof raw.product !== 'string' || !EOL_PRODUCTS.has(raw.product) || !text(raw.cycle) || !text(raw.label)) return null;
  if (typeof raw.eol !== 'boolean' || typeof raw.maintained !== 'boolean') return null;
  const out: EolEntry = { product: raw.product as EolEntry['product'], cycle: raw.cycle, label: raw.label, eol: raw.eol, maintained: raw.maintained };
  if (isDay(raw.eolDate)) out.eolDate = raw.eolDate;
  return out;
}

const list = <T>(v: unknown, map: (raw: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(map).filter((x): x is T => x !== null) : []);

export function parsePlatformData(raw: unknown): PlatformData | null {
  if (!isObj(raw) || typeof raw.generatedAt !== 'string' || Number.isNaN(Date.parse(raw.generatedAt))) return null;
  const updates: PlatformData['updates'] = {};
  if (isObj(raw.updates)) {
    for (const s of SECTIONS) {
      const at = raw.updates[s];
      if (typeof at === 'string' && !Number.isNaN(Date.parse(at))) updates[s] = at;
    }
  }
  return {
    generatedAt: raw.generatedAt,
    updates,
    apple: list(raw.apple, appleRelease),
    android: list(raw.android, androidBulletin),
    eol: list(raw.eol, eolEntry),
  };
}
