import { describe, it, expect } from 'vitest';
import { THREAT_LABELS, threatLevel } from './threatLevel';

const now = new Date(2026, 11, 27, 12).getTime();
const days = (n: number) => Array<string>(n).fill('2026-12-27');

describe('threatLevel', () => {
  it.each([
    [0, 0, 'green'],
    [11, 0, 'green'],
    [12, 0, 'yellow'],
    [0, 1, 'yellow'],
    [22, 0, 'orange'],
    [0, 3, 'orange'],
    [22, 3, 'red'],
    [32, 0, 'red'],
    [0, 6, 'red'],
    [21, 5, 'orange'],
  ])('%i KEV additions and %i zero-days is %s', (kev, zd, level) => {
    expect(threatLevel({ kevDates: days(kev), zeroDayDates: days(zd), now })).toEqual({ level, kev7d: kev, zeroDays7d: zd });
  });

  it('counts only the last 7 local days', () => {
    const dates = ['2026-12-28', '2026-12-27', '2026-12-21', '2026-12-20'];
    expect(threatLevel({ kevDates: dates, zeroDayDates: dates, now })).toMatchObject({ kev7d: 2, zeroDays7d: 2 });
  });

  it('takes today from the local calendar, not UTC', () => {
    const justAfterMidnight = new Date(2026, 0, 1, 0, 30).getTime();
    expect(threatLevel({ kevDates: ['2026-01-01', '2025-12-26', '2025-12-25'], zeroDayDates: [], now: justAfterMidnight }).kev7d).toBe(2);
  });

  it('labels every level', () => {
    expect(THREAT_LABELS).toEqual({ green: 'Normal', yellow: 'Elevated', orange: 'High', red: 'Severe' });
  });
});
