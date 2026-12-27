import type { ThreatLevelId } from '../../types';
import { localDayKey } from '../../utils/date';

export type { ThreatLevelId };

/** KEV additions or zero-days in the last 7 days that reach each level (red also: both orange counts at once) */
export const THREAT_THRESHOLDS = {
  yellow: { kev: 12, zeroDays: 1 },
  orange: { kev: 22, zeroDays: 3 },
  red: { kev: 32, zeroDays: 6 },
} as const;

export const THREAT_LABELS: Record<ThreatLevelId, string> = { green: 'Normal', yellow: 'Elevated', orange: 'High', red: 'Severe' };

export function threatLevel({ kevDates, zeroDayDates, now }: {
  kevDates: readonly string[]; // one YYYY-MM-DD per KEV addition
  zeroDayDates: readonly string[]; // one YYYY-MM-DD per zero-day ledger entry
  now: number;
}): { level: ThreatLevelId; kev7d: number; zeroDays7d: number } {
  const today = localDayKey(now);
  const start = new Date(now);
  start.setDate(start.getDate() - 6);
  const first = localDayKey(start);
  const inWindow = (dates: readonly string[]) => dates.filter((d) => d >= first && d <= today).length;

  const kev7d = inWindow(kevDates);
  const zeroDays7d = inWindow(zeroDayDates);
  const { yellow, orange, red } = THREAT_THRESHOLDS;
  const level: ThreatLevelId =
    kev7d >= red.kev || zeroDays7d >= red.zeroDays || (kev7d >= orange.kev && zeroDays7d >= orange.zeroDays) ? 'red'
    : kev7d >= orange.kev || zeroDays7d >= orange.zeroDays ? 'orange'
    : kev7d >= yellow.kev || zeroDays7d >= yellow.zeroDays ? 'yellow'
    : 'green';
  return { level, kev7d, zeroDays7d };
}
