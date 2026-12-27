import React, { useMemo } from 'react';
import { Apple } from 'lucide-react';
import type { AppleRelease, PlatformData } from '../../types/signals';
import { useHashParam } from '../../hooks/useHashRoute';
import { usePagedCount } from '../../hooks/usePagedCount';
import { LoadMoreButton } from '../../components/Common/LoadMoreButton';
import { appleOsOptions, applePatchDays } from '../../services/platformPatches';
import { osEol } from '../../services/eolStatus';
import { chipClass, SectionTitle, selectClass } from '../incidents/shared';
import { StatCards } from './shared';
import { AppleExploitedBadge, BsiBadge, Credits, dayLabel, EolChip, ExternalTextLink, KevBadge, PlatformCveChip } from './platformShared';

/** Apple Patch Day: Apple's security releases (from SOFA) grouped by the day they shipped */
export const ApplePatchesTab: React.FC<{ data: PlatformData; kevIds: ReadonlySet<string>; kevLoaded?: boolean; onOpenCve: (cve: string) => void; onOpenDevices: () => void }> = ({ data, kevIds, kevLoaded = true, onOpenCve, onOpenDevices }) => {
  const options = useMemo(() => appleOsOptions(data.apple), [data.apple]);
  const [osParam, setOs] = useHashParam('os');
  const os = options.find((o) => o === osParam);
  const [onlyParam, setOnly] = useHashParam('only');
  const exploitedOnly = onlyParam === 'exploited';

  const allDays = useMemo(() => applePatchDays(data.apple, kevIds, os), [data.apple, kevIds, os]);
  const days = useMemo(() => (exploitedOnly ? allDays.filter((d) => d.exploited.length || d.kev.length) : allDays), [allDays, exploitedOnly]);
  const { visibleCount, hasMore, remaining, showMore } = usePagedCount(days.length, 12);

  const totals = useMemo(() => {
    const exploited = new Set<string>();
    const kev = new Set<string>();
    let releases = 0;
    for (const d of allDays) {
      releases += d.releases.length;
      d.exploited.forEach((c) => exploited.add(c));
      d.kev.forEach((c) => kev.add(c));
    }
    return { releases, exploited: exploited.size, kev: kev.size };
  }, [allDays]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 font-serif text-lg font-extrabold text-theme-text"><Apple className="w-5 h-5" /> Apple</span>
        <select value={os ?? ''} onChange={(e) => setOs(e.target.value)} className={selectClass} aria-label="Operating system">
          <option value="">All operating systems</option>
          {options.map((o) => <option key={o} value={o}>{o === 'iOS' && !options.includes('iPadOS') ? 'iOS and iPadOS' : o}</option>)}
        </select>
        <button onClick={() => setOnly(exploitedOnly ? '' : 'exploited')} className={chipClass(exploitedOnly)}>Exploited only</button>
        <button onClick={onOpenDevices} className="text-xs font-mono text-theme-accent hover:underline min-h-[44px] sm:[@media(pointer:fine)]:min-h-0">Is my device patched?</button>
      </div>

      <StatCards stats={[
        { label: 'Patch days', value: allDays.length, note: 'in the last 24 months' },
        { label: 'Releases', value: totals.releases, note: os ? `${os} security releases` : 'security releases' },
        { label: 'Exploited (Apple)', value: totals.exploited, note: 'Apple: may have been exploited' },
        kevLoaded ? { label: 'In CISA KEV', value: totals.kev, note: 'fixed CVEs in the KEV catalog' } : { label: 'In CISA KEV', value: '—', note: 'KEV catalog not loaded' },
      ]} />

      <p className="text-[11px] font-mono text-theme-text-muted">
        Two separate signals: <AppleExploitedBadge /> is Apple's own note that an issue may have been exploited; <KevBadge /> means CISA lists the CVE as known exploited.
      </p>

      <div className="space-y-4">
        {days.slice(0, visibleCount).map((day) => (
          <section key={day.date} className="p-4 rounded-lg bg-theme-surface border border-theme-border min-w-0">
            <SectionTitle>{dayLabel(day.date)} · {day.releases.length} release{day.releases.length === 1 ? '' : 's'} · {day.cves} CVE{day.cves === 1 ? '' : 's'}</SectionTitle>
            <ul className="divide-y divide-theme-border/60">
              {day.releases.map((r) => <ReleaseRow key={`${r.os}-${r.version}`} release={r} data={data} kevIds={kevIds} />)}
            </ul>
            {(day.exploited.length > 0 || day.kev.length > 0) && (
              <ul className="flex flex-wrap gap-2 mt-3">
                {[...new Set([...day.exploited, ...day.kev])].map((cve) => (
                  <PlatformCveChip key={cve} cve={cve} onOpenCve={onOpenCve} strong>
                    {day.exploited.includes(cve) && <AppleExploitedBadge />}
                    {kevIds.has(cve) && <KevBadge />}
                  </PlatformCveChip>
                ))}
              </ul>
            )}
          </section>
        ))}
        {days.length === 0 && <p className="py-6 text-xs font-serif italic text-theme-text-muted">{exploitedOnly ? 'No exploited CVEs in these releases.' : 'No Apple security releases in the data yet.'}</p>}
        {hasMore && <LoadMoreButton remaining={remaining} onClick={showMore} />}
      </div>

      <Credits items={['sofa', 'eol']} updated={data.updates.apple} />
    </div>
  );
};

const ReleaseRow: React.FC<{ release: AppleRelease; data: PlatformData; kevIds: ReadonlySet<string> }> = ({ release: r, data, kevIds }) => {
  const eol = osEol(data.eol, r.os, r.version);
  const kev = r.cves.filter((c) => kevIds.has(c)).length;
  return (
    <li className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono">
      <span className="font-serif text-sm font-bold text-theme-text">{r.name}</span>
      {r.bsi && <BsiBadge />}
      {eol?.eol && <EolChip entry={eol} />}
      <span className="text-theme-text-muted">{r.cves.length ? `${r.cves.length} CVE${r.cves.length === 1 ? '' : 's'}` : 'no CVEs listed'}</span>
      {r.exploited.length > 0 && <span className="text-rose-600 dark:text-rose-400 font-bold">{r.exploited.length} exploited (Apple)</span>}
      {kev > 0 && <span className="text-rose-600 dark:text-rose-400">{kev} in KEV</span>}
      {r.url && <ExternalTextLink href={r.url}>Apple advisory</ExternalTextLink>}
    </li>
  );
};
