import { describe, expect, it } from 'vitest';
import { decodeLedger, emptyLedger, pickPubDate, pruneLedger } from './ledger';

const now = Date.parse('2026-11-03T12:00:00Z');
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const iso = (t: number) => new Date(t).toISOString();

describe('feed ledger', () => {
  it('decodeLedger rejects malformed and keeps valid entries', () => {
    expect(decodeLedger(null)).toBeNull();
    expect(decodeLedger({ version: 2 })).toBeNull();
    expect(decodeLedger('x')).toBeNull();
    const valid = { firstSeen: iso(now), lastSeen: iso(now), published: true, keys: ['c:CVE-2026-1'] };
    const decoded = decodeLedger({
      version: 1,
      feeds: { news: {}, vulns: { 'kev:CVE-2026-1': valid, 'kev:CVE-2026-2': { lastSeen: iso(now), published: true, keys: [] } }, ransomware: {} },
    });
    expect(decoded).not.toBeNull();
    expect(decoded!.feeds.vulns).toEqual({ 'kev:CVE-2026-1': valid });
    expect(decoded!.feeds.news).toEqual({});
  });

  it('decodeLedger accepts a published ledger that has no npm feed', () => {
    const decoded = decodeLedger({ version: 1, feeds: { news: {}, vulns: {}, ransomware: {} } });
    expect(decoded!.feeds.npm).toEqual({});
  });

  it('decodeLedger keeps pubDate when valid and drops it when malformed', () => {
    const base = { firstSeen: iso(now), lastSeen: iso(now), published: true, keys: [] };
    const decoded = decodeLedger({
      version: 1,
      feeds: { news: { 'news:a': { ...base, pubDate: iso(now - hour) }, 'news:b': { ...base, pubDate: 42 }, 'news:c': base } },
    });
    expect(decoded!.feeds.news['news:a'].pubDate).toBe(iso(now - hour));
    expect(decoded!.feeds.news['news:b']).toEqual(base);
    expect(decoded!.feeds.news['news:c']).toEqual(base);
  });

  it('pruneLedger drops exploit and unknown entries unseen for 90 days', () => {
    const ledger = emptyLedger();
    const entry = (d: number) => ({ firstSeen: iso(now - 100 * day), lastSeen: iso(now - d * day), published: true, keys: [] });
    ledger.feeds.vulns = { 'exploit:CVE-1:poc': entry(91), 'exploit:CVE-2:poc': entry(89), 'other:x': entry(89) };
    const pruned = pruneLedger(ledger, now);
    expect(Object.keys(pruned.feeds.vulns)).toEqual(['exploit:CVE-2:poc', 'other:x']);
  });

  it('pruneLedger drops windowed kinds (news, victim, kev, cve, pt, npm) 30 days after they were last seen', () => {
    const ledger = emptyLedger();
    const entry = (d: number) => ({ firstSeen: iso(now - 100 * day), lastSeen: iso(now - d * day), published: true, keys: [] });
    ledger.feeds.news = { 'news:old': entry(31), 'news:recent': entry(29) };
    ledger.feeds.ransomware = { 'victim:old': entry(31), 'victim:recent': entry(29), 'news:old': entry(31) };
    ledger.feeds.vulns = { 'kev:CVE-1': entry(31), 'cve:CVE-2': entry(31), 'pt:2026-Nov': entry(31), 'kev:CVE-3': entry(29), 'exploit:CVE-4:poc': entry(60) };
    ledger.feeds.npm = { 'npm:GHSA-1': entry(31), 'npm:GHSA-2': entry(29) };
    const pruned = pruneLedger(ledger, now);
    expect(Object.keys(pruned.feeds.news)).toEqual(['news:recent']);
    expect(Object.keys(pruned.feeds.ransomware)).toEqual(['victim:recent']);
    expect(Object.keys(pruned.feeds.vulns)).toEqual(['kev:CVE-3', 'exploit:CVE-4:poc']);
    expect(Object.keys(pruned.feeds.npm)).toEqual(['npm:GHSA-2']);
  });

  it('pickPubDate', () => {
    const firstSeen = iso(now);
    expect(pickPubDate(iso(now - 2 * hour), firstSeen)).toBe(iso(now - 2 * hour));
    expect(pickPubDate(iso(now - 3 * day), firstSeen)).toBe(firstSeen);
    expect(pickPubDate(iso(now + hour), firstSeen)).toBe(firstSeen);
    expect(pickPubDate('not a date', firstSeen)).toBe(firstSeen);
    expect(pickPubDate(undefined, firstSeen)).toBe(firstSeen);
  });
});

describe('feed ledger: weekly digests', () => {
  const entry = { week: '2026-W44', pubDate: '2026-11-02T00:00:00.000Z', title: 'Week 44', description: '<p>x</p>', link: 'https://example.test/' };

  it('decodeLedger keeps valid weekly entries and drops malformed ones', () => {
    const decoded = decodeLedger({ version: 1, feeds: { news: {} }, weekly: [entry, { week: 'bad' }] });
    expect(decoded!.weekly).toEqual([entry]);
    expect(decodeLedger({ version: 1, feeds: {} })!.weekly).toBeUndefined();
  });

  it('decodeLedger and pruneLedger carry the week stories over', () => {
    const weekStories = [{ week: '2026-W51', stories: [{ id: 'x', title: 't', url: 'https://a.test/', sourceId: 's', sourceName: 'S', publishedAt: '2026-12-15T00:00:00.000Z' }] }];
    const decoded = decodeLedger({ version: 1, feeds: {}, weekStories });
    expect(decoded!.weekStories).toEqual(weekStories);
    expect(pruneLedger(decoded!, now).weekStories).toEqual(weekStories);
  });

  it('pruneLedger carries the weekly entries over', () => {
    expect(pruneLedger({ ...emptyLedger(), weekly: [entry] }, now).weekly).toEqual([entry]);
  });
});
