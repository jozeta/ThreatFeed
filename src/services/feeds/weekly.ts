import type { Article, LeakSiteVictim, VulnData } from '../../types';
import { clusterArticles } from '../articles/clustering';
import { groupDisplayName } from '../../utils/countries';
import { storyLink, cveLink } from './links';
import { escapeHtml, renderRss } from './rss';

/**
 * The weekly digest feed (data/feeds/weekly.xml): one item per ISO week (Monday to Monday, UTC), added by the first
 * snapshot run after the week ends and dated at its end. Older weeks' articles are gone by the time a reader looks,
 * so the rendered items are kept in the ledger (seen.json `weekly`), the last 12 weeks.
 */

export interface WeeklyEntry {
  week: string; // ISO week, e.g. "2026-W50"
  pubDate: string; // ISO time the week ended (Monday 00:00 UTC)
  title: string;
  description: string; // HTML built from escaped text and the app's own links
  link: string;
}

export interface WeeklyInput {
  articles: Article[];
  victims: LeakSiteVictim[];
  vulns: VulnData | null;
  /** Stories collected by every run during the week (the snapshot holds only each feed's newest items) */
  weekStories?: WeekStories[];
}

/** A story as kept in the ledger while its week runs: just what the digest needs */
export interface WeekStory {
  id: string;
  title: string; // at most WEEK_TITLE_MAX characters
  url: string;
  sourceId: string;
  sourceName?: string; // only in ledgers written before `sourceNames`; newer ones look the name up there
  publishedAt: string;
  severity?: Article['severity'];
}

export interface WeekStories {
  week: string; // ISO week id
  stories: WeekStory[];
  /** Source names of the kept stories, by sourceId */
  sourceNames?: Record<string, string>;
  /**
   * Every article collected for the week, kept or not, as fixed-width hashes of their ids (SEEN_HASH_WIDTH
   * characters each), so the digest counts them all. Absent in older ledgers, where `stories` holds them.
   */
  seen?: string;
}

/**
 * Stories kept per week, at ~280 bytes each about 300 KB. A busy week has 5000+ articles, so each day gets an even
 * share and keeps its most severe (then newest) stories; the full article count is kept in `seen`.
 */
export const WEEK_STORIES_CAP = 1000;
export const WEEK_TITLE_MAX = 140;
// Stories decoded per week at most (older ledgers kept up to 5000)
const DECODE_MAX = 5000;
const SEEN_HASH_WIDTH = 6;

export const WEEKLY_KEEP = 12;
export const WEEKLY_CHANNEL = {
  title: 'ThreatFeed — Weekly',
  description: 'One digest a week: the most-covered security stories, new CISA KEV entries and ransomware activity, from ThreatFeed.',
};

const DAY_MS = 86_400_000;
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const TOP_STORIES = 10;
const TOP_GROUPS = 10;
const SEVERITY_RANK: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };

/** The ISO week holding `ms`: its id and its Monday 00:00 UTC start and end */
export function isoWeek(ms: number): { id: string; start: number; end: number } {
  const day = new Date(ms);
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  const weekday = (day.getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  const start = midnight - weekday * DAY_MS;
  // The ISO year is the year of the week's Thursday; week 1 holds the year's first Thursday
  const thursday = new Date(start + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY_MS)) + 1;
  return { id: `${year}-W${String(week).padStart(2, '0')}`, start, end: start + 7 * DAY_MS };
}

const inRange = (iso: string | undefined, start: number, end: number) => {
  const t = iso ? Date.parse(iso) : NaN;
  return !Number.isNaN(t) && t >= start && t < end;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const toStory = (a: Article): WeekStory => ({
  id: a.id, title: a.title.slice(0, WEEK_TITLE_MAX), url: a.url, sourceId: a.sourceId, publishedAt: a.publishedAt,
  ...(a.severity ? { severity: a.severity } : {}),
});

/** The story's source name: its own (older ledgers), else from the bucket's `sourceNames` */
const nameOf = (s: WeekStory, names: Record<string, string> | undefined): string | undefined =>
  s.sourceName ?? (names && Object.prototype.hasOwnProperty.call(names, s.sourceId) ? names[s.sourceId] : undefined);

const fromStory = (s: WeekStory, names: Record<string, string> | undefined): Article => ({
  id: s.id, title: s.title, url: s.url, sourceId: s.sourceId, publishedAt: s.publishedAt,
  sourceName: nameOf(s, names) ?? s.sourceId,
  ...(s.severity ? { severity: s.severity } : {}),
  tags: [], categories: [], read: false, viewed: false, bookmarked: false,
});

/** A 31-bit FNV-1a hash of an article id, as SEEN_HASH_WIDTH base-36 characters (36^6 > 2^31) */
export function seenHash(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return ((h >>> 1) & 0x7fffffff).toString(36).padStart(SEEN_HASH_WIDTH, '0');
}

/** The hashes of every article collected for a week: `seen` plus its stories (older ledgers have no `seen`) */
function seenHashes(bucket: WeekStories | undefined): Set<string> {
  const out = new Set<string>();
  const seen = bucket?.seen ?? '';
  for (let i = 0; i + SEEN_HASH_WIDTH <= seen.length; i += SEEN_HASH_WIDTH) out.add(seen.slice(i, i + SEEN_HASH_WIDTH));
  for (const s of bucket?.stories ?? []) out.add(seenHash(s.id));
  return out;
}

const severityOf = (s: WeekStory) => SEVERITY_RANK[s.severity ?? 'info'] ?? 0;

/**
 * At most `cap` stories with an even share per UTC day (a day with fewer leaves its unused share to the others);
 * within a day the most severe, then newest, are kept. Returned newest first.
 */
function fairShare(stories: WeekStory[], cap: number): WeekStory[] {
  const newestFirst = (a: WeekStory, b: WeekStory) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id);
  if (stories.length <= cap) return [...stories].sort(newestFirst);
  const byDay = new Map<string, WeekStory[]>();
  for (const s of stories) {
    const day = new Date(Date.parse(s.publishedAt)).toISOString().slice(0, 10);
    const list = byDay.get(day);
    if (list) list.push(s);
    else byDay.set(day, [s]);
  }
  const days = [...byDay.values()].sort((a, b) => a.length - b.length);
  const kept: WeekStory[] = [];
  let left = cap;
  days.forEach((list, i) => {
    const share = Math.floor(left / (days.length - i));
    const take = list.sort((a, b) => severityOf(b) - severityOf(a) || newestFirst(a, b)).slice(0, share);
    kept.push(...take);
    left -= take.length;
  });
  return kept.sort(newestFirst);
}

/**
 * Adds this run's articles to the stories of their week. Keeps the current week and the last completed one (whose
 * digest the next run after Monday 00:00 UTC builds), newest week first; at most WEEK_STORIES_CAP stories per week
 * (see fairShare), and the id hash of every article collected.
 */
export function collectWeekStories(previous: WeekStories[] | undefined, articles: Article[], now: number): WeekStories[] {
  const current = isoWeek(now);
  const last = isoWeek(current.start - 1);
  const out: WeekStories[] = [];
  for (const week of [current, last]) {
    const before = previous?.find(b => b.week === week.id);
    const names: Record<string, string> = Object.create(null);
    const byId = new Map<string, WeekStory>();
    for (const s of before?.stories ?? []) {
      const name = nameOf(s, before?.sourceNames);
      if (name !== undefined) names[s.sourceId] = name;
      // In the compact shape: the name moves to sourceNames, the title is shortened
      byId.set(s.id, toStory(fromStory(s, undefined)));
    }
    const seen = seenHashes(before);
    for (const a of articles) {
      if (!inRange(a.publishedAt, week.start, week.end)) continue;
      seen.add(seenHash(a.id));
      if (byId.has(a.id)) continue;
      byId.set(a.id, toStory(a));
      names[a.sourceId] = a.sourceName;
    }
    if (byId.size === 0) continue;
    const stories = fairShare([...byId.values()], WEEK_STORIES_CAP);
    const sourceNames = Object.fromEntries([...new Set(stories.map(s => s.sourceId))]
      .filter(id => id in names).sort().map(id => [id, names[id]]));
    out.push({ week: week.id, stories, sourceNames, seen: [...seen].sort().join('') });
  }
  return out;
}

/** Validates the ledger's `weekStories`; undefined when absent or not a list, malformed buckets and stories dropped */
export function decodeWeekStories(raw: unknown): WeekStories[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const str = (v: unknown): v is string => typeof v === 'string';
  const out: WeekStories[] = [];
  for (const b of raw) {
    if (!b || typeof b !== 'object') continue;
    const { week, stories, sourceNames, seen } = b as Record<string, unknown>;
    if (!str(week) || !/^\d{4}-W\d{2}$/.test(week) || !Array.isArray(stories)) continue;
    const kept: WeekStory[] = [];
    for (const x of stories) {
      if (!x || typeof x !== 'object') continue;
      const { id, title, url, sourceId, sourceName, publishedAt, severity } = x as Record<string, unknown>;
      if (!str(id) || !str(title) || !str(url) || !str(sourceId) || !isTime(publishedAt)) continue;
      if (sourceName !== undefined && !str(sourceName)) continue;
      kept.push({
        id, title, url, sourceId, ...(str(sourceName) ? { sourceName } : {}), publishedAt,
        ...(str(severity) && severity in SEVERITY_RANK ? { severity: severity as WeekStory['severity'] } : {}),
      });
    }
    const bucket: WeekStories = { week, stories: kept.slice(0, DECODE_MAX) };
    if (sourceNames && typeof sourceNames === 'object' && !Array.isArray(sourceNames)) {
      // fromEntries defines own properties, so a sourceId such as "__proto__" stays plain data
      bucket.sourceNames = Object.fromEntries(Object.entries(sourceNames).filter(([, v]) => str(v)));
    }
    if (str(seen) && seen.length % SEEN_HASH_WIDTH === 0 && /^[0-9a-z]*$/.test(seen)) bucket.seen = seen;
    out.push(bucket);
  }
  return out;
}

/** The digest of one week, from the stories collected during it plus whatever the snapshot still holds */
export function buildWeeklyEntry(week: { id: string; start: number; end: number }, input: WeeklyInput, site: string): WeeklyEntry {
  const { start, end } = week;
  const byId = new Map<string, Article>();
  const bucket = input.weekStories?.find(b => b.week === week.id);
  for (const s of bucket?.stories ?? []) byId.set(s.id, fromStory(s, bucket?.sourceNames));
  for (const a of input.articles) if (inRange(a.publishedAt, start, end)) byId.set(a.id, a);
  const articles = [...byId.values()].filter(a => inRange(a.publishedAt, start, end));
  // Every article collected for the week, also those not kept as stories
  const counted = seenHashes(bucket);
  for (const a of articles) counted.add(seenHash(a.id));
  const stories = clusterArticles(articles)
    .map(c => {
      const members = [c.primaryArticle, ...c.relatedArticles];
      return { lead: c.primaryArticle, sources: new Set(members.map(m => m.sourceId)).size };
    })
    .sort((a, b) => b.sources - a.sources
      || (SEVERITY_RANK[b.lead.severity ?? 'info'] ?? 0) - (SEVERITY_RANK[a.lead.severity ?? 'info'] ?? 0)
      || Date.parse(b.lead.publishedAt) - Date.parse(a.lead.publishedAt))
    .slice(0, TOP_STORIES);

  const firstDay = new Date(start).toISOString().slice(0, 10);
  const endDay = new Date(end).toISOString().slice(0, 10);
  const kev = (input.vulns?.kev ?? [])
    .filter(k => k.dateAdded >= firstDay && k.dateAdded < endDay)
    .sort((a, b) => a.dateAdded.localeCompare(b.dateAdded) || a.cve.localeCompare(b.cve));

  const victims = input.victims.filter(v => inRange(v.discoveredAt, start, end));
  const byGroup = new Map<string, number>();
  for (const v of victims) {
    const name = groupDisplayName(v.group);
    byGroup.set(name, (byGroup.get(name) ?? 0) + 1);
  }
  const groups = [...byGroup].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TOP_GROUPS);

  const e = escapeHtml;
  const a = (href: string, text: string) => `<a href="${e(href)}">${e(text)}</a>`;
  const parts: string[] = [];
  if (stories.length > 0) {
    parts.push('<h3>Top stories</h3>', '<ol>', ...stories.map(s =>
      `<li>${a(storyLink(site, s.lead), s.lead.title)} (${s.sources > 1 ? `${s.sources} sources` : e(s.lead.sourceName)})</li>`), '</ol>');
  }
  if (kev.length > 0) {
    parts.push('<h3>Added to CISA KEV</h3>', '<ul>', ...kev.map(k =>
      `<li>${a(cveLink(site, k.cve), k.cve)}: ${e(`${k.vendor} ${k.product}, ${k.name}`)} (added ${e(k.dateAdded)}${k.ransomware ? ', known ransomware use' : ''})</li>`), '</ul>');
  }
  if (victims.length > 0) {
    parts.push('<h3>Ransomware leak-site victims</h3>', `<p>${e(plural(victims.length, 'victim'))}: ${e(groups.map(([g, n]) => `${g}: ${n}`).join(', '))}</p>`);
  }
  if (parts.length === 0) parts.push('<p>No data for this week.</p>');

  const weekNumber = Number(week.id.slice(6));
  const year = week.id.slice(0, 4);
  return {
    week: week.id,
    pubDate: new Date(end).toISOString(),
    title: `Week ${weekNumber}, ${year}: ${plural(counted.size, 'article')}, ${plural(kev.length, 'KEV addition')}, ${plural(victims.length, 'ransomware victim')}`,
    description: parts.join('\n'),
    link: `${site}#/briefing?span=week`,
  };
}

/** Adds the last completed week when it is missing; newest first, the last 12 weeks */
export function updateWeekly(previous: WeeklyEntry[] | undefined, input: WeeklyInput, now: number, site: string): WeeklyEntry[] {
  const entries = [...(previous ?? [])];
  const last = isoWeek(isoWeek(now).start - 1);
  if (!entries.some(x => x.week === last.id)) entries.push(buildWeeklyEntry(last, input, site));
  return entries.sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate)).slice(0, WEEKLY_KEEP);
}


/** Validates the ledger's `weekly` list; undefined when absent or not a list, malformed entries dropped */
export function decodeWeeklyEntries(raw: unknown): WeeklyEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: WeeklyEntry[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const { week, pubDate, title, description, link } = x as Record<string, unknown>;
    if (typeof week !== 'string' || !/^\d{4}-W\d{2}$/.test(week) || !isTime(pubDate)) continue;
    if (typeof title !== 'string' || typeof description !== 'string' || typeof link !== 'string') continue;
    out.push({ week, pubDate, title, description, link });
  }
  return out;
}

export function renderWeeklyFeed(entries: WeeklyEntry[], now: number, site: string): string {
  return renderRss(
    { ...WEEKLY_CHANNEL, link: site, selfUrl: `${site}data/feeds/weekly.xml`, lastBuildDate: new Date(now).toISOString() },
    entries.map(x => ({ guid: `weekly:${x.week}`, title: x.title, description: x.description, link: x.link, pubDate: x.pubDate, categories: ['weekly'], html: true })),
  );
}
