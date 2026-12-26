import { Article, CveIntel, Feed } from '../../types';
import { normalizeAndEnrichTags } from './tagNormalizer';
import { safeHttpUrl, sanitizeHtml, stripHtmlToText } from './sanitizer';
import { extractCVEs, calculateThreatSeverity } from '../intelligence/iocExtractor';

// Fast stable hash function for fallback IDs
function simpleHash(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) + str.charCodeAt(i);
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(36);
}

/**
 * Normalizes an article link. A relative link is resolved against `baseUrl` (the feed's URL); without one it
 * is dropped, since as an href it would point into the app's own origin. Only http(s) links come out, else ''.
 */
export function normalizeUrl(rawUrl: string, baseUrl?: string): string {
  const trimmed = rawUrl.trim();
  // new URL('', base) is the base itself: an item without a link must not link to its feed
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed, baseUrl);
    // Strip common tracking parameters
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'].forEach(param => {
      url.searchParams.delete(param);
    });
    // Article links end up in hrefs and window.open, so only http(s) is allowed through
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    // Remove trailing slash for normalization consistency
    return url.origin + url.pathname.replace(/\/$/, '') + (url.search || '') + (url.hash || '');
  } catch {
    return '';
  }
}

export function generateArticleId(sourceId: string, guid?: string, url?: string, title?: string): string {
  if (guid && guid.trim().length > 3) {
    return `${sourceId}-${simpleHash(guid.trim())}`;
  }
  const target = normalizeUrl(url || '') || (title || '');
  return `${sourceId}-${simpleHash(target)}`;
}

/**
 * An image URL from a feed as an absolute http(s) URL: relative and protocol-relative ones are resolved against
 * `baseUrl` (the article's link, else the feed's URL). Anything else (javascript:, data:, unparseable) is undefined.
 */
export function safeImageUrl(raw: unknown, baseUrl?: string): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    return safeHttpUrl(new URL(raw.trim(), baseUrl).href) || undefined;
  } catch {
    return undefined;
  }
}

/** What relative image URLs resolve against: the article's own link (as given, trailing slash kept), else the feed */
function imageBase(articleUrl: unknown, feedUrl: string): string {
  return safeImageUrl(articleUrl, feedUrl) ?? feedUrl;
}

/**
 * Extracts the best image URL from RSS media tags or HTML content. Unsafe candidates are skipped.
 */
function extractImageUrl(element: Element, rawHtml: string, baseUrl?: string): string | undefined {
  // 1. media:content or media:thumbnail
  const mediaContent = element.getElementsByTagNameNS('http://search.yahoo.com/mrss/', 'content')[0] ||
                       element.getElementsByTagName('media:content')[0];
  const contentUrl = safeImageUrl(mediaContent?.getAttribute('url'), baseUrl);
  if (contentUrl) return contentUrl;

  const mediaThumb = element.getElementsByTagNameNS('http://search.yahoo.com/mrss/', 'thumbnail')[0] ||
                     element.getElementsByTagName('media:thumbnail')[0];
  const thumbUrl = safeImageUrl(mediaThumb?.getAttribute('url'), baseUrl);
  if (thumbUrl) return thumbUrl;

  // 2. enclosure with image type
  const enclosure = element.getElementsByTagName('enclosure')[0];
  if (enclosure && (enclosure.getAttribute('type') || '').startsWith('image/')) {
    const url = safeImageUrl(enclosure.getAttribute('url'), baseUrl);
    if (url) return url;
  }

  // 3. <img> tag in HTML description or content
  if (rawHtml) {
    const snippet = rawHtml.length > 50000 ? rawHtml.slice(0, 50000) : rawHtml;
    const imgMatch = snippet.match(/<img[^>]+src=["'](https?:\/\/[^"'\s>]+)["']/i);
    if (imgMatch && imgMatch[1]) {
      // Filter out tracking 1x1 pixels or feedburner beacons
      const url = imgMatch[1];
      if (!url.includes('1x1') && !url.includes('feedburner.com/~r/')) {
        return url;
      }
    }
  }

  return undefined;
}

/** How far ahead of now a feed date may be (time zone slips); later ones are treated as undated */
export const MAX_FUTURE_DATE_MS = 24 * 60 * 60 * 1000;

/**
 * A feed date as ISO 8601, or '' when the item has none, it doesn't parse, or it is more than MAX_FUTURE_DATE_MS
 * ahead (it would stay at the top and never expire).
 */
function toIsoDate(raw: string, now: number = Date.now()): string {
  if (!raw) return '';
  const t = new Date(raw).getTime();
  if (isNaN(t) || t > now + MAX_FUTURE_DATE_MS) return '';
  return new Date(t).toISOString();
}

/**
 * Some feeds (Malpedia) carry no pubDate and put the date first in the description ("2026-12-15 • Vendor").
 * Returns it as ISO 8601 only when the text starts with a real calendar date that is not in the future, else ''.
 */
export function dateFromDescription(text: string, now: number = Date.now()): string {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(text);
  if (!m) return '';
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const date = new Date(t);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return '';
  return t > now ? '' : date.toISOString();
}

interface RawFeedItem {
  title: string;
  url: string;
  guid: string;
  author: string;
  /** '' when the item is undated */
  publishedAt: string;
  itemCategories: string[];
  summaryHtml: string;
  contentHtml: string;
  image?: string;
}

function feedLevelTags(feed: Feed): string[] {
  return [feed.category, ...(feed.tags || [])].filter(Boolean);
}

/**
 * Tags and severity for an article. Severity only sees the publisher's own item categories;
 * feed-level tags are display-only (see calculateThreatSeverity).
 */
function enrich(
  feed: Feed | undefined,
  sourceId: string,
  title: string,
  summary: string,
  itemCategories: string[],
  cves: string[],
  cveIntel?: Record<string, CveIntel>
) {
  const tags = normalizeAndEnrichTags(itemCategories, title, summary, feed ? feedLevelTags(feed) : []);
  const { severity, score: severityScore } = calculateThreatSeverity({
    title,
    description: summary,
    tags: itemCategories,
    categories: feed?.category ? [feed.category] : [],
    sourceId
  }, cves, cveIntel);
  return { tags, severity, severityScore };
}

/**
 * Shared normalization for RSS, Atom, and rss2json items.
 */
function buildArticle(feed: Feed, raw: RawFeedItem): Article {
  const allCategories = new Set<string>();
  if (feed.category) allCategories.add(feed.category);
  raw.itemCategories.forEach(c => allCategories.add(c));
  (feed.tags || []).forEach(t => allCategories.add(t));

  const cleanTitle = stripHtmlToText(raw.title);
  // The summary is cut to 450 chars below; converting a whole 400 KB description (CISA advisories)
  // to text first costs ~1s per item. 5 KB of HTML is plenty for 450 chars of text.
  const cleanSummary = stripHtmlToText(raw.summaryHtml.slice(0, 5000));
  const sanitizedContent = sanitizeHtml(raw.contentHtml);
  const fetchedAt = new Date().toISOString();
  const cves = extractCVEs(`${cleanTitle} ${cleanSummary} ${sanitizedContent}`);
  const { tags, severity, severityScore } = enrich(feed, feed.id, cleanTitle, cleanSummary, raw.itemCategories, cves);

  return {
    id: generateArticleId(feed.id, raw.guid, raw.url, raw.title),
    guid: raw.guid,
    title: cleanTitle,
    url: normalizeUrl(raw.url, feed.url),
    sourceId: feed.id,
    sourceName: feed.name,
    description: cleanSummary.slice(0, 450),
    content: sanitizedContent,
    image: safeImageUrl(raw.image, imageBase(raw.url, feed.url)),
    author: stripHtmlToText(raw.author),
    // An undated item is dated with its fetch time, the same string as fetchedAt, which marks the date as a
    // fallback (hasFallbackDate) so a re-fetch doesn't move it to the top again
    publishedAt: raw.publishedAt || dateFromDescription(cleanSummary) || fetchedAt,
    fetchedAt,
    tags,
    categories: Array.from(allCategories),
    cves,
    severity,
    severityScore,
    read: false,
    viewed: false,
    bookmarked: false,
  };
}

/**
 * Recomputes tags and severity for an already-stored article (cached or seeded),
 * so scoring changes apply without waiting for every item to be re-fetched.
 */
export function rescoreArticle(article: Article, feed: Feed | undefined, cveIntel?: Record<string, CveIntel>): Article {
  const feedLevel = new Set((feed ? feedLevelTags(feed) : []).map(t => t.toLowerCase()));
  const itemCategories = (article.categories || []).filter(c => !feedLevel.has(c.toLowerCase()));
  const { tags, severity, severityScore } = enrich(
    feed,
    article.sourceId,
    article.title,
    article.description || '',
    itemCategories,
    article.cves || [],
    cveIntel
  );
  return { ...article, tags, severity, severityScore };
}

/**
 * Picks the `maxItems` newest entries by their date element, so huge feeds (e.g. the MSRC
 * update guide, ~5k items) only pay the expensive per-item sanitize/enrich cost for items
 * that survive the per-feed limit anyway. Undated entries sort last.
 */
function newestEntries(entries: Element[], maxItems: number | undefined, dateTags: string[]): Element[] {
  if (!maxItems || entries.length <= maxItems) return entries;
  const dated = entries.map((el, index) => {
    let t = NaN;
    for (const tag of dateTags) {
      const text = el.getElementsByTagName(tag)[0]?.textContent;
      if (text) {
        t = new Date(text.trim()).getTime();
        if (!isNaN(t)) break;
      }
    }
    return { el, index, t: isNaN(t) ? -Infinity : t };
  });
  dated.sort((a, b) => b.t - a.t || a.index - b.index);
  return dated.slice(0, maxItems).map(d => d.el);
}

/**
 * Parses XML text into normalized Article array.
 * Gracefully handles RSS 2.0 and Atom feeds.
 */
export function parseFeedXml(xmlText: string, feed: Feed, maxItems?: number): Article[] {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

  // Check for XML parse errors
  const parseError = xmlDoc.getElementsByTagName('parsererror')[0];
  if (parseError) {
    throw new Error(`XML Parse Error: ${parseError.textContent?.slice(0, 100) || 'Malformed XML structure'}`);
  }

  // Well-formed XML that isn't a feed (e.g. a proxy's error document) must not count as an empty feed
  const rootName = xmlDoc.documentElement?.localName?.toLowerCase() || '';
  if (!['rss', 'feed', 'rdf'].includes(rootName)) {
    throw new Error(`Unexpected XML root <${rootName || 'none'}>: not an RSS/Atom feed`);
  }

  const articles: Article[] = [];

  // Check if Atom feed
  const isAtom = rootName === 'feed';

  if (isAtom) {
    const entries = newestEntries(Array.from(xmlDoc.getElementsByTagName('entry')), maxItems, ['published', 'updated']);
    for (const entry of entries) {
      try {
        const article = parseAtomEntry(entry, feed);
        if (article) articles.push(article);
      } catch (err) {
        console.warn(`Error parsing Atom entry for feed ${feed.name}:`, err);
      }
    }
  } else {
    // RSS 2.0 / 0.9x / RDF
    const items = newestEntries(Array.from(xmlDoc.getElementsByTagName('item')), maxItems, ['pubDate', 'dc:date']);
    for (const item of items) {
      try {
        const article = parseRssItem(item, feed);
        if (article) articles.push(article);
      } catch (err) {
        console.warn(`Error parsing RSS item for feed ${feed.name}:`, err);
      }
    }
  }

  return articles;
}

function parseRssItem(item: Element, feed: Feed): Article | null {
  const getTagText = (tagName: string): string => {
    const el = item.getElementsByTagName(tagName)[0];
    return el?.textContent?.trim() || '';
  };

  const getNamespacedText = (ns: string, localName: string): string => {
    const el = item.getElementsByTagNameNS(ns, localName)[0] || item.getElementsByTagName(`${ns}:${localName}`)[0];
    return el?.textContent?.trim() || '';
  };

  const title = getTagText('title') || 'Untitled Security Report';
  let url = getTagText('link');

  // Sometimes link is nested or inside an enclosure
  if (!url) {
    const guidEl = item.getElementsByTagName('guid')[0];
    if (guidEl && guidEl.getAttribute('isPermaLink') !== 'false') {
      url = guidEl.textContent?.trim() || '';
    }
  }

  const guid = getTagText('guid') || url;
  const descriptionRaw = getTagText('description');
  const contentEncoded = getNamespacedText('http://purl.org/rss/1.0/modules/content/', 'encoded') ||
                         getTagText('content:encoded');
  const dcCreator = getNamespacedText('http://purl.org/dc/elements/1.1/', 'creator');
  const author = dcCreator || getTagText('author') || feed.name;

  const publishedAt = toIsoDate(getTagText('pubDate') || getNamespacedText('http://purl.org/dc/elements/1.1/', 'date'));

  const itemCategories = Array.from(item.getElementsByTagName('category'))
    .map(c => c.textContent?.trim() || '')
    .filter(Boolean);

  const rawHtmlForImage = contentEncoded || descriptionRaw;
  return buildArticle(feed, {
    title,
    url,
    guid,
    author,
    publishedAt,
    itemCategories,
    summaryHtml: descriptionRaw || (contentEncoded ? contentEncoded.slice(0, 5000) : ''),
    contentHtml: contentEncoded || descriptionRaw,
    image: extractImageUrl(item, rawHtmlForImage, imageBase(url, feed.url)),
  });
}

function parseAtomEntry(entry: Element, feed: Feed): Article | null {
  const getTagText = (tagName: string): string => {
    const el = entry.getElementsByTagName(tagName)[0];
    return el?.textContent?.trim() || '';
  };

  const title = getTagText('title') || 'Untitled Security Report';

  // Link in Atom: <link rel="alternate" href="..." /> or <link href="..." />
  let url = '';
  const links = Array.from(entry.getElementsByTagName('link'));
  const altLink = links.find(l => l.getAttribute('rel') === 'alternate') || links[0];
  if (altLink) {
    url = altLink.getAttribute('href') || '';
  }

  const guid = getTagText('id') || url;
  const summaryRaw = getTagText('summary');
  const contentRaw = getTagText('content');

  // Author
  const authorNode = entry.getElementsByTagName('author')[0];
  let author = feed.name;
  if (authorNode) {
    const nameNode = authorNode.getElementsByTagName('name')[0];
    if (nameNode?.textContent) author = nameNode.textContent.trim();
  }

  const publishedAt = toIsoDate(getTagText('published') || getTagText('updated'));

  const itemCategories = Array.from(entry.getElementsByTagName('category'))
    .map(c => c.getAttribute('term') || c.getAttribute('label') || c.textContent?.trim() || '')
    .filter(Boolean);

  const rawHtmlForImage = contentRaw || summaryRaw;
  return buildArticle(feed, {
    title,
    url,
    guid,
    author,
    publishedAt,
    itemCategories,
    summaryHtml: summaryRaw || (contentRaw ? contentRaw.slice(0, 5000) : ''),
    contentHtml: contentRaw || summaryRaw,
    image: extractImageUrl(entry, rawHtmlForImage, imageBase(url, feed.url)),
  });
}

/**
 * Parses json response from rss2json.com into normalized Article array.
 */
export function parseRss2Json(jsonData: any, feed: Feed): Article[] {
  if (!jsonData || !Array.isArray(jsonData.items)) return [];
  const articles: Article[] = [];

  for (const item of jsonData.items) {
    try {
      const title = item.title || 'Untitled Security Report';
      const url = item.link || '';
      const guid = item.guid || url;
      const author = item.author || feed.name;
      const publishedAt = toIsoDate(typeof item.pubDate === 'string' ? item.pubDate : '');

      const base = imageBase(url, feed.url);
      let image = safeImageUrl(item.thumbnail, base) || safeImageUrl(item.enclosure?.link, base);
      if (!image && (item.content || item.description)) {
        const imgMatch = (item.content || item.description).match(/<img[^>]+src=["'](https?:\/\/[^"'\s>]+)["']/i);
        if (imgMatch && imgMatch[1] && !imgMatch[1].includes('1x1') && !imgMatch[1].includes('feedburner')) {
          image = imgMatch[1];
        }
      }

      const itemCategories: string[] = Array.isArray(item.categories)
        ? item.categories.filter((c: any) => c && typeof c === 'string').map((c: string) => c.trim())
        : [];

      articles.push(buildArticle(feed, {
        title,
        url,
        guid,
        author,
        publishedAt,
        itemCategories,
        summaryHtml: item.description || item.content || '',
        contentHtml: item.content || item.description || '',
        image,
      }));
    } catch {
      // Continue parsing next item if one is malformed
    }
  }

  return articles;
}
