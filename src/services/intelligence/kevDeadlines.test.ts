import { describe, expect, it } from 'vitest';
import type { KevEntry } from '../../types';
import { localDayKey } from '../../utils/date';
import { dueLabel, kevDeadlines } from './kevDeadlines';

const TODAY = '2026-12-27';
const entry = (cve: string, dueDate: string | undefined, dateAdded = '2026-12-01'): KevEntry => ({
  cve, vendor: 'Acme', product: 'Widget', name: cve, dateAdded, dueDate, ransomware: false, cwes: [],
});
const ids = (list: { entry: KevEntry }[]) => list.map((d) => d.entry.cve);

describe('kevDeadlines', () => {
  it('splits deadlines at today, today+7 and today+30', () => {
    const out = kevDeadlines([
      entry('yesterday', '2026-12-26'),
      entry('today', '2026-12-27'),
      entry('plus7', '2027-01-03'),
      entry('plus8', '2027-01-04'),
      entry('plus30', '2027-01-26'),
      entry('plus31', '2027-01-27'),
      entry('none', undefined),
    ], TODAY);
    expect(ids(out.overdue)).toEqual(['yesterday']);
    expect(ids(out.thisWeek)).toEqual(['today', 'plus7']);
    expect(ids(out.later)).toEqual(['plus8', 'plus30']);
    expect(out.thisWeek.map((d) => d.daysLeft)).toEqual([0, 7]);
    expect(out.later.map((d) => d.daysLeft)).toEqual([8, 30]);
  });

  it('keeps overdue entries only when added in the last 90 days, most overdue first', () => {
    const out = kevDeadlines([
      entry('recent', '2026-12-24'),
      entry('older', '2026-10-10', '2026-09-28'), // added exactly 90 days ago
      entry('stale', '2026-10-09', '2026-09-27'),
      entry('old', '2026-10-01', '2026-09-18'), // added 100 days ago
    ], TODAY);
    expect(ids(out.overdue)).toEqual(['older', 'recent']);
    expect(out.overdue.map((d) => d.daysLeft)).toEqual([-78, -3]);
  });

  it('sorts coming deadlines soonest first', () => {
    const out = kevDeadlines([entry('b', '2027-01-02'), entry('a', '2026-12-28')], TODAY);
    expect(ids(out.thisWeek)).toEqual(['a', 'b']);
  });

  it('counts calendar days across a DST change', () => {
    const out = kevDeadlines([entry('dst', '2027-03-29', '2027-03-01')], '2027-03-27');
    expect(out.thisWeek[0].daysLeft).toBe(2);
  });

  it('says "due today" shortly after local midnight', () => {
    const today = localDayKey(new Date(2026, 11, 27, 0, 30));
    const [first] = kevDeadlines([entry('now', today)], today).thisWeek;
    expect(dueLabel(first.daysLeft)).toBe('due today');
  });
});

describe('dueLabel', () => {
  it.each([
    [0, 'due today'],
    [1, 'due tomorrow'],
    [5, 'due in 5 days'],
    [-1, '1 day overdue'],
    [-3, '3 days overdue'],
  ])('%i → %s', (n, label) => expect(dueLabel(n)).toBe(label));
});
