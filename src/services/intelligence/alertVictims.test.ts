import { describe, expect, it } from 'vitest';
import { emptyAlertStore, feedMatches, isNew, runAlertCheck, type CheckInput } from './alertEngine';
import { matchesVictim, sanitizeRule } from './alertRules';
import { conditionFromForm, fieldsFor, newCondition } from './ruleForm';
import { formatAlertNotification } from '../notifications';
import type { AlertRule, ConditionGroup, LeakSiteVictim, RansomwareCondition } from '../../types';

const NOW = new Date('2026-12-16T12:00:00Z');
const HOUR = 3_600_000;
const ago = (ms: number, from = NOW) => new Date(from.getTime() - ms).toISOString();
const later = (ms: number) => new Date(NOW.getTime() + ms);

const victim = (id: string, over: Partial<LeakSiteVictim> = {}): LeakSiteVictim => ({
  id, victim: `Victim ${id}`, group: 'qilin', country: 'SE', sector: 'Healthcare', discoveredAt: ago(HOUR), ...over,
});

const root = (...items: ConditionGroup<RansomwareCondition>['items']): ConditionGroup<RansomwareCondition> => ({ op: 'all', items });
const rule = (r: AlertRule['root'], over: Partial<AlertRule> = {}): AlertRule => ({
  id: 'r1', name: 'Swedish healthcare', kind: 'ransomware', enabled: true, notify: true, root: r,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', ...over,
});

const input = (victims: LeakSiteVictim[] | null, rules: AlertRule[], over: Partial<CheckInput> = {}): CheckInput => ({
  rules,
  settings: { watchlistKeywords: [], stackKeywords: [], watchedCves: [], alertGapHours: 0 },
  articles: [],
  vulns: null,
  cveIntel: {},
  epss: new Map(),
  feedCategory: () => undefined,
  now: NOW,
  permissionGranted: true,
  victims,
  ...over,
});

const ctx = { now: NOW, feedCategory: () => undefined };

describe('matchesVictim', () => {
  it('matches a country by ISO code or name, case-insensitively', () => {
    expect(matchesVictim(root({ field: 'country', values: ['se'] }), victim('a'), ctx)).toBe(true);
    expect(matchesVictim(root({ field: 'country', values: ['Sweden'] }), victim('a'), ctx)).toBe(true);
    expect(matchesVictim(root({ field: 'country', values: ['NO'] }), victim('a'), ctx)).toBe(false);
  });
  it('matches part of a sector name', () => {
    expect(matchesVictim(root({ field: 'sector', values: ['health'] }), victim('a'), ctx)).toBe(true);
    expect(matchesVictim(root({ field: 'sector', values: ['finance'] }), victim('a'), ctx)).toBe(false);
  });
  it('matches a group regardless of case, spaces and punctuation', () => {
    expect(matchesVictim(root({ field: 'group', values: ['Qilin'] }), victim('a'), ctx)).toBe(true);
    expect(matchesVictim(root({ field: 'group', values: ['Lock Bit 5'] }), victim('a', { group: 'lockbit5' }), ctx)).toBe(true);
  });
  it('never matches a missing sector or country, nor a blank value', () => {
    expect(matchesVictim(root({ field: 'sector', values: ['health'] }), victim('a', { sector: undefined }), ctx)).toBe(false);
    expect(matchesVictim(root({ field: 'country', values: ['SE'] }), victim('a', { country: undefined }), ctx)).toBe(false);
    expect(matchesVictim(root({ field: 'sector', values: [' '] }), victim('a'), ctx)).toBe(false);
  });
  it('combines conditions with all / any', () => {
    const both = root({ field: 'country', values: ['SE'] }, { field: 'sector', values: ['health'] });
    expect(matchesVictim(both, victim('a'), ctx)).toBe(true);
    expect(matchesVictim(both, victim('b', { sector: 'Manufacturing' }), ctx)).toBe(false);
  });
});

describe('ransomware rules in the alert engine', () => {
  const swedish = rule(root({ field: 'country', values: ['SE'] }));

  it('baselines silently, then fires once per new matching victim', () => {
    const first = runAlertCheck(input([victim('a')], [swedish]), emptyAlertStore(NOW));
    expect(first.notify).toEqual([]);
    expect(Object.keys(first.store.rules.r1.handled)).toEqual(['a']);

    const victims = [victim('a'), victim('b', { victim: 'Acme AB', discoveredAt: ago(0, later(HOUR)) }), victim('c', { country: 'NO' })];
    const second = runAlertCheck(input(victims, [swedish], { now: later(HOUR) }), first.store);
    expect(second.notify.map(m => m.itemId)).toEqual(['b']);
    expect(second.notify[0]).toMatchObject({ kind: 'ransomware', ref: 'b', ruleName: 'Swedish healthcare' });
    expect(second.notify[0].title).toContain('Acme AB');
    expect(second.notify[0].title).toContain('Qilin');

    const third = runAlertCheck(input(victims, [swedish], { now: later(2 * HOUR) }), second.store);
    expect(third.notify).toEqual([]);
  });

  it('does not notify for a victim discovered more than a day ago', () => {
    const first = runAlertCheck(input([], [swedish]), emptyAlertStore(NOW));
    const second = runAlertCheck(input([victim('old', { discoveredAt: ago(3 * 24 * HOUR) })], [swedish], { now: later(HOUR) }), first.store);
    expect(second.notify).toEqual([]);
    expect(second.store.rules.r1.handled.old).toBeDefined();
  });

  it('waits while the victim list is not loaded, keeping its state', () => {
    const first = runAlertCheck(input([victim('a')], [swedish]), emptyAlertStore(NOW));
    const waiting = runAlertCheck(input(null, [swedish], { now: later(HOUR) }), first.store);
    expect(waiting.store.rules.r1).toEqual(first.store.rules.r1);
    expect(waiting.notify).toEqual([]);
  });

  it('lists recorded matches for My Feed and counts them as new until marked seen', () => {
    const first = runAlertCheck(input([], [swedish]), emptyAlertStore(NOW));
    const second = runAlertCheck(input([victim('b')], [swedish], { now: later(HOUR) }), first.store);
    const rows = feedMatches({ ...input([victim('b')], [swedish]) }, second.store);
    expect(rows.map(r => [r.kind, r.ref])).toEqual([['ransomware', 'b']]);
    expect(isNew(rows[0], second.store)).toBe(true);
    expect(isNew(rows[0], { ...second.store, seen: { ...second.store.seen, ransomware: later(2 * HOUR).toISOString() } })).toBe(false);
  });

  it('notifications for victims open My Feed\'s Ransomware tab', () => {
    const second = runAlertCheck(input([victim('b')], [swedish], { now: later(HOUR) }), runAlertCheck(input([], [swedish]), emptyAlertStore(NOW)).store);
    expect(formatAlertNotification(second.notify).hash).toBe('#/feed/ransomware');
  });
});

describe('ransomware rules: form and validation', () => {
  it('offers sector, country and group conditions', () => {
    expect(fieldsFor('ransomware').map(f => f.field)).toEqual(['country', 'sector', 'group']);
    expect(conditionFromForm('ransomware', { ...newCondition('ransomware', 'sector'), text: 'Healthcare, Education' }))
      .toEqual({ field: 'sector', values: ['Healthcare', 'Education'] });
  });
  it('keeps a valid saved ransomware rule and drops one with a field of another kind', () => {
    const good = rule(root({ field: 'country', values: ['SE'] }));
    expect(sanitizeRule(good)).toEqual(good);
    expect(sanitizeRule({ ...good, root: { op: 'all', items: [{ field: 'cvss', min: 9 }] } })).toBeNull();
  });
});
