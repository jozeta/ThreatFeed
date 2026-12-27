import React, { useMemo } from 'react';
import { Smartphone } from 'lucide-react';
import type { AndroidCve, PlatformData } from '../../types/signals';
import { useHashParam } from '../../hooks/useHashRoute';
import { androidMonthCveCount, androidMonthSummary } from '../../services/platformPatches';
import { BarList, ChartCard, SectionTitle, selectClass } from '../incidents/shared';
import { SeverityPill, StatCards } from './shared';
import { Credits, EolChip, ExternalTextLink, KevBadge, monthLabel, PlatformCveChip } from './platformShared';

const PixelBadge = () => (
  <span className="inline-block px-1 rounded border border-theme-border text-[9px] font-bold uppercase text-theme-text-muted whitespace-nowrap" title="From the Pixel Update Bulletin (Pixel phones only)">Pixel</span>
);

const cveNote = (c: AndroidCve) => [c.component, c.type].filter(Boolean).join(' · ');

const SHOWN_COMPONENTS = 10;
// "Android 12.1 'Snow Cone v2' (aka 12L)" → "Android 12.1"
const androidName = (label: string) => label.replace(/\s*\(.*\)\s*$/, '').replace(/\s*'[^']*'\s*$/, '');

/** Android Patch Day: one month of the Android Security Bulletin and the Pixel Update Bulletin (from OSV) */
export const AndroidPatchesTab: React.FC<{ data: PlatformData; kevIds: ReadonlySet<string>; kevLoaded?: boolean; onOpenCve: (cve: string) => void; onOpenDevices: () => void }> = ({ data, kevIds, kevLoaded = true, onOpenCve, onOpenDevices }) => {
  const months = data.android;
  const [monthParam, setMonth] = useHashParam('month');
  const bulletin = months.find((m) => m.month === monthParam) ?? months[0];
  const s = useMemo(() => androidMonthSummary(bulletin, kevIds), [bulletin, kevIds]);
  const versions = useMemo(() => data.eol.filter((e) => e.product === 'android').slice(0, 8), [data.eol]);
  const pct = (n: number) => (s.total ? `${Math.round((n / s.total) * 100)}% of the month` : '');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 font-serif text-lg font-extrabold text-theme-text"><Smartphone className="w-5 h-5" /> Android</span>
        <select value={bulletin.month} onChange={(e) => setMonth(e.target.value === months[0].month ? '' : e.target.value)} className={selectClass} aria-label="Android bulletin month">
          {months.map((m) => <option key={m.month} value={m.month}>{monthLabel(m.month)} ({androidMonthCveCount(m)})</option>)}
        </select>
        <ExternalTextLink href={bulletin.url}>Android Security Bulletin</ExternalTextLink>
        {bulletin.pixelUrl && <ExternalTextLink href={bulletin.pixelUrl}>Pixel Update Bulletin</ExternalTextLink>}
        <button onClick={onOpenDevices} className="text-xs font-mono text-theme-accent hover:underline min-h-[44px] sm:[@media(pointer:fine)]:min-h-0">Is my device patched?</button>
      </div>

      {s.partial && (
        <p className="p-3 rounded border border-amber-500/40 bg-amber-500/5 text-xs font-serif text-theme-text">
          Only {s.total} CVE{s.total === 1 ? '' : 's'} listed for {monthLabel(bulletin.month)}. Google now lists only high-risk issues in the monthly bulletin;
          the rest ship in larger, less frequent releases, so a short month doesn't mean little was fixed.
        </p>
      )}

      <StatCards stats={[
        { label: 'CVEs', value: s.total, note: `${s.asb} Android bulletin · ${s.pixel} Pixel` },
        { label: 'Critical', value: s.critical.length, note: pct(s.critical.length) },
        kevLoaded ? { label: 'In CISA KEV', value: s.kev.length, note: 'known exploited' } : { label: 'In CISA KEV', value: '—', note: 'KEV catalog not loaded' },
        { label: 'Patch levels', value: s.patchLevels.length, note: s.patchLevels.join(', ') },
      ]} />

      {s.kev.length > 0 && (
        <div>
          <SectionTitle>In CISA KEV ({s.kev.length})</SectionTitle>
          <ul className="flex flex-wrap gap-2">
            {s.kev.map((c) => (
              <PlatformCveChip key={c.id} cve={c.id} onOpenCve={onOpenCve} note={cveNote(c)} strong>
                <KevBadge />{c.pixel && <PixelBadge />}
              </PlatformCveChip>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[11px] font-mono text-theme-text-muted">
        The bulletin data from OSV has no exploitation flag, so exploited here means listed in CISA's KEV catalog. Google's own "may be under limited, targeted exploitation" notes are on the bulletin page.
      </p>

      <div className="grid gap-4 md:grid-cols-3">
        <ChartCard title="By severity">
          <BarList rows={s.bySeverity.map(([k, n]) => ({ key: k, label: k, value: n }))} />
        </ChartCard>
        <ChartCard title="By type" note="EoP: elevation of privilege · RCE: remote code execution · ID: information disclosure · DoS: denial of service">
          <BarList rows={s.byType.map(([k, n]) => ({ key: k, label: k, value: n }))} color="bg-orange-500/70" />
        </ChartCard>
        <ChartCard title="By component" note={s.byComponent.length > SHOWN_COMPONENTS ? `Top ${SHOWN_COMPONENTS} of ${s.byComponent.length}` : undefined}>
          <BarList rows={s.byComponent.slice(0, SHOWN_COMPONENTS).map(([k, n]) => ({ key: k, label: <span title={k}>{k}</span>, value: n }))} color="bg-sky-500/70" />
        </ChartCard>
      </div>

      <div>
        <SectionTitle>Critical ({s.critical.length})</SectionTitle>
        {s.critical.length ? (
          <ul className="flex flex-wrap gap-2">
            {s.critical.map((c) => (
              <PlatformCveChip key={c.id} cve={c.id} onOpenCve={onOpenCve} note={cveNote(c)}>
                <SeverityPill severity="critical" />{kevIds.has(c.id) && <KevBadge />}{c.pixel && <PixelBadge />}
              </PlatformCveChip>
            ))}
          </ul>
        ) : (
          <p className="text-xs font-serif italic text-theme-text-muted">No Critical CVEs this month.</p>
        )}
      </div>

      {versions.length > 0 && (
        <div>
          <SectionTitle>Android versions</SectionTitle>
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-mono text-theme-text">
            {versions.map((v) => <li key={v.cycle} className="flex items-center gap-1.5">{androidName(v.label)} <EolChip entry={v} /></li>)}
          </ul>
          <p className="mt-2 text-[10px] font-mono text-theme-text-muted">Whether Google still ships security fixes for the version. Phone makers decide for their own devices.</p>
        </div>
      )}

      <Credits items={['osv', 'eol']} updated={data.updates.android} />
    </div>
  );
};
