import React, { useMemo } from 'react';
import { useHashParam } from '../../hooks/useHashRoute';
import { Article, CveRecord, ExploitInfo, NvdStats } from '../../types';
import { formatRelativeTime } from '../../utils/date';
import { usePagedCount } from '../../hooks/usePagedCount';
import { LoadMoreButton } from '../../components/Common/LoadMoreButton';
import { BarList, ChartCard, chipClass, SectionTitle } from '../incidents/shared';
import { StackedBars } from '../../components/charts/StackedBars';
import { RankedBars } from '../../components/charts/RankedBars';
import { criticalPerDayByCweFamily } from '../../services/charts/figures';
import { CVSS_BANDS } from '../../services/intelligence/vulns';
import { CveButton, CweChip, cweLabel, EpssValue, ExploitBadges, SEVERITY_FILL, SsvcBadge, StatCards, vectorText } from './shared';
import { useCveSignals } from '../../hooks/useCveSignals';
import { ExploitedFlag, ScoredPill, TrendingBadge } from './signals';
import { Search } from 'lucide-react';

interface NewCvesTabProps {
  stats: NvdStats;
  notable: CveRecord[]; // critical CVEs, newest first
  kevIds: Set<string>;
  news: Map<string, Article[]>;
  exploits: Record<string, ExploitInfo>;
  cweNames: Record<string, string>;
  onOpenCve: (cve: string) => void;
}

const SSVC_LABELS: Record<string, string> = { active: 'Actively exploited', poc: 'Proof of concept', none: 'No known exploitation' };

export const NewCvesTab: React.FC<NewCvesTabProps> = ({ stats, notable, kevIds, news, exploits, cweNames, onOpenCve }) => {
  const [query, setQuery] = useHashParam('q');
  const [cwe, setCwe] = useHashParam('cwe');
  const [assigner, setAssigner] = useHashParam('cna');
  // Exploited-elsewhere flags, Exploit-DB IDs and trending (data/cve-signals.json), when the file loads
  const signals = useCveSignals().data;
  const totals = useMemo(() => stats.daily.reduce(
    (t, d) => ({ critical: t.critical + d.critical, high: t.high + d.high, medium: t.medium + d.medium, low: t.low + d.low, unscored: t.unscored + d.unscored }),
    { critical: 0, high: 0, medium: 0, low: 0, unscored: 0 }
  ), [stats]);
  const days = stats.daily.length;
  // Bands from the NVD day counts, which cover every new CVE (the CVE lists only hold the critical and high ones)
  const bands = CVSS_BANDS.flatMap((b) => (b.id === 'unscored' ? [] : [{ label: b.label, value: totals[b.id] }]));
  const nowMinute = Math.floor(Date.now() / 60_000) * 60_000;
  const criticalByCwe = useMemo(() => criticalPerDayByCweFamily(notable, nowMinute, days), [notable, nowMinute, days]);

  const rows = useMemo(() => {
    const q = query.toLowerCase();
    return notable.filter((r) =>
      (!cwe || r.cwe === cwe) &&
      (!assigner || r.assigner === assigner) &&
      (!q || `${r.id} ${r.description ?? ''} ${r.assigner ?? ''} ${r.cwe ?? ''}`.toLowerCase().includes(q)));
  }, [notable, query, cwe, assigner]);
  const { visibleCount, hasMore, remaining, showMore } = usePagedCount(rows.length, 50);

  return (
    <div className="space-y-6">
      <StatCards stats={[
        { label: `Published (${days} days)`, value: stats.total, note: `≈ ${Math.round(stats.total / days)} per day` },
        { label: 'Critical (≥ 9.0)', value: totals.critical, note: stats.total ? `${((totals.critical / stats.total) * 100).toFixed(1)}%` : '' },
        { label: 'High (7.0–8.9)', value: totals.high, note: stats.total ? `${((totals.high / stats.total) * 100).toFixed(1)}%` : '' },
        { label: 'Not yet scored', value: totals.unscored, note: stats.total ? `${Math.round((totals.unscored / stats.total) * 100)}% waiting for a CVSS score` : '' },
      ]} />

      <div className="p-4 rounded-lg bg-theme-surface border border-theme-border">
        <SectionTitle>CVEs published per day, by CVSS severity</SectionTitle>
        <StackedBars
          ariaLabel={`CVEs published per day over the last ${days} days`}
          unit="CVEs"
          buckets={stats.daily.map((d) => ({
            label: d.date,
            short: d.date.slice(5),
            segments: [
              { name: 'critical', value: d.critical, className: SEVERITY_FILL.critical },
              { name: 'high', value: d.high, className: SEVERITY_FILL.high },
              { name: 'medium', value: d.medium, className: SEVERITY_FILL.medium },
              { name: 'low', value: d.low, className: SEVERITY_FILL.low },
              { name: 'unscored', value: d.unscored, className: SEVERITY_FILL.unscored },
            ],
          }))}
        />
        <p className="mt-2 text-[10px] font-mono text-theme-text-muted">Today is partial. Recent CVEs often have no score yet while NVD and the CNA work through them.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ChartCard title={`CVSS bands (${days} days)`} note={`Scored CVEs only; ${totals.unscored.toLocaleString()} more are waiting for a score`}>
          <RankedBars title={`New CVEs by CVSS band over the last ${days} days`} data={bands} color="fill-rose-500" format={(n) => n.toLocaleString()} />
        </ChartCard>
        <ChartCard title={`Critical CVEs per day, by weakness (${days} days)`}>
          <StackedBars ariaLabel={`Critical CVEs published per day over the last ${days} days, by CWE family`} unit="critical CVEs" buckets={criticalByCwe} />
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <aside className="space-y-6">
          <div>
            <SectionTitle>Weaknesses (CWE)</SectionTitle>
            <BarList color="bg-sky-500/70" rows={stats.cwes.slice(0, 10).map(([c, n]) => ({ key: c, label: cweLabel(c, cweNames), value: n, active: cwe === c, onClick: () => setCwe(cwe === c ? '' : c) }))} />
          </div>
          <div>
            <SectionTitle>Assigned by (CNA)</SectionTitle>
            <BarList color="bg-amber-500/70" rows={stats.assigners.slice(0, 10).map(([a, n]) => ({ key: a, label: a, value: n, active: assigner === a, onClick: () => setAssigner(assigner === a ? '' : a) }))} />
          </div>
          {stats.attackVectors && (
            <div>
              <SectionTitle>Attack vector</SectionTitle>
              <BarList color="bg-violet-500/70" rows={stats.attackVectors.map(([v, n]) => ({ key: v, label: v, value: n }))} />
              {stats.remoteNoAuth !== undefined && (
                <p className="mt-2 text-[11px] font-mono text-theme-text-muted"><strong className="text-rose-500">{stats.remoteNoAuth}</strong> exploitable remotely with no login and no user interaction</p>
              )}
            </div>
          )}
          {stats.ssvcExploitation && stats.ssvcExploitation.length > 0 && (
            <div>
              <SectionTitle>CISA exploitation rating</SectionTitle>
              <BarList color="bg-rose-500/70" rows={stats.ssvcExploitation.map(([e, n]) => ({ key: e, label: SSVC_LABELS[e] ?? e, value: n }))} />
              <p className="mt-2 text-[10px] font-mono text-theme-text-muted">CISA's SSVC assessment, for the CVEs it has rated</p>
            </div>
          )}
          <p className="text-[10px] font-mono text-theme-text-muted">Counts cover every new CVE; click a weakness or CNA to filter the critical list.</p>
        </aside>

        <div className="lg:col-span-3 overflow-x-auto space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SectionTitle>Critical CVEs ({rows.length})</SectionTitle>
              {cwe && <button onClick={() => setCwe('')} className={chipClass(true)}>{cwe} ×</button>}
              {assigner && <button onClick={() => setAssigner('')} className={chipClass(true)}>{assigner} ×</button>}
            </div>
            <label className="flex items-center gap-1.5 bg-theme-card border border-theme-border rounded px-2 sm:[@media(pointer:fine)]:py-1.5 text-xs">
              <Search className="w-3.5 h-3.5 text-theme-text-muted" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="CVE, product, CWE…" className="bg-transparent font-mono text-theme-text focus:outline-none w-36 min-h-[44px] sm:[@media(pointer:fine)]:min-h-0" />
            </label>
          </div>
          <ul className="md:hidden divide-y divide-theme-border/60 text-xs">
            {rows.slice(0, visibleCount).map((r) => (
              <li key={r.id} className="py-2.5 space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <CveButton cve={r.id} onOpen={onOpenCve} />
                  <ScoredPill score={r.score} severity={r.severity} scoreSource={r.scoreSource} nvdStatus={r.nvdStatus} />
                  {r.epss !== undefined && <span className="text-theme-text-muted">EPSS <EpssValue epss={r.epss} /></span>}
                  {kevIds.has(r.id) && <span className="px-1 rounded bg-rose-600 text-white text-[9px] font-bold uppercase">KEV</span>}
                  <ExploitedFlag cve={r.id} signals={signals} ssvc={r.ssvc} inKev={kevIds.has(r.id)} />
                  <TrendingBadge cve={r.id} signals={signals} />
                  <ExploitBadges info={exploits[r.id]} edb={signals?.exploitDb[r.id]} />
                  <SsvcBadge ssvc={r.ssvc} />
                </div>
                <p className="font-serif text-theme-text">{r.description}</p>
                <p className="font-mono text-[11px] text-theme-text-muted">
                  {formatRelativeTime(r.published)}{r.assigner && ` · ${r.assigner}`}{r.cwe && <> · <CweChip cwe={r.cwe} name={cweNames[r.cwe]} /></>}{news.get(r.id)?.length ? ` · ${news.get(r.id)!.length} articles` : ''}
                </p>
              </li>
            ))}
          </ul>
          <table className="hidden md:table w-full text-xs font-mono">
            <thead>
              <tr className="text-left text-theme-text-muted uppercase tracking-wider border-b border-theme-border">
                <th className="py-2 pr-3 font-semibold">Published</th>
                <th className="py-2 pr-3 font-semibold">CVE</th>
                <th className="py-2 pr-3 font-semibold">CVSS</th>
                <th className="py-2 pr-3 font-semibold">Description</th>
                <th className="py-2 pr-3 font-semibold">EPSS</th>
                <th className="py-2 pr-3 font-semibold">Exploit</th>
                <th className="py-2 pr-3 font-semibold">News</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-theme-border/60">
              {rows.slice(0, visibleCount).map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="py-2 pr-3 whitespace-nowrap text-theme-text-muted">{formatRelativeTime(r.published)}</td>
                  <td className="py-2 pr-3">
                    <CveButton cve={r.id} onOpen={onOpenCve} />
                    {kevIds.has(r.id) && <span className="block text-[9px] font-bold text-rose-500 uppercase">in KEV</span>}
                    <span className="flex flex-wrap gap-1 mt-0.5"><ExploitedFlag cve={r.id} signals={signals} ssvc={r.ssvc} inKev={kevIds.has(r.id)} /><TrendingBadge cve={r.id} signals={signals} /></span>
                  </td>
                  <td className="py-2 pr-3"><ScoredPill score={r.score} severity={r.severity} scoreSource={r.scoreSource} nvdStatus={r.nvdStatus} /></td>
                  <td className="py-2 pr-3 font-serif text-theme-text">
                    {r.description}
                    {(r.assigner || r.cwe || r.vector) && (
                      <span className="block font-mono text-[10px] text-theme-text-muted">
                        {r.assigner}
                        {r.cwe && <>{r.assigner && ' · '}<CweChip cwe={r.cwe} name={cweNames[r.cwe]} />{cweNames[r.cwe] && ` ${cweNames[r.cwe]}`}</>}
                        {vectorText(r.vector) && <>{(r.assigner || r.cwe) && ' · '}{vectorText(r.vector)}</>}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3"><EpssValue epss={r.epss} /></td>
                  <td className="py-2 pr-3"><div className="flex flex-col gap-1 items-start"><ExploitBadges info={exploits[r.id]} edb={signals?.exploitDb[r.id]} /><SsvcBadge ssvc={r.ssvc} /></div></td>
                  <td className="py-2 pr-3 text-theme-text-muted">{news.get(r.id)?.length || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="py-6 text-xs font-serif italic text-theme-text-muted">No critical CVEs match.</p>}
          {hasMore && <LoadMoreButton remaining={remaining} onClick={showMore} />}
        </div>
      </div>
    </div>
  );
};
