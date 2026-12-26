import { describe, expect, it } from 'vitest';
import { article } from '../../test/fixtures';
import type { LeakSiteVictim, VulnData } from '../../types';
import { buildWeeklyEntry, collectWeekStories, decodeWeekStories, decodeWeeklyEntries, isoWeek, renderWeeklyFeed, updateWeekly, WEEK_STORIES_CAP, WEEKLY_KEEP, type WeeklyEntry } from './weekly';

const site = 'https://example.org/tf/';
// Wednesday 16 Dec 2026, in ISO week 2026-W51 (Mon 14 Dec – Sun 20 Dec)
const now = Date.parse('2026-12-16T12:00:00Z');
const at = (iso: string) => new Date(iso).toISOString();

const vulns = {
  updatedAt: at('2026-12-16T00:00:00Z'),
  kev: [
    { cve: 'CVE-2026-1', vendor: 'Ivanti', product: 'EPMM', name: 'Auth bypass', dateAdded: '2026-12-08', ransomware: true, cwes: [] },
    { cve: 'CVE-2026-2', vendor: 'Cisco', product: 'ASA', name: 'RCE', dateAdded: '2026-12-13', ransomware: false, cwes: [] },
    { cve: 'CVE-2026-3', vendor: 'Late', product: 'X', name: 'This week', dateAdded: '2026-12-14', ransomware: false, cwes: [] },
    { cve: 'CVE-2026-4', vendor: 'Early', product: 'Y', name: 'Week before', dateAdded: '2026-12-06', ransomware: false, cwes: [] },
  ],
  nvd: null, notable: [], advisories: [], epssTop: [],
} as VulnData;

const victims: LeakSiteVictim[] = [
  { id: 'v1', victim: 'Acme', group: 'qilin', discoveredAt: at('2026-12-09T10:00:00Z') },
  { id: 'v2', victim: 'Beta', group: 'qilin', discoveredAt: at('2026-12-10T10:00:00Z') },
  { id: 'v3', victim: 'Gamma', group: 'akira', discoveredAt: at('2026-12-12T10:00:00Z') },
  { id: 'v4', victim: 'Delta', group: 'akira', discoveredAt: at('2026-12-15T10:00:00Z') }, // this week
];

const articles = [
  article('a1', { sourceId: 's1', sourceName: 'One', title: 'Ivanti EPMM exploited <b>now</b>', publishedAt: at('2026-12-09T08:00:00Z'), cves: ['CVE-2026-1'], severity: 'high' }),
  article('a2', { sourceId: 's2', sourceName: 'Two', title: 'Ivanti EPMM attacks', publishedAt: at('2026-12-09T09:00:00Z'), cves: ['CVE-2026-1'], severity: 'high' }),
  article('b1', { sourceId: 's3', title: 'Lone story', publishedAt: at('2026-12-11T09:00:00Z') }),
  article('c1', { sourceId: 's3', title: 'This week story', publishedAt: at('2026-12-15T09:00:00Z') }),
];

describe('isoWeek', () => {
  it('names the ISO week and its Monday-to-Monday bounds in UTC', () => {
    const w = isoWeek(now);
    expect(w.id).toBe('2026-W51');
    expect(new Date(w.start).toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(new Date(w.end).toISOString()).toBe('2026-12-21T00:00:00.000Z');
  });
  it('handles the year boundary (1 Jan 2027 is in 2026-W53)', () => {
    expect(isoWeek(Date.parse('2027-01-01T12:00:00Z')).id).toBe('2026-W53');
    expect(isoWeek(Date.parse('2027-01-04T00:00:00Z')).id).toBe('2027-W01');
  });
});

describe('buildWeeklyEntry', () => {
  const week = isoWeek(Date.parse('2026-12-09T00:00:00Z')); // 2026-W50, Mon 7 – Mon 14 Dec
  const entry = buildWeeklyEntry(week, { articles, victims, vulns }, site);

  it('is published when the week ends and links to the weekly briefing', () => {
    expect(entry.week).toBe('2026-W50');
    expect(entry.pubDate).toBe('2026-12-14T00:00:00.000Z');
    expect(entry.link).toBe(`${site}#/briefing?span=week`);
    expect(entry.title).toBe('Week 50, 2026: 3 articles, 2 KEV additions, 3 ransomware victims');
  });

  it('lists the week\'s top stories (most sources first), KEV additions and victims by group, escaped', () => {
    const d = entry.description;
    expect(d.indexOf('Ivanti EPMM')).toBeLessThan(d.indexOf('Lone story'));
    expect(d).toContain('2 sources');
    expect(d).not.toContain('This week story');
    expect(d).toContain('&lt;b&gt;now&lt;/b&gt;');
    expect(d).not.toContain('<b>now');
    expect(d).toContain('CVE-2026-1');
    expect(d).toContain('CVE-2026-2');
    expect(d).not.toContain('CVE-2026-3');
    expect(d).not.toContain('CVE-2026-4');
    expect(d).toContain('Qilin: 2');
    expect(d).toContain('Akira: 1');
    expect(d).toContain(`href="${site}#/?article=a1`);
  });
});

describe('updateWeekly', () => {
  const input = { articles, victims, vulns };
  const entry = (week: string, end: string): WeeklyEntry => ({ week, pubDate: end, title: week, description: '', link: site });

  it('adds the last completed week once, newest first', () => {
    const first = updateWeekly(undefined, input, now, site);
    expect(first.map(e => e.week)).toEqual(['2026-W50']);
    const again = updateWeekly(first, input, now + 3600e3, site);
    expect(again).toEqual(first);
  });

  it('keeps the last 12 weeks', () => {
    const old = Array.from({ length: 14 }, (_, i) => entry(`2026-W${String(36 + i).padStart(2, '0')}`, new Date(Date.parse('2026-09-07T00:00:00Z') + i * 7 * 86400e3).toISOString()));
    const next = updateWeekly(old, input, now, site);
    expect(next).toHaveLength(WEEKLY_KEEP);
    expect(next[0].week).toBe('2026-W50');
    expect(next[WEEKLY_KEEP - 1].week).toBe('2026-W39');
  });
});

describe('decodeWeeklyEntries', () => {
  it('keeps well-formed entries and drops the rest', () => {
    const good = { week: '2026-W50', pubDate: '2026-12-14T00:00:00.000Z', title: 't', description: 'd', link: site };
    expect(decodeWeeklyEntries([good, { week: 1 }, null, { ...good, pubDate: 'nope' }])).toEqual([good]);
    expect(decodeWeeklyEntries('x')).toBeUndefined();
    expect(decodeWeeklyEntries(undefined)).toBeUndefined();
  });
});

describe('renderWeeklyFeed', () => {
  it('renders RSS whose descriptions are the prepared HTML, XML-escaped once', () => {
    const xml = renderWeeklyFeed([{ week: '2026-W50', pubDate: '2026-12-14T00:00:00.000Z', title: 'Week 50', description: '<p>a &amp; b</p>', link: site }], now, site);
    expect(xml).toContain('<guid isPermaLink="false">weekly:2026-W50</guid>');
    expect(xml).toContain('<description>&lt;p&gt;a &amp;amp; b&lt;/p&gt;</description>');
    expect(xml).toContain(`${site}data/feeds/weekly.xml`);
  });
});

describe('collectWeekStories', () => {
  const monday = Date.parse('2026-12-21T00:30:00Z'); // first run after W51 ended

  it('keeps stories seen earlier in the week after they leave the snapshot', () => {
    // Tuesday's run collects the current week (W51) and the last completed one (W50), newest week first
    const tue = collectWeekStories(undefined, articles, Date.parse('2026-12-15T12:00:00Z'));
    expect(tue.map(b => b.week)).toEqual(['2026-W51', '2026-W50']);
    expect(tue[0].stories.map(s => s.id)).toEqual(['c1']);
    // By Monday the snapshot no longer holds c1, but the digest for W51 still counts it
    const later = collectWeekStories(tue, [], monday);
    const entry = updateWeekly(undefined, { articles: [], victims, vulns, weekStories: later }, monday, site)[0];
    expect(entry.week).toBe('2026-W51');
    expect(entry.title).toContain('1 article');
    expect(entry.description).toContain('This week story');
  });

  it('dedupes by id, drops weeks before the last completed one and caps each week', () => {
    const once = collectWeekStories(undefined, articles, Date.parse('2026-12-15T12:00:00Z'));
    expect(collectWeekStories(once, articles, Date.parse('2026-12-15T13:00:00Z'))[0].stories).toHaveLength(1);
    const twoWeeksOn = collectWeekStories(once, [], Date.parse('2026-12-29T00:30:00Z')); // W53 now; W52 is the last completed
    expect(twoWeeksOn).toEqual([]);
    const many = Array.from({ length: 6000 }, (_, i) => article(`m${i}`, { title: `Story ${i}`, publishedAt: new Date(Date.parse('2026-12-14T00:00:00Z') + i * 60e3).toISOString() }));
    const capped = collectWeekStories(undefined, many, Date.parse('2026-12-20T12:00:00Z'))[0].stories;
    expect(capped.length).toBeLessThanOrEqual(WEEK_STORIES_CAP);
    expect(capped.some(s => s.id === 'm5999')).toBe(true); // the newest day keeps stories
    expect(capped.some(s => s.publishedAt.startsWith('2026-12-14'))).toBe(true); // and so does Monday
  });

  // ~860 articles a day for a week, sizes and severities as in a real snapshot
  const realistic = () => {
    const severities = ['info', 'info', 'info', 'info', 'info', 'info', 'info', 'low', 'medium', 'high'] as const;
    return Array.from({ length: 6000 }, (_, i) => {
      const sourceId = `security-outlet-${i % 150}`;
      return article(`${sourceId}-${(i * 7919).toString(36).padStart(6, 'x')}`, {
        sourceId, sourceName: `Security Outlet ${i % 150}`,
        title: `Attackers exploit flaw number ${i} in a widely used enterprise product ${'x'.repeat(i % 3 === 0 ? 200 : 20)}`,
        url: `https://www.outlet-${i % 150}.example/news/security/attackers-exploit-flaw-number-${i}-in-product`, // ~90 characters
        publishedAt: new Date(Date.parse('2026-12-14T00:00:00Z') + i * 100_000).toISOString(),
        severity: i % 97 === 0 ? 'critical' : severities[i % 10],
      });
    });
  };

  it('keeps a week of 6000 articles small, every day represented and the full count in the digest', () => {
    const many = realistic();
    // Collected over the week by runs that each see only the newest part, as the snapshot does
    let stories: ReturnType<typeof collectWeekStories> | undefined;
    for (let day = 1; day <= 7; day++) {
      const runAt = Date.parse('2026-12-14T00:00:00Z') + day * 86_400_000 - 60_000;
      stories = collectWeekStories(stories, many.filter(a => Date.parse(a.publishedAt) < runAt && Date.parse(a.publishedAt) >= runAt - 2 * 86_400_000), runAt);
    }
    const bucket = stories!.find(b => b.week === '2026-W51')!;
    expect(JSON.stringify(bucket).length).toBeLessThan(400_000);
    const days = new Set(bucket.stories.map(s => s.publishedAt.slice(0, 10)));
    expect([...days].sort()).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    const mondayCount = bucket.stories.filter(s => s.publishedAt.startsWith('2026-12-14')).length;
    const sundayCount = bucket.stories.filter(s => s.publishedAt.startsWith('2026-12-20')).length;
    expect(mondayCount).toBeGreaterThan(sundayCount / 2);
    // The critical and high stories of Monday all survive
    const mondaySevere = many.filter(a => a.publishedAt.startsWith('2026-12-14') && (a.severity === 'critical' || a.severity === 'high'));
    const kept = new Set(bucket.stories.map(s => s.id));
    expect(mondaySevere.every(a => kept.has(a.id))).toBe(true);
    expect(bucket.stories.every(s => s.title.length <= 140)).toBe(true);
    // The digest still counts every article of the week and names single sources
    const monday = Date.parse('2026-12-21T00:30:00Z');
    const entry = updateWeekly(undefined, { articles: [], victims: [], vulns: null, weekStories: collectWeekStories(stories, [], monday) }, monday, site)[0];
    expect(entry.week).toBe('2026-W51');
    expect(entry.title).toContain('6000 articles');
    expect(entry.description).toContain('Security Outlet');
  });

  it('reads week stories in the old shape (a source name on every story) and keeps their count', () => {
    const old = [{ week: '2026-W51', stories: Array.from({ length: 1500 }, (_, i) => ({
      id: `o${i}`, title: `Old story ${i}`, url: `https://a.test/${i}`, sourceId: 'olds', sourceName: 'Old Source',
      publishedAt: new Date(Date.parse('2026-12-14T00:00:00Z') + i * 60_000).toISOString(),
    })) }];
    const decoded = decodeWeekStories(JSON.parse(JSON.stringify(old)))!;
    expect(decoded[0].stories).toHaveLength(1500);
    const monday = Date.parse('2026-12-21T00:30:00Z');
    const next = collectWeekStories(decoded, [], monday);
    const entry = updateWeekly(undefined, { articles: [], victims: [], vulns: null, weekStories: next }, monday, site)[0];
    expect(entry.title).toContain('1500 articles');
    expect(entry.description).toContain('Old Source');
  });

  it('round-trips the compact shape through JSON', () => {
    const run = collectWeekStories(undefined, realistic().slice(0, 3000), Date.parse('2026-12-20T12:00:00Z'));
    expect(decodeWeekStories(JSON.parse(JSON.stringify(run)))).toEqual(run);
  });

  it('decodes only well-formed buckets and stories', () => {
    const good = { week: '2026-W51', stories: [{ id: 'x', title: 't', url: 'https://a.test/', sourceId: 's', sourceName: 'S', publishedAt: '2026-12-15T00:00:00.000Z' }] };
    expect(decodeWeekStories([good, { week: 'bad', stories: [] }, { week: '2026-W50', stories: [{ id: 1 }] }])).toEqual([good, { week: '2026-W50', stories: [] }]);
    expect(decodeWeekStories('x')).toBeUndefined();
  });
});
