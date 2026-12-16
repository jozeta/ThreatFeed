/**
 * ENISA's EU Vulnerability Database (EUVD): the vulnerabilities it lists as exploited, with the day it says the
 * exploitation started. Its search API returns 100 entries a request; the first run reads them all (about 20
 * requests), later runs only the entries updated since the last fetch.
 */
import type { ExploitedSource } from '../../src/types/signals';
import { CVE_ID } from '../../src/services/cveSignals';

const SEARCH_URL = 'https://euvdservices.enisa.europa.eu/api/search';
const PAGE_SIZE = 100;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 15, 2026, 12:00:00 AM" (EUVD's format) or an ISO date → YYYY-MM-DD */
export function euvdDay(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  if (iso) return iso[1];
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(value);
  const month = m ? MONTHS.indexOf(m[1]) : -1;
  return m && month >= 0 ? `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : undefined;
}

export interface CveFlag { cve: string; source: ExploitedSource }

/** One flag per CVE alias of each EUVD entry (entries without a CVE are skipped) */
export function mapEuvdItems(items: unknown[]): CveFlag[] {
  const out: CveFlag[] = [];
  for (const item of items) {
    const aliases = (item as { aliases?: unknown } | null)?.aliases;
    if (typeof aliases !== 'string') continue;
    const date = euvdDay((item as { exploitedSince?: unknown }).exploitedSince);
    for (const alias of aliases.split(/\s+/)) {
      if (!CVE_ID.test(alias)) continue;
      out.push({ cve: alias, source: date ? { source: 'euvd', date } : { source: 'euvd' } });
    }
  }
  return out;
}

/**
 * The exploited entries, all of them or (with `since`, YYYY-MM-DD) those updated on or after that day.
 * `complete` is false when the page cap stopped it early.
 */
export async function fetchEuvdExploited(
  getJson: (url: string) => Promise<unknown>,
  { since, maxPages = 30, delayMs = 1000 }: { since?: string; maxPages?: number; delayMs?: number } = {},
): Promise<{ entries: CveFlag[]; requests: number; complete: boolean }> {
  const entries: CveFlag[] = [];
  for (let page = 0; page < maxPages; page++) {
    if (page > 0 && delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
    const url = `${SEARCH_URL}?exploited=true&size=${PAGE_SIZE}&page=${page}${since ? `&fromUpdatedDate=${since}` : ''}`;
    const data = (await getJson(url)) as { items?: unknown; total?: unknown } | null;
    if (!data || !Array.isArray(data.items) || typeof data.total !== 'number') throw new Error('EUVD: unexpected answer');
    entries.push(...mapEuvdItems(data.items));
    if (data.items.length < PAGE_SIZE || (page + 1) * PAGE_SIZE >= data.total) return { entries, requests: page + 1, complete: true };
  }
  return { entries, requests: maxPages, complete: false };
}
