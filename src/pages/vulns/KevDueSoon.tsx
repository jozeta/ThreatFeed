import React, { useMemo } from 'react';
import type { KevEntry } from '../../types';
import { dueLabel, kevDeadlines } from '../../services/intelligence/kevDeadlines';
import { ChartCard } from '../incidents/shared';

interface KevDueSoonProps {
  kev: readonly KevEntry[];
  today: string; // local YYYY-MM-DD
  onOpenCve: (cve: string) => void;
  scope?: string; // e.g. " (shown vendors)", when `kev` is not the whole catalog
}

/** Federal KEV remediation deadlines that are near or recently passed */
export const KevDueSoon: React.FC<KevDueSoonProps> = ({ kev, today, onOpenCve, scope = '' }) => {
  const { overdue, thisWeek, later } = useMemo(() => kevDeadlines(kev, today), [kev, today]);
  const groups = [
    { title: 'Overdue', rows: overdue, color: 'text-rose-600 dark:text-rose-500' },
    { title: 'This week', rows: thisWeek, color: 'text-orange-700 dark:text-orange-500' },
    { title: 'Later', rows: later, color: 'text-theme-text-muted' },
  ].filter((g) => g.rows.length > 0);
  if (groups.length === 0) return null;
  return (
    <ChartCard title={`Due soon${scope}`} note="CISA's remediation deadlines for US federal agencies">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-3">
        {groups.map((g) => (
          <div key={g.title} className="min-w-0">
            <h3 className={`mb-1 text-[11px] font-mono font-bold uppercase tracking-wider ${g.color}`}>{g.title} ({g.rows.length})</h3>
            <ul className="max-h-56 overflow-y-auto text-xs font-mono">
              {g.rows.map(({ entry, daysLeft }) => (
                <li key={entry.cve}>
                  <button onClick={() => onOpenCve(entry.cve)} className="tap-44 w-full flex flex-wrap items-center !justify-start gap-x-1 py-0.5 text-left hover:underline">
                    <span className="font-bold text-accent-readable whitespace-nowrap">{entry.cve}</span>
                    {' · '}
                    <span className="text-theme-text">{entry.vendor} {entry.product}</span>
                    {' · '}
                    <span className={g.color}>{dueLabel(daysLeft)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </ChartCard>
  );
};
