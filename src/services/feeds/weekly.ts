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
  title: string;
  url: string;
  sourceId: string;
  sourceName: string;
  publishedAt: string;
  severity?: Article['severity'];
}

export interface WeekStories {
  week: string; // ISO week id
  stories: WeekStory[];
}

/** Stories kept per week; at ~200 bytes each this keeps seen.json around 1 MB at most */
export const WEEK_STORIES_CAP = 5000;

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
  id: a.id, title: a.title.slice(0, 300), url: a.url, sourceId: a.sourceId, sourceName: a.sourceName, publishedAt: a.publishedAt,
  ...(a.severity ? { severity: a.severity } : {}),
});

const fromStory = (s: WeekStory): Article => ({
  ...s, tags: [], categories: [], read: false, viewed: false, bookmarked: false,
});

/**
 * Adds this run's articles to the stories of their week. Keeps the current week and the last completed one (whose
 * digest the next run after Monday 00:00 UTC builds), newest week first; at most WEEK_STORIES_CAP per week, newest kept.
 */
export function collectWeekStories(previous: WeekStories[] | undefined, articles: Article[], now: number): WeekStories[] {
  const current = isoWeek(now);
  const last = isoWeek(current.start - 1);
  const out: WeekStories[] = [];
  for (const week of [current, last]) {
    const byId = new Map((previous?.find(b => b.week === week.id)?.stories ?? []).map(s => [s.id, s]));
    for (const a of articles) if (inRange(a.publishedAt, week.start, week.end) && !byId.has(a.id)) byId.set(a.id, toStory(a));
    if (byId.size === 0) continue;
    const stories = [...byId.values()]
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id))
      .slice(0, WEEK_STORIES_CAP);
    out.push({ week: week.id, stories });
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
    const { week, stories } = b as Record<string, unknown>;
    if (!str(week) || !/^\d{4}-W\d{2}$/.test(week) || !Array.isArray(stories)) continue;
    const kept: WeekStory[] = [];
    for (const x of stories) {
      if (!x || typeof x !== 'object') continue;
      const { id, title, url, sourceId, sourceName, publishedAt, severity } = x as Record<string, unknown>;
      if (!str(id) || !str(title) || !str(url) || !str(sourceId) || !str(sourceName) || !isTime(publishedAt)) continue;
      kept.push({ id, title, url, sourceId, sourceName, publishedAt, ...(str(severity) && severity in SEVERITY_RANK ? { severity: severity as WeekStory['severity'] } : {}) });
    }
    out.push({ week, stories: kept.slice(0, WEEK_STORIES_CAP) });
  }
  return out;
}

/** The digest of one week, from the stories collected during it plus whatever the snapshot still holds */
export function buildWeeklyEntry(week: { id: string; start: number; end: number }, input: WeeklyInput, site: string): WeeklyEntry {
  const { start, end } = week;
  const byId = new Map<string, Article>();
  for (const s of input.weekStories?.find(b => b.week === week.id)?.stories ?? []) byId.set(s.id, fromStory(s));
  for (const a of input.articles) if (inRange(a.publishedAt, start, end)) byId.set(a.id, a);
  const articles = [...byId.values()].filter(a => inRange(a.publishedAt, start, end));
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
    title: `Week ${weekNumber}, ${year}: ${plural(articles.length, 'article')}, ${plural(kev.length, 'KEV addition')}, ${plural(victims.length, 'ransomware victim')}`,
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
