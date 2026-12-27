import { describe, expect, it } from 'vitest';
import { ageSeenBaseline, buildWatchState, cleanWatchStates, diffCveWatch } from './cveWatch';
import { Article, VulnData } from '../../types';

describe('diffCveWatch', () => {
  const base = { kev: false, epss: 0.02, articleIds: ['a1'] };

  it('treats the first sighting as the baseline', () => {
    expect(diffCveWatch('CVE-1', undefined, { kev: true, epss: 0.9, articleIds: ['a1', 'a2'] })).toEqual([]);
  });

  it('reports a KEV listing, an EPSS jump and new articles', () => {
    const changes = diffCveWatch('CVE-1', base, { kev: true, kevDateAdded: '2026-10-29', epss: 0.3, articleIds: ['a1', 'a2', 'a3'] });
    expect(changes.map(c => c.kind)).toEqual(['kev', 'epss', 'news']);
    expect(changes[0].text).toBe('added to CISA KEV on 2026-10-29');
    expect(changes[1].text).toBe('EPSS rose from 2.0% to 30%');
    expect(changes[2].text).toBe('2 new articles');
  });

  it('ignores small EPSS moves and falls', () => {
    expect(diffCveWatch('CVE-1', base, { ...base, epss: 0.035 })).toEqual([]); // under 2x
    expect(diffCveWatch('CVE-1', { ...base, epss: 0.005 }, { ...base, epss: 0.012 })).toEqual([]); // 2x but under 2 points
    expect(diffCveWatch('CVE-1', { ...base, epss: 0.5 }, { ...base, epss: 0.1 })).toEqual([]);
  });
});

describe('buildWatchState', () => {
  it('prefers live EPSS and finds KEV status and articles', () => {
    const vulns = { kev: [{ cve: 'CVE-1', dateAdded: '2026-10-28', epss: 0.4 }] } as unknown as VulnData;
    const articles = [{ id: 'a', cves: ['CVE-1'] }, { id: 'b', cves: ['CVE-2'] }] as Article[];
    expect(buildWatchState('CVE-1', vulns, {}, articles, new Map([['CVE-1', 0.5]]))).toEqual({ kev: true, kevDateAdded: '2026-10-28', epss: 0.5, articleIds: ['a'] });
    expect(buildWatchState('CVE-1', vulns, {}, articles, new Map())).toMatchObject({ epss: 0.4 });
  });
});

describe('KEV removals', () => {
  const CVE = 'CVE-2026-1';
  const listed = { kev: true, kevDateAdded: '2026-10-01', epss: 0.1, articleIds: [] };
  const loaded = { kev: [] } as unknown as VulnData;
  const epss = new Map([[CVE, 0.1]]);

  it('does not report removal while vulns.json is missing', () => {
    const now = buildWatchState(CVE, null, {}, [], epss, listed, new Set([CVE]));
    expect(now).toMatchObject({ kev: true, kevDateAdded: '2026-10-01' });
    expect(diffCveWatch(CVE, listed, now, new Map([[CVE, '2026-12-20']]))).toEqual([]);
  });

  it('does not report removal without a confirmed entry', () => {
    const now = buildWatchState(CVE, loaded, {}, [], epss, listed, new Set());
    expect(now).toMatchObject({ kev: true, kevDateAdded: '2026-10-01' });
    expect(diffCveWatch(CVE, listed, now, new Map())).toEqual([]);
    expect(diffCveWatch(CVE, listed, { ...now, kev: false }, undefined)).toEqual([]);
    // Recovering later is no "added to KEV"
    const back = buildWatchState(CVE, { kev: [{ cve: CVE, dateAdded: '2026-10-01' }] } as unknown as VulnData, {}, [], epss, now, new Set());
    expect(diffCveWatch(CVE, now, back)).toEqual([]);
  });

  it('reports a confirmed removal once', () => {
    const removed = new Map([[CVE, '2026-12-20']]);
    const now = buildWatchState(CVE, loaded, {}, [], epss, listed, new Set(removed.keys()));
    expect(now.kev).toBe(false);
    expect(now.kevDateAdded).toBeUndefined();
    const changes = diffCveWatch(CVE, listed, now, removed);
    expect(changes).toEqual([{ cve: CVE, kind: 'kev-removed', text: 'removed from CISA KEV on 2026-12-20' }]);
    const again = buildWatchState(CVE, loaded, {}, [], epss, now, new Set(removed.keys()));
    expect(diffCveWatch(CVE, now, again, removed)).toEqual([]);
  });

  it('a confirmed removal wins over stale article intel', () => {
    const intel = { [CVE]: { kev: true, kevDateAdded: '2026-10-01' } } as any;
    expect(buildWatchState(CVE, loaded, intel, [], epss, listed, new Set([CVE])).kev).toBe(false);
  });
});

describe('unconfirmed KEV absence expires', () => {
  const CVE = 'CVE-2026-1';
  const listed = { kev: true, kevDateAdded: '2026-10-01', articleIds: [] };
  const loaded = { kev: [] } as unknown as VulnData;
  const present = { kev: [{ cve: CVE, dateAdded: '2026-10-01' }] } as unknown as VulnData;
  const at = (previous: Parameters<typeof buildWatchState>[5], today: string, vulns: VulnData | null = loaded) =>
    buildWatchState(CVE, vulns, {}, [], new Map(), previous, new Set(), today);

  it('keeps KEV for 13 days and drops it on day 14 without a change', () => {
    const first = at(listed, '2026-12-01');
    expect(first).toMatchObject({ kev: true, kevDateAdded: '2026-10-01', kevGoneSince: '2026-12-01' });
    const day13 = at(first, '2026-12-14');
    expect(day13).toMatchObject({ kev: true, kevGoneSince: '2026-12-01' });
    const day14 = at(day13, '2026-12-15');
    expect(day14.kev).toBe(false);
    expect(day14.kevDateAdded).toBeUndefined();
    expect(day14.kevGoneSince).toBeUndefined();
    expect(diffCveWatch(CVE, day13, day14, new Map())).toEqual([]);
  });

  it('clears the date when the CVE is listed again', () => {
    const gone = at(listed, '2026-12-01');
    const back = at(gone, '2026-12-05', present);
    expect(back.kev).toBe(true);
    expect(back.kevGoneSince).toBeUndefined();
  });

  it('neither starts nor expires the clock while vulns.json is missing', () => {
    expect(at(listed, '2026-12-01', null).kevGoneSince).toBeUndefined();
    expect(at({ ...listed, kevGoneSince: '2026-11-01' }, '2026-12-01', null)).toMatchObject({ kev: true, kevGoneSince: '2026-11-01' });
  });

  it('restarts the clock from a date in the future', () => {
    expect(at({ ...listed, kevGoneSince: '2027-06-01' }, '2026-12-01').kevGoneSince).toBe('2026-12-01');
  });

  it('ages a seen baseline without touching anything else in it', () => {
    const seen = { ...listed, epss: 0.1 };
    const age = (s: typeof seen & { kevGoneSince?: string }, today: string, removed = new Set<string>(), vulns = loaded) =>
      ageSeenBaseline(CVE, s, vulns, {}, removed, today);
    const first = age(seen, '2026-12-01');
    expect(first).toEqual({ ...seen, kevGoneSince: '2026-12-01' });
    expect(age(first as typeof seen, '2026-12-15')).toEqual({ kev: false, epss: 0.1, articleIds: [] });
    expect(age(first as typeof seen, '2026-12-05', new Set(), present)).toEqual(seen);
    // A confirmed removal stays highlighted until the user marks it as seen
    expect(age(first as typeof seen, '2026-12-15', new Set([CVE]))).toBe(first);
  });

  it('keeps only real days from stored states', () => {
    const stored = {
      a: { ...listed, kevGoneSince: '2026-12-01' },
      b: { ...listed, kevGoneSince: '2026-02-30' },
      c: { ...listed, kevGoneSince: 5 as unknown as string },
      d: listed,
    };
    expect(cleanWatchStates(stored)).toEqual({ a: stored.a, b: listed, c: listed, d: listed });
    expect(cleanWatchStates(undefined)).toEqual({});
  });

  it('keeps a stored removal time only when it is a real time', () => {
    const state = { kev: false, articleIds: [] };
    const at = '2026-10-30T12:00:00.000Z';
    expect(cleanWatchStates({
      a: { ...state, kevRemovedAt: at },
      b: { ...state, kevRemovedAt: 'soon' },
      c: { ...state, kevRemovedAt: 5 as unknown as string },
    })).toEqual({ a: { ...state, kevRemovedAt: at }, b: state, c: state });
  });
});
