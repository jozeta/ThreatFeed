import type { Article, LeakSiteVictim, MsrcData, NpmAdvisoryData, VulnData } from '../../types';
import { newsCandidates, npmCandidates, ransomwareCandidates, vulnCandidates, type FeedCandidate, type FeedName } from './candidates';
import { emptyLedger, FEED_NAMES, pickPubDate, pruneLedger, type FeedLedger, type LedgerEntry } from './ledger';
import { renderRss, type RssItem } from './rss';
import { collectWeekStories, renderWeeklyFeed, updateWeekly } from './weekly';

export interface FeedInput {
  articles: Article[];
  victims: LeakSiteVictim[];
  vulns: VulnData | null;
  msrc: MsrcData | null;
  npm?: NpmAdvisoryData | null;
}

export interface FeedBuild {
  files: Record<FeedName, string>; // RSS XML per feed
  ledger: FeedLedger;
  counts: Record<FeedName | 'weekly', number>; // items per feed
  weekly: string; // weekly.xml, one digest per ISO week (see weekly.ts)
}

export const FEED_CAPS: Record<FeedName, number> = { news: 100, vulns: 300, ransomware: 400, npm: 100 };

const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Most match keys one ledger entry keeps. A story's entry gathers the keys of every article ever clustered with it;
 * past this the oldest go (the newest members are the ones later runs still see).
 */
export const MAX_ENTRY_KEYS = 64;

/** Left by linkless articles in older ledgers; never a match key */
const EMPTY_URL_KEY = 'u:';

/** The keys of the article an entry is named after ('news:<id>' → 'a:<id>' and its 'u:' key), never capped away */
const leadKeys = (guid: string, keys: string[]): string[] => {
  const i = keys.indexOf(`a:${guid.slice(guid.indexOf(':') + 1)}`);
  if (i < 0) return [];
  return keys[i + 1]?.startsWith('u:') ? keys.slice(i, i + 2) : [keys[i]];
};

/**
 * The entry's keys plus the candidate's, the candidate's last, capped to MAX_ENTRY_KEYS: the lead article's keys
 * always stay (so the story is still recognised when its first articles cluster apart later), then the newest others.
 */
const mergeKeys = (guid: string, existing: string[], added: string[]): string[] => {
  const fresh = new Set(added);
  const all = [...new Set([...existing.filter((k) => !fresh.has(k)), ...added])].filter((k) => k !== EMPTY_URL_KEY);
  if (all.length <= MAX_ENTRY_KEYS) return all;
  const pinned = leadKeys(guid, all);
  const kept = new Set(pinned);
  return [...pinned, ...all.filter((k) => !kept.has(k)).slice(-(MAX_ENTRY_KEYS - pinned.length))];
};

/** A rendered item plus its candidate's rank, which breaks pubDate ties in the final order. */
type RankedItem = RssItem & { rank: number };

export const CHANNELS: Record<FeedName, { title: string; description: string }> = {
  news: {
    title: 'ThreatFeed — News',
    description: 'Important security stories from ThreatFeed, one per story.',
  },
  vulns: {
    title: 'ThreatFeed — Vulnerabilities',
    description: 'New CISA KEV entries, critical CVEs, public exploits and Patch Tuesday, from ThreatFeed.',
  },
  ransomware: {
    title: 'ThreatFeed — Ransomware',
    description: 'Ransomware leak-site victims and ransomware news, from ThreatFeed.',
  },
  npm: {
    title: 'ThreatFeed — npm advisories',
    description: 'Reviewed npm security advisories from the GitHub Advisory Database, via ThreatFeed.',
  },
};

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// Chronological; a missing or unparseable time sorts first
const sourceMs = (c: FeedCandidate): number => {
  const t = c.sourceTime ? Date.parse(c.sourceTime) : NaN;
  return isNaN(t) ? -Infinity : t;
};
const compareTime = (a: number, b: number): number => (a === b ? 0 : a < b ? -1 : 1);

// Guid prefix of the only kind that has baseline candidates (exploits)
const BASELINE_PREFIX = 'exploit:';

/**
 * True while no baseline-kind entry has ever been recorded for this feed. That holds on the
 * first run, and also later if no run so far had exploit data (or all exploit entries were
 * pruned), so a backlog of old exploits is never announced as new.
 */
const baselineOpen = (entries: Map<string, LedgerEntry>): boolean =>
  ![...entries.keys()].some((guid) => guid.startsWith(BASELINE_PREFIX));

/**
 * Matches one feed's candidates against its ledger entries, updating `entries` in place, and
 * returns the items to render. An item is announced once under one guid: a match keeps the
 * existing guid and firstSeen, and a second kind or a split cluster of the same thing is skipped.
 */
function assemble(
  candidates: FeedCandidate[],
  entries: Map<string, LedgerEntry>,
  recordBaseline: boolean,
  now: number,
): RankedItem[] {
  const nowIso = new Date(now).toISOString();
  const keyIndex = new Map<string, string>();
  for (const [guid, entry] of entries) {
    // An empty url key ('u:', from linkless articles in older ledgers) would match every linkless story
    for (const key of entry.keys) if (key !== EMPTY_URL_KEY && !keyIndex.has(key)) keyIndex.set(key, guid);
  }

  const sorted = [...candidates].sort((a, b) =>
    a.rank - b.rank || compareTime(sourceMs(a), sourceMs(b)) || compare(a.guid, b.guid));
  const rendered = new Set<string>();
  const items: RankedItem[] = [];
  const render = (c: FeedCandidate, guid: string, entry: LedgerEntry) => {
    rendered.add(guid);
    // Fixed on first render, so a later lead article with another source time can't move it.
    // Entries from before pubDate was stored get it here.
    entry.pubDate ??= pickPubDate(c.sourceTime, entry.firstSeen);
    items.push({
      guid, rank: c.rank, title: c.title, description: c.description, link: c.link, categories: c.categories,
      pubDate: entry.pubDate,
    });
  };

  for (const c of sorted) {
    const matched = entries.has(c.guid) ? c.guid : c.keys.map((k) => keyIndex.get(k)).find((g) => g !== undefined);
    if (matched !== undefined) {
      const entry = entries.get(matched)!;
      entry.lastSeen = nowIso;
      entry.keys = mergeKeys(matched, entry.keys, c.keys);
      for (const key of c.keys) if (!keyIndex.has(key)) keyIndex.set(key, matched);
      if (entry.published && !rendered.has(matched) && (c.kind === 'news' || matched === c.guid)) {
        render(c, matched, entry);
      }
      continue;
    }
    const published = !(recordBaseline && c.baseline);
    const entry: LedgerEntry = { firstSeen: nowIso, lastSeen: nowIso, published, keys: mergeKeys(c.guid, [], c.keys) };
    entries.set(c.guid, entry);
    for (const key of c.keys) if (!keyIndex.has(key)) keyIndex.set(key, c.guid);
    if (published) render(c, c.guid, entry);
  }
  return items;
}

/**
 * Builds the four RSS feeds and the updated ledger. `previous === null` means the first run.
 * Baseline candidates are recorded unpublished until the feed has its first baseline-kind entry.
 */
export function buildFeeds(input: FeedInput, previous: FeedLedger | null, now: number, site: string): FeedBuild {
  const candidates: Record<FeedName, FeedCandidate[]> = {
    news: newsCandidates(input.articles, now, site),
    vulns: vulnCandidates(input.vulns, input.msrc, now, site),
    ransomware: ransomwareCandidates(input.articles, input.victims, now, site),
    npm: npmCandidates(input.npm ?? null, now, site),
  };
  const base = previous ?? emptyLedger();
  const ledger = emptyLedger();
  const files = {} as Record<FeedName, string>;
  const counts = {} as Record<FeedName | 'weekly', number>;
  const nowIso = new Date(now).toISOString();
  const cutoff = now - WINDOW_MS;

  for (const feed of FEED_NAMES) {
    // Copies, so the previous ledger is never mutated
    const entries = new Map(Object.entries(base.feeds[feed] ?? {}).map(([guid, e]) => [guid, { ...e, keys: [...e.keys] }]));
    const items = assemble(candidates[feed], entries, baselineOpen(entries), now)
      .filter((item) => Date.parse(item.pubDate) >= cutoff)
      // Newest first; on a first run every pubDate is equal, so rank keeps KEV ahead of the many critical CVEs
      .sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate) || a.rank - b.rank || compare(a.guid, b.guid))
      // Items beyond the cap on their first render are still recorded as published, by design:
      // they are never announced later as new.
      .slice(0, FEED_CAPS[feed]);
    ledger.feeds[feed] = Object.fromEntries(entries);
    counts[feed] = items.length;
    files[feed] = renderRss({
      ...CHANNELS[feed],
      link: site,
      selfUrl: `${site}data/feeds/${feed}.xml`,
      lastBuildDate: nowIso,
    }, items);
  }
  // Every run adds its articles to their week's stories, so the digest isn't limited to what the snapshot still holds
  ledger.weekStories = collectWeekStories(base.weekStories, input.articles, now);
  ledger.weekly = updateWeekly(base.weekly, { ...input, weekStories: ledger.weekStories }, now, site);
  // A week's stories are only needed until its digest is built (keeps seen.json small)
  const digested = new Set(ledger.weekly.map((w) => w.week));
  ledger.weekStories = ledger.weekStories.filter((b) => !digested.has(b.week));
  counts.weekly = ledger.weekly.length;
  return { files, ledger: pruneLedger(ledger, now), counts, weekly: renderWeeklyFeed(ledger.weekly, now, site) };
}
