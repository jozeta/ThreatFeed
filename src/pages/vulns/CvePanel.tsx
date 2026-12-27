import React, { useEffect, useMemo, useState } from 'react';
import { Article, CveTriage, KevRemovedData, MsrcData, VulnData, OpenArticle } from '../../types';
import type { CveSignals, PlatformData } from '../../types/signals';
import { exploitedSources, firstSeenExploited, kevLagDays } from '../../services/intelligence/exploited';
import { buildCveTimeline } from '../../services/intelligence/cveTimeline';
import { exploitDbUrl } from '../../services/intelligence/signalLinks';
import { CveTimelineList, ExploitedSourceChips, PlatformChips, ScoreFact, TrendingBadge } from './signals';
import { nvdUrl } from '../../services/intelligence/vulns';
import { fetchCveDescription } from '../../services/intelligence/cvss';
import { fetchEpssHistory } from '../../services/intelligence/cveWatch';
import { buildHash } from '../../hooks/useHashRoute';
import { Sparkline } from '../../components/Common/Sparkline';
import { EntityLink, EntityText } from '../../components/EntityText';
import { formatRelativeTime } from '../../utils/date';
import { SectionTitle } from '../incidents/shared';
import { CweChip, EpssValue, ExploitBadges, SsvcBadge, vectorText } from './shared';
import { PanelCloseButton, SidePanel } from '../../components/Common/SidePanel';
import { TriageControl } from './TriageControl';
import { ExternalLink, Skull, Star } from 'lucide-react';

interface CvePanelProps {
  cve: string;
  vulns: VulnData | null;
  signals?: CveSignals | null; // data/cve-signals.json, when loaded
  platforms?: PlatformData | null; // data/platforms.json, when loaded
  msrc?: MsrcData | null; // Patch Tuesday data, when another view loaded it
  kevRemoved?: KevRemovedData | null; // data/kev-removed.json, when loaded
  news: Article[]; // articles mentioning this CVE, newest first
  watched: boolean;
  onToggleWatch: () => void;
  triage?: CveTriage; // the active triage status
  onTriage?: (next: CveTriage) => void; // without it, no status control
  onOpenArticle: OpenArticle;
  onClose: () => void;
}

/** Everything the app knows about one CVE: KEV entry, CVSS, EPSS, advisories and news coverage. */
export const CvePanel: React.FC<CvePanelProps> = ({ cve, vulns, signals = null, platforms = null, msrc = null, kevRemoved = null, news, watched, onToggleWatch, triage, onTriage, onOpenArticle, onClose }) => {
  const kev = vulns?.kev.find((k) => k.cve === cve);
  const removedFromKev = !vulns || kev ? undefined : kevRemoved?.removed.find((r) => r.cve === cve);
  const nvd = vulns?.notable.find((r) => r.id === cve);
  const advisories = vulns?.advisories.filter((a) => a.cve === cve) ?? [];
  const epss = kev?.epss ?? nvd?.epss ?? vulns?.epssTop.find((e) => e.cve === cve)?.epss;
  const exploit = vulns?.exploits?.[cve];
  const groups = vulns?.cveGroups?.[cve] ?? [];
  const vector = kev?.vector ?? nvd?.vector;
  const ssvc = kev?.ssvc ?? nvd?.ssvc;
  const products = kev?.products ?? nvd?.products ?? [];
  const cwes = kev?.cwes ?? (nvd?.cwe ? [nvd.cwe] : []);
  const edb = signals?.exploitDb[cve] ?? [];
  const exploited = useMemo(() => exploitedSources(cve, { kev, ssvc, signals, platforms }), [cve, kev, ssvc, signals, platforms]);
  const firstExploited = firstSeenExploited(exploited);
  const kevLag = kevLagDays(exploited);
  const timeline = useMemo(
    () => buildCveTimeline({ cve, published: nvd?.published ?? kev?.published, exploited, msrc, platforms, news }),
    [cve, nvd?.published, kev?.published, exploited, msrc, platforms, news]
  );

  // EPSS over the last 30 days, straight from FIRST: a rising line is an early warning
  const [history, setHistory] = useState<{ date: string; epss: number }[]>([]);
  useEffect(() => {
    let cancelled = false;
    setHistory([]);
    fetchEpssHistory(cve).then((points) => { if (!cancelled) setHistory(points); });
    return () => { cancelled = true; };
  }, [cve]);

  // KEV entries carry no description (it would double the data file); NVD supplies one on demand
  const [description, setDescription] = useState<string | null | undefined>(nvd?.description);
  useEffect(() => {
    if (nvd?.description) return;
    let cancelled = false;
    setDescription(undefined);
    fetchCveDescription(cve).then((text) => { if (!cancelled) setDescription(text); });
    return () => { cancelled = true; };
  }, [cve, nvd?.description]);

  const trend = history.length >= 2 ? history[history.length - 1].epss - history[0].epss : 0;
  const facts: [string, React.ReactNode][] = [
    ['EPSS (30-day exploitation probability)', (
      <span className="inline-flex items-center gap-2">
        <EpssValue epss={epss ?? history[history.length - 1]?.epss} />
        {history.length >= 2 && (
          <span className="inline-flex items-center gap-1" title={`EPSS ${history[0].date} → ${history[history.length - 1].date}`}>
            <Sparkline values={history.map((p) => p.epss)} width={70} className={trend > 0.02 ? 'text-rose-500' : 'text-theme-accent'} />
            {Math.abs(trend) >= 0.005 && <span className={trend > 0 ? 'text-rose-500' : 'text-emerald-500'}>{trend > 0 ? '+' : ''}{(trend * 100).toFixed(1)} pts</span>}
          </span>
        )}
      </span>
    )],
    ...(nvd || kev
      ? [['CVSS', <ScoreFact score={nvd?.score ?? kev?.cvss} severity={nvd?.severity} scoreSource={nvd?.scoreSource ?? kev?.scoreSource} nvdStatus={nvd?.nvdStatus ?? kev?.nvdStatus} />] as [string, React.ReactNode]]
      : []),
    ...(kev ? [
      ['Added to KEV', kev.dateAdded] as [string, React.ReactNode],
      ['Federal due date', kev.dueDate ?? '—'] as [string, React.ReactNode],
    ] : []),
    ...(removedFromKev ? [['KEV', `Removed from KEV on ${removedFromKev.removedOn}`] as [string, React.ReactNode]] : []),
    ...(cwes.length ? [['Weakness', <span>{cwes.map((c) => (
      <span key={c} className="block"><CweChip cwe={c} name={vulns?.cweNames?.[c]} />{vulns?.cweNames?.[c] && <span className="text-theme-text-muted"> {vulns.cweNames[c]}</span>}</span>
    ))}</span>] as [string, React.ReactNode]] : []),
    ...(vectorText(vector) ? [['Attack', <span title={vector}>{vectorText(vector)}</span>] as [string, React.ReactNode]] : []),
    ...(ssvc ? [['CISA SSVC', <span className="inline-flex flex-wrap items-center gap-1"><SsvcBadge ssvc={ssvc} inKev={Boolean(kev)} />{ssvc.impact && <span className="text-theme-text-muted">impact: {ssvc.impact}</span>}</span>] as [string, React.ReactNode]] : []),
    ...(products.length ? [['Affected products', <span>{products.join(', ')}</span>] as [string, React.ReactNode]] : []),
    ...(nvd?.assigner ? [['Assigned by', nvd.assigner] as [string, React.ReactNode]] : []),
  ];

  // Stacked by where ?cve= comes in the URL (PanelLevel): on top of the panel it was opened from
  return (
    <SidePanel onClose={onClose} title={cve}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-mono text-2xl font-extrabold text-theme-text">{cve}</h2>
          {kev && <p className="font-serif text-sm font-bold text-theme-text mt-1"><EntityText text={kev.name} /></p>}
          <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-mono font-bold uppercase">
            {kev && <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white">Known exploited (CISA KEV)</span>}
            {kev?.ransomware && <span className="px-1.5 py-0.5 rounded bg-theme-text text-theme-bg inline-flex items-center gap-1"><Skull className="w-3 h-3" /> Used by ransomware</span>}
            {kev && <PlatformChips entry={kev} />}
            <TrendingBadge cve={cve} signals={signals} />
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onToggleWatch}
            aria-pressed={watched}
            title={watched ? 'Stop watching this CVE' : 'Watch: get alerts when it lands in KEV, its EPSS jumps or new articles mention it'}
            className={`tap-44 flex items-center gap-1 px-2 py-1 rounded border text-xs font-mono font-bold transition-colors ${watched ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300' : 'border-theme-border text-theme-text-muted hover:text-theme-text'}`}
          >
            <Star className={`w-3.5 h-3.5 ${watched ? 'fill-current' : ''}`} /> {watched ? 'Watching' : 'Watch'}
          </button>
          <PanelCloseButton />
        </div>
      </div>

      {onTriage && <TriageControl key={cve} cve={cve} triage={triage} onChange={onTriage} />}

      {description === undefined
        ? <p className="text-xs font-mono text-theme-text-muted animate-pulse">Loading description from NVD…</p>
        : description && <p className="text-sm font-serif text-theme-text leading-relaxed"><EntityText text={description} /></p>}
      {kev && <p className="text-xs font-mono text-theme-text-muted"><EntityLink entity={{ kind: 'vendor', id: kev.vendor }} className="font-bold text-theme-text">{kev.vendor}</EntityLink> · {kev.product}</p>}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-mono">
        {facts.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-theme-text-muted">{label}</dt>
            <dd className="text-theme-text">{value}</dd>
          </React.Fragment>
        ))}
      </dl>

      {exploited.length > 0 && (
        <div>
          <SectionTitle>Exploited in the wild</SectionTitle>
          <ExploitedSourceChips sources={exploited} />
          {(firstExploited || kevLag !== undefined) && (
            <p className="mt-2 text-[11px] font-mono text-theme-text-muted">
              {firstExploited && <>First seen exploited <strong className="text-theme-text">{firstExploited}</strong></>}
              {kevLag !== undefined && <> · CISA KEV listed it {kevLag} day{kevLag === 1 ? '' : 's'} later</>}
            </p>
          )}
          {exploited.some((e) => e.source === 'vulncheck' || e.source === 'euvd') && (
            <p className="mt-1 text-[10px] font-mono text-theme-text-muted">
              Sources: {exploited.filter((e) => e.source === 'vulncheck' || e.source === 'euvd').map((e) => e.label).join(' · ')}
            </p>
          )}
        </div>
      )}

      {(exploit || edb.length > 0) && (
        <div>
          <SectionTitle>Public exploit code</SectionTitle>
          <div className="mb-2"><ExploitBadges info={exploit} edb={edb} /></div>
          <ul className="space-y-1 text-xs font-mono">
            {exploit?.msf?.map((m) => (
              <li key={m}>
                <a href={`https://github.com/rapid7/metasploit-framework/blob/master/modules/${m}.rb`} target="_blank" rel="noopener noreferrer" className="tap-44 !justify-start text-theme-accent hover:underline inline-flex items-center gap-1">
                  Metasploit: {m} <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            ))}
            {exploit?.nuclei && (
              <li>
                <a href={`https://github.com/projectdiscovery/nuclei-templates/blob/main/${exploit.nuclei}`} target="_blank" rel="noopener noreferrer" className="tap-44 !justify-start text-theme-accent hover:underline inline-flex items-center gap-1">
                  Nuclei detection template <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            )}
            {exploit?.pocUrls?.map((u) => (
              <li key={u}>
                <a href={u} target="_blank" rel="noopener noreferrer nofollow" className="tap-44 !justify-start text-theme-accent hover:underline inline-flex items-center gap-1">
                  PoC: {u.replace('https://github.com/', '')} <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            ))}
            {exploit && (exploit.pocs ?? 0) > (exploit.pocUrls?.length ?? 0) && <li className="text-theme-text-muted">…and {exploit.pocs! - (exploit.pocUrls?.length ?? 0)} more proof-of-concept repositories</li>}
            {edb.slice(0, 5).map((id) => (
              <li key={id}>
                <a href={exploitDbUrl(id)} target="_blank" rel="noopener noreferrer nofollow" className="tap-44 !justify-start text-theme-accent hover:underline inline-flex items-center gap-1">
                  Exploit-DB {id} <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            ))}
            {edb.length > 5 && <li className="text-theme-text-muted">+{edb.length - 5} more on Exploit-DB</li>}
          </ul>
          <p className="mt-2 text-[10px] font-serif text-theme-text-muted">Third-party code from GitHub and Exploit-DB: review before running anything, and only against systems you're authorized to test.</p>
        </div>
      )}

      {timeline.length > 0 && (
        <div>
          <SectionTitle>Timeline</SectionTitle>
          <CveTimelineList
            events={timeline}
            onOpenArticle={(id) => { const a = news.find((n) => n.id === id); if (a) onOpenArticle(a, news.slice(0, 15)); }}
          />
        </div>
      )}

      {groups.length > 0 && (
        <div>
          <SectionTitle>Exploited by ransomware groups</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <a key={g} href={buildHash('ransomware', '', new URLSearchParams({ group: g.toLowerCase() }))} className="tap-44 gap-1 px-2 py-1 rounded border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-mono font-bold hover:underline inline-flex items-center gap-1">
                <Skull className="w-3 h-3" /> {g}
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-4 text-xs font-mono">
        <a href={nvdUrl(cve)} target="_blank" rel="noopener noreferrer" className="tap-44 inline-flex items-center gap-1 text-theme-accent hover:underline">NVD <ExternalLink className="w-3 h-3" /></a>
        <a href={`https://www.cve.org/CVERecord?id=${encodeURIComponent(cve)}`} target="_blank" rel="noopener noreferrer" className="tap-44 inline-flex items-center gap-1 text-theme-accent hover:underline">CVE.org <ExternalLink className="w-3 h-3" /></a>
        {advisories.map((a) => (
          <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer" className="tap-44 inline-flex items-center gap-1 text-theme-accent hover:underline">{a.id} <ExternalLink className="w-3 h-3" /></a>
        ))}
      </div>

      <div>
        <SectionTitle>In the news ({news.length})</SectionTitle>
        {news.length ? (
          <ul>
            {news.slice(0, 15).map((a) => (
              <li key={a.id} className="lift -mx-2 px-2 py-1 rounded">
                <button onClick={() => onOpenArticle(a, news.slice(0, 15))} className="tap-44 !justify-start text-left font-serif text-sm font-bold text-theme-text hover:text-theme-accent">{a.title}</button>
                <p className="text-[11px] font-mono text-theme-text-muted">{a.sourceName} · {formatRelativeTime(a.publishedAt)}</p>
              </li>
            ))}
          </ul>
        ) : <p className="text-xs font-serif italic text-theme-text-muted">No articles in your feeds mention {cve}.</p>}
      </div>
    </SidePanel>
  );
};
