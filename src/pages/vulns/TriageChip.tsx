import React from 'react';
import { TRIAGE_LABELS } from '../../services/triage';
import type { CveTriage, TriageStatus } from '../../types';

const COLOURS: Record<TriageStatus, string> = {
  exploited: 'bg-rose-600 text-white',
  investigating: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  patched: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  'not-affected': 'bg-theme-surface border border-theme-border text-theme-text-muted',
};

/**
 * The CVE's triage status on a list row, with its note cut to one line; nothing without one (pass activeTriage's result).
 * With a note, the screen-reader lead-ins make it read "Triage: <status> — note: <note>".
 */
export const TriageChip: React.FC<{ triage: CveTriage | undefined }> = ({ triage }) => {
  if (!triage || triage.status === 'cleared') return null;
  const { status, note } = triage;
  const chip = (
    <span className={`inline-block px-1 rounded text-[9px] font-mono font-bold uppercase whitespace-nowrap ${COLOURS[status]}`} title={note}>
      {note && <span className="sr-only">Triage: </span>}
      {TRIAGE_LABELS[status]}
    </span>
  );
  if (!note) return chip;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 min-w-0 max-w-full">
      {chip}
      <span className="min-w-0 max-w-[10rem] truncate text-[10px] font-mono font-normal normal-case text-theme-text-muted" title={note}>
        <span className="sr-only"> — note: </span>
        {note}
      </span>
    </span>
  );
};
