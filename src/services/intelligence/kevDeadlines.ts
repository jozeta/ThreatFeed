import type { KevEntry } from '../../types';

export interface KevDeadline {
  entry: KevEntry;
  daysLeft: number; // calendar days until the federal due date; negative once it has passed
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Both days are read as UTC midnight, so a DST change can't add or remove part of a day
const dayNumber = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
};

/**
 * KEV entries by federal due date, soonest (most overdue) first: overdue ones added in the last `recentDays` days,
 * those due today through a week ahead, and those due later within 30 days. `today` is a local YYYY-MM-DD.
 */
export function kevDeadlines(kev: readonly KevEntry[], today: string, recentDays = 90) {
  const now = dayNumber(today);
  const overdue: KevDeadline[] = [];
  const thisWeek: KevDeadline[] = [];
  const later: KevDeadline[] = [];
  for (const entry of kev) {
    if (!entry.dueDate) continue;
    const daysLeft = dayNumber(entry.dueDate) - now;
    if (daysLeft < 0) {
      if (now - dayNumber(entry.dateAdded) <= recentDays) overdue.push({ entry, daysLeft });
    } else if (daysLeft <= 7) thisWeek.push({ entry, daysLeft });
    else if (daysLeft <= 30) later.push({ entry, daysLeft });
  }
  for (const list of [overdue, thisWeek, later]) list.sort((a, b) => a.daysLeft - b.daysLeft);
  return { overdue, thisWeek, later };
}

export function dueLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'due today';
  if (daysLeft === 1) return 'due tomorrow';
  if (daysLeft > 1) return `due in ${daysLeft} days`;
  return daysLeft === -1 ? '1 day overdue' : `${-daysLeft} days overdue`;
}
