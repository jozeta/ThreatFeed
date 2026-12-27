import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { EolEntry } from '../../types/signals';
import { eolBadge } from '../../services/eolStatus';
import { formatRelativeTime } from '../../utils/date';

// Shared bits of the Apple, Android and My devices tabs

const badge = 'inline-block px-1 rounded text-[9px] font-bold uppercase whitespace-nowrap';

/** "Exploited (Apple)": Apple says the CVE may have been exploited */
export const AppleExploitedBadge = () => (
  <span className={`${badge} bg-rose-600 text-white`} title="Apple: this issue may have been exploited">Exploited (Apple)</span>
);

/** "In CISA KEV": listed in CISA's Known Exploited Vulnerabilities catalog */
export const KevBadge = () => (
  <span className={`${badge} border border-rose-500/50 text-rose-600 dark:text-rose-400`} title="Listed in CISA's Known Exploited Vulnerabilities catalog">In CISA KEV</span>
);

export const BsiBadge = () => (
  <span className={`${badge} border border-sky-500/50 text-sky-600 dark:text-sky-400`} title="Background Security Improvement: a security fix Apple ships between full updates">BSI (a)</span>
);

export const EolChip: React.FC<{ entry: EolEntry; showSupported?: boolean }> = ({ entry, showSupported = true }) => {
  const b = eolBadge(entry);
  if (!b.eol && !showSupported) return null;
  return (
    <span
      className={`${badge} border ${b.eol ? 'border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'border-emerald-500/50 text-emerald-700 dark:text-emerald-400'}`}
      title={b.title}
    >
      {b.text}{!b.eol && entry.eolDate ? ` until ${entry.eolDate}` : ''}
    </span>
  );
};

/** A CVE as a chip that opens the CVE panel, with whatever badges apply */
export const PlatformCveChip: React.FC<{ cve: string; onOpenCve: (cve: string) => void; children?: React.ReactNode; note?: string; strong?: boolean }> = ({ cve, onOpenCve, children, note, strong }) => (
  <li className="min-w-0 max-w-full">
    <button
      type="button"
      onClick={() => onOpenCve(cve)}
      className={`flex min-w-0 max-w-full min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 flex-wrap items-center gap-1.5 px-2 py-1 rounded border text-xs font-mono text-left hover:border-theme-accent ${strong ? 'border-rose-500/50 bg-rose-500/10' : 'border-theme-border bg-theme-surface'}`}
    >
      <span className="font-bold text-theme-accent">{cve}</span>
      {note && <span className="min-w-0 truncate text-theme-text-muted">{note}</span>}
      {children}
    </button>
  </li>
);

export const ExternalTextLink: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 text-xs font-mono text-theme-accent hover:underline">
    {children} <ExternalLink className="w-3 h-3" />
  </a>
);

export const CREDITS = {
  sofa: { href: 'https://sofa.macadmins.io/', text: 'Data: SOFA (Mac Admins Open Source, Apache-2.0)' },
  osv: { href: 'https://osv.dev/list?ecosystem=Android', text: 'Android Security Bulletins via OSV (CC-BY 4.0)' },
  eol: { href: 'https://endoflife.date/', text: 'Support status: endoflife.date' },
} as const;

export const Credits: React.FC<{ items: (keyof typeof CREDITS)[]; updated?: string }> = ({ items, updated }) => (
  <p className="pt-4 border-t border-theme-border text-[11px] font-mono text-theme-text-muted flex flex-wrap gap-x-3 gap-y-1">
    {items.map((k) => (
      <a key={k} href={CREDITS[k].href} target="_blank" rel="noopener noreferrer" className="tap-44-hit hover:text-theme-accent hover:underline">{CREDITS[k].text}</a>
    ))}
    {updated && <span>· fetched {formatRelativeTime(updated)}</span>}
  </p>
);

/** Plain "14 Dec 2026" from YYYY-MM-DD, without time-zone shifts */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** "December 2026" from YYYY-MM */
export function monthLabel(month: string): string {
  const d = new Date(`${month}-15T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? month : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
