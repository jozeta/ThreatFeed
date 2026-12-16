/**
 * Support status of OS and device lines from endoflife.date (MIT): https://endoflife.date/api/v1/products/<product>/
 */
import type { EolEntry } from '../../src/types/signals';

type Product = EolEntry['product'];
export const EOL_PRODUCTS: Product[] = ['ios', 'ipados', 'macos', 'android', 'iphone', 'ipad', 'pixel', 'samsung-mobile', 'windows', 'chrome'];
const DISPLAY: Record<Product, string> = {
  ios: 'iOS', ipados: 'iPadOS', macos: 'macOS', android: 'Android', iphone: 'iPhone', ipad: 'iPad', pixel: 'Pixel',
  'samsung-mobile': 'Samsung', windows: 'Windows', chrome: 'Chrome',
};

export const eolUrl = (product: Product) => `https://endoflife.date/api/v1/products/${product}/`;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const short = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 80;
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** The product's releases from `since` (YYYY-MM-DD) on, newest first as endoflife.date lists them; null when it isn't a product */
export function mapEolProduct(raw: unknown, product: Product, since: string): EolEntry[] | null {
  const releases = isObj(raw) && isObj(raw.result) ? raw.result.releases : undefined;
  if (!Array.isArray(releases)) return null;
  const out: EolEntry[] = [];
  const seen = new Set<string>();
  for (const r of releases) {
    if (!isObj(r) || !short(r.name) || seen.has(r.name)) continue;
    const released = day(r.releaseDate);
    if (!released || released < since) continue;
    if (r.isEol != null && typeof r.isEol !== 'boolean') continue;
    seen.add(r.name);
    const name = short(r.label) ? r.label.trim() : r.name;
    const display = DISPLAY[product];
    const label = name.toLowerCase().startsWith(display.toLowerCase()) ? name : `${display} ${name}`;
    const entry: EolEntry = { product, cycle: r.name, label, eol: r.isEol === true, maintained: r.isMaintained === true };
    const eolDate = day(r.eolFrom);
    if (eolDate) entry.eolDate = eolDate;
    out.push(entry);
  }
  return out;
}

/**
 * Every product. A product endoflife.date doesn't have (404) is skipped; one that fails otherwise keeps its
 * previous entries (`detail` says which). Throws when no product could be read.
 */
export async function fetchEol(fetchJson: (url: string) => Promise<unknown>, previous: EolEntry[], since: string): Promise<{ data: EolEntry[]; detail?: string }> {
  const results = await Promise.all(EOL_PRODUCTS.map(async product => {
    try {
      const entries = mapEolProduct(await fetchJson(eolUrl(product)), product, since);
      if (!entries) throw new Error('not a product');
      return { product, entries };
    } catch (err) {
      const error = (err instanceof Error ? err.message : String(err)).slice(0, 100);
      return error === 'HTTP 404' ? { product, missing: true } : { product, error };
    }
  }));
  const read = results.filter(r => r.entries);
  const failed = results.filter(r => r.error);
  const missing = results.filter(r => r.missing).map(r => r.product);
  if (!read.length) throw new Error(failed.length ? `every product failed (${failed[0].error})` : 'no product listed');
  const data = [...read.flatMap(r => r.entries ?? []), ...previous.filter(p => failed.some(f => f.product === p.product))];
  const notes = [
    failed.length ? `kept the previous ${failed.map(f => `${f.product} (${f.error})`).join(', ')}` : '',
    missing.length ? `not listed: ${missing.join(', ')}` : '',
  ].filter(Boolean);
  return { data, detail: notes.join('; ') || undefined };
}
