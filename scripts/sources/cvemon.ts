/**
 * Intruder's cvemon: the CVEs most discussed right now. It publishes no reuse terms, so only the CVE IDs and their
 * order are kept (the app links back to cvemon). Parsed with DOMParser, as the feeds are (jsdom in the snapshot job).
 */
import { CVE_ID } from '../../src/services/cveSignals';

export const CVEMON_URL = 'https://cvemon.intruder.io/rss/cvetrends/latest';

export function parseCvemonRss(xml: string, max = 50): { trending: { cve: string; rank: number }[]; trendingAt?: string } {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const channel = doc.getElementsByTagName('channel')[0];
  if (doc.getElementsByTagName('parsererror').length || !channel) throw new Error('cvemon: not an RSS feed');
  const trending: { cve: string; rank: number }[] = [];
  const seen = new Set<string>();
  for (const item of Array.from(channel.getElementsByTagName('item'))) {
    const cve = item.getElementsByTagName('title')[0]?.textContent?.trim().toUpperCase() ?? '';
    if (!CVE_ID.test(cve) || seen.has(cve)) continue;
    seen.add(cve);
    trending.push({ cve, rank: trending.length + 1 });
    if (trending.length >= max) break;
  }
  const built = Array.from(channel.children).find(el => el.tagName === 'lastBuildDate')?.textContent?.trim();
  const time = built ? Date.parse(built) : NaN;
  return isNaN(time) ? { trending } : { trending, trendingAt: new Date(time).toISOString() };
}
