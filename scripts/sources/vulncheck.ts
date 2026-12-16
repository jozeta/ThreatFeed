/**
 * VulnCheck KEV (needs a free API key, VULNCHECK_API_KEY): known exploited vulnerabilities beyond CISA's catalog.
 * Attribution "VulnCheck KEV" is required wherever it is shown. The key is sent only as a header, never logged.
 */
import { CVE_ID } from '../../src/services/cveSignals';
import type { CveFlag } from './euvd';

const INDEX_URL = 'https://api.vulncheck.com/v3/index/vulncheck-kev';
const LIMIT = 500;

export function mapVulncheckKev(items: unknown[]): CveFlag[] {
  const out: CveFlag[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const { cve, date_added } = item as { cve?: unknown; date_added?: unknown };
    const cves = (Array.isArray(cve) ? cve : [cve]).filter((c): c is string => typeof c === 'string' && CVE_ID.test(c));
    const day = typeof date_added === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(date_added)?.[1] : undefined;
    for (const c of cves) out.push({ cve: c, source: day ? { source: 'vulncheck', date: day } : { source: 'vulncheck' } });
  }
  return out;
}

/** The whole index, page by page through its cursor; throws (keeping nothing) if any page fails or the cap is hit */
export async function fetchVulncheckKev(
  apiKey: string,
  fetchJson: (url: string, headers: Record<string, string>) => Promise<unknown>,
  { maxPages = 40, delayMs = 500 }: { maxPages?: number; delayMs?: number } = {},
): Promise<{ entries: CveFlag[]; requests: number }> {
  const headers = { Authorization: `Bearer ${apiKey}` };
  const entries: CveFlag[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    if (page > 0 && delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
    const url = `${INDEX_URL}?limit=${LIMIT}&${cursor ? `cursor=${encodeURIComponent(cursor)}` : 'start_cursor=true'}`;
    const data = (await fetchJson(url, headers)) as { data?: unknown; _meta?: { next_cursor?: unknown } } | null;
    if (!data || !Array.isArray(data.data)) throw new Error('VulnCheck KEV: unexpected answer');
    entries.push(...mapVulncheckKev(data.data));
    const next = data._meta?.next_cursor;
    if (typeof next !== 'string' || !next) return { entries, requests: page + 1 };
    cursor = next;
  }
  throw new Error(`VulnCheck KEV: stopped at the ${maxPages}-page cap`);
}
