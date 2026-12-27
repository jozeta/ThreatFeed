import React from 'react';
import { ExternalLink, TrendingUp } from 'lucide-react';
import type { CvssSeverity, KevEntry, SsvcDecision } from '../../types';
import type { CveSignals } from '../../types/signals';
import { scoreProvenanceLabel } from '../../services/intelligence/scoreProvenance';
import { cvePlatforms, PLATFORMS } from '../../services/intelligence/platform';
import { exploitedSources, SOURCE_TITLES, type ExploitedEvidence } from '../../services/intelligence/exploited';
import { cvemonUrl, trendingRank } from '../../services/intelligence/signalLinks';
import type { TimelineEvent, TimelineKind } from '../../services/intelligence/cveTimeline';
import { severityFromScore } from '../../services/intelligence/vulns';
import { SeverityPill } from './shared';

const tag = 'inline-block px-1 rounded border text-[9px] font-mono font-bold uppercase whitespace-nowrap';

interface ScoredProps {
  score?: number;
  severity?: CvssSeverity | string;
  scoreSource?: 'nvd' | 'cna';
  nvdStatus?: string;
}

/** A CVSS score with who gave it (NVD / CNA), or "Unscored"; the tooltip says what the label means */
export const ScoredPill: React.FC<ScoredProps> = ({ score, severity, scoreSource, nvdStatus }) => {
  const { label, title } = scoreProvenanceLabel({ score, scoreSource, nvdStatus });
  if (score === undefined) return <span className={`${tag} border-theme-border text-theme-text-muted`} title={title}>Unscored</span>;
  return (
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap align-middle">
      <SeverityPill severity={severity ?? severityFromScore(score)} score={score} />
      <span className={`${tag} border-transparent text-theme-text-muted`} title={title}>{label}</span>
    </span>
  );
};

/** The CVE panel's longer form: "9.8 CNA (vendor) · NVD: Awaiting Analysis" */
export const ScoreFact: React.FC<ScoredProps> = ({ score, severity, scoreSource, nvdStatus }) => {
  const { label, title } = scoreProvenanceLabel({ score, scoreSource, nvdStatus });
  return (
    <span className="inline-flex flex-wrap items-center gap-1" title={title}>
      {score !== undefined && <SeverityPill severity={severity ?? severityFromScore(score)} score={score} />}
      <span className="text-theme-text-muted">{label === 'CNA' ? 'CNA (vendor)' : label}{nvdStatus && ` · NVD: ${nvdStatus}`}</span>
    </span>
  );
};

const PLATFORM_CLASS: Record<string, string> = {
  android: 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400',
  apple: 'border-theme-border text-theme-text',
  chrome: 'border-sky-500/40 text-sky-600 dark:text-sky-400',
};

/** Android / Apple / Chrome chips for a KEV entry */
export const PlatformChips: React.FC<{ entry: Pick<KevEntry, 'vendor' | 'product'> }> = ({ entry }) => {
  const platforms = cvePlatforms(entry);
  if (!platforms.length) return null;
  return (
    <>
      {platforms.map((p) => (
        <span key={p} className={`${tag} ${PLATFORM_CLASS[p]}`}>{PLATFORMS.find((x) => x.id === p)?.label}</span>
      ))}
    </>
  );
};

/** "Exploited" on a CVE row that isn't in KEV but another source (EUVD, VulnCheck KEV, vendor, CISA SSVC) flags */
export const ExploitedFlag: React.FC<{ cve: string; signals: CveSignals | null; ssvc?: SsvcDecision; inKev: boolean }> = ({ cve, signals, ssvc, inKev }) => {
  if (inKev) return null;
  const sources = exploitedSources(cve, { signals, ssvc });
  if (!sources.length) return null;
  return (
    <span className={`${tag} border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400`} title={`Exploited in the wild according to ${sources.map((s) => s.label).join(', ')} (not in CISA KEV)`}>
      Exploited
    </span>
  );
};

/** "Trending" for CVEs on cvemon's most-discussed list, linked to the CVE's cvemon page */
export const TrendingBadge: React.FC<{ cve: string; signals: CveSignals | null }> = ({ cve, signals }) => {
  const rank = trendingRank(signals, cve);
  if (rank === undefined) return null;
  return (
    <a
      href={cvemonUrl(cve)}
      target="_blank"
      rel="noopener noreferrer"
      title={`Trending #${rank} among the CVEs most discussed online, via Intruder cvemon`}
      className={`tap-44-hit ${tag} border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400 inline-flex items-center gap-0.5 hover:underline`}
    >
      <TrendingUp className="w-2.5 h-2.5" aria-hidden="true" /> Trending
    </a>
  );
};

/** Every source saying a CVE is exploited, as linked chips (CVE panel) */
export const ExploitedSourceChips: React.FC<{ sources: ExploitedEvidence[] }> = ({ sources }) => (
  <div className="flex flex-wrap gap-1.5">
    {sources.map((s) => (
      <a
        key={s.source}
        href={s.url}
        target="_blank"
        rel="noopener noreferrer"
        title={`${SOURCE_TITLES[s.source]}${s.date ? ` (${s.date})` : ''}`}
        className="tap-44 min-h-[44px] sm:[@media(pointer:fine)]:min-h-[28px] px-2 py-0.5 rounded border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-mono font-bold hover:underline inline-flex items-center gap-1"
      >
        {s.label}{s.date && <span className="font-normal text-theme-text-muted">{s.date}</span>} <ExternalLink className="w-3 h-3" aria-hidden="true" />
      </a>
    ))}
  </div>
);

const DOT: Record<TimelineKind, string> = {
  published: 'bg-sky-500',
  poc: 'bg-violet-500',
  exploited: 'bg-rose-400',
  kev: 'bg-rose-600',
  patch: 'bg-emerald-500',
  news: 'bg-theme-text-muted',
};

/** A compact vertical timeline of the CVE's events (CVE panel) */
export const CveTimelineList: React.FC<{ events: TimelineEvent[]; onOpenArticle: (id: string) => void }> = ({ events, onOpenArticle }) => (
  <ol className="relative border-l border-theme-border ml-1.5 space-y-2 text-xs font-mono">
    {events.map((e, i) => (
      <li key={`${e.kind}-${e.date}-${i}`} className="pl-4 relative">
        <span className={`absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full ${DOT[e.kind]}`} aria-hidden="true" />
        <span className="text-theme-text-muted mr-2 tabular-nums">{e.date}</span>
        {e.url ? (
          <a href={e.url} target="_blank" rel="noopener noreferrer" className="tap-44 !justify-start !items-start text-theme-text hover:text-theme-accent hover:underline">{e.label}</a>
        ) : <span className="text-theme-text">{e.label}</span>}
        {e.detail && (
          // .tap-44 makes the button an inline-flex box on touch: the wrapper keeps it on its own line
          e.articleId
            ? <div><button onClick={() => onOpenArticle(e.articleId!)} className="tap-44 !justify-start block text-left font-serif text-theme-text-muted hover:text-theme-accent">{e.detail}</button></div>
            : <span className="block font-serif text-theme-text-muted">{e.detail}</span>
        )}
      </li>
    ))}
  </ol>
);
