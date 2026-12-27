import React, { useId, useMemo } from 'react';
import { StackedBars } from '../../components/charts/StackedBars';
import { zeroDayLedger, ZeroDayPlatform } from '../../services/intelligence/zeroDays';
import type { KevEntry } from '../../types';
import type { AppleRelease, CveSignals } from '../../types/signals';
import { localDayKey } from '../../utils/date';
import { SectionTitle } from '../incidents/shared';
import { CveButton } from './shared';

// In stacking order; the fills are told apart with colour vision deficiencies too, in both themes
const PLATFORMS: { id: ZeroDayPlatform; name: string; fill: string }[] = [
  { id: 'apple', name: 'Apple', fill: 'fill-sky-500' },
  { id: 'android', name: 'Android', fill: 'fill-emerald-600' },
  { id: 'chrome', name: 'Chrome', fill: 'fill-orange-600' },
  { id: 'microsoft', name: 'Microsoft', fill: 'fill-violet-500' },
];

/** Exploited CVEs per year and platform, with this year's CVEs listed */
export const ZeroDayLedger: React.FC<{
  kev: readonly KevEntry[];
  signals: CveSignals | null;
  apple: readonly AppleRelease[];
  onOpenCve: (cve: string) => void;
  now: number;
  loading?: boolean; // the signals or the Apple releases aren't in yet: KEV-only counts would read as complete
  failed?: string[]; // what couldn't be loaded, so the counts are incomplete
}> = ({ kev, signals, apple, onOpenCve, now, loading = false, failed = [] }) => {
  const { entries, years } = useMemo(() => zeroDayLedger({ kev, signals, apple }), [kev, signals, apple]);
  const headingId = useId();
  const thisYear = localDayKey(now).slice(0, 4);
  const current = entries.filter((e) => e.date.startsWith(thisYear));
  const yearRows = years.some((y) => y.year === thisYear) ? years : [...years, { year: thisYear, apple: 0, android: 0, chrome: 0, microsoft: 0 }];

  return (
    <div className="p-4 rounded-lg bg-theme-surface border border-theme-border min-w-0 space-y-4">
      <SectionTitle><span id={headingId}>Zero-days per year</span></SectionTitle>
      {/* Always there, so screen readers hear its text change */}
      <p
        role="status"
        className={loading ? 'text-xs font-mono text-theme-text-muted animate-pulse'
          : failed.length > 0 ? 'p-3 rounded border border-amber-500/40 bg-amber-500/5 text-xs font-serif text-theme-text' : 'sr-only'}
      >
        {loading ? 'Loading zero-day data…' : failed.length > 0 ? `Couldn't load ${failed.join(' and ')}; counts are incomplete.` : ''}
      </p>
      {!loading && (
        <>
          <div>
            <StackedBars
              ariaLabel="Exploited CVEs per year for Apple, Android, Chrome and Microsoft"
              unit="CVEs"
              buckets={yearRows.map((y) => ({
                label: y.year,
                short: y.year,
                segments: PLATFORMS.map((p) => ({ name: p.name, value: y[p.id], className: p.fill })),
              }))}
            />
          </div>

          <div className="overflow-x-auto">
            <table aria-labelledby={headingId} className="w-full text-xs font-mono tabular-nums">
              <thead>
                <tr className="text-theme-text-muted uppercase sm:tracking-wider border-b border-theme-border">
                  <th scope="col" className="py-2 pr-1.5 sm:pr-3 font-semibold text-left">Year</th>
                  {PLATFORMS.map((p) => <th key={p.id} scope="col" className="py-2 pr-1.5 sm:pr-3 font-semibold text-right">{p.name}</th>)}
                  <th scope="col" className="py-2 font-semibold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-theme-border">
                {yearRows.map((y) => (
                  <tr key={y.year}>
                    <th scope="row" className="py-1.5 pr-1.5 sm:pr-3 text-left font-semibold">{y.year}</th>
                    {PLATFORMS.map((p) => <td key={p.id} className="py-1.5 pr-1.5 sm:pr-3 text-right">{y[p.id]}</td>)}
                    <td className="py-1.5 text-right font-bold">{PLATFORMS.reduce((sum, p) => sum + y[p.id], 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-theme-text mb-2">This year ({thisYear})</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {PLATFORMS.map((p) => {
                const rows = current.filter((e) => e.platform === p.id);
                return (
                  <div key={p.id} className="min-w-0">
                    <h4 className="font-mono text-[11px] uppercase text-theme-text-muted mb-1">{p.name} ({rows.length})</h4>
                    {rows.length === 0 ? <p className="text-xs font-mono text-theme-text-muted">None</p> : (
                      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {rows.map((e) => <li key={e.cve}><CveButton cve={e.cve} onOpen={onOpenCve} className="tap-44 !text-accent-readable" /></li>)}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      <p className="text-[10px] font-mono text-theme-text-muted">
        KEV started in November 2021 with a backlog, so 2021–2022 include older CVEs. Android counts come from KEV only; the Android bulletins don't mark exploited CVEs.
      </p>
    </div>
  );
};
