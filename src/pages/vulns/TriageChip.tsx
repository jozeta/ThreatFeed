import React from 'react';
import { TRIAGE_LABELS } from '../../services/triage';
import type { CveTriage, TriageStatus } from '../../types';

const COLOURS: Record<TriageStatus, string> = {
  exploited: 'bg-rose-600 text-white',
  investigating: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  patched: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  'not-affected': 'bg-theme-surface border border-theme-border text-theme-text-muted',
};

/** The CVE's triage status on a list row; nothing without one (pass activeTriage's result) */
export const TriageChip: React.FC<{ triage: CveTriage | undefined }> = ({ triage }) => {
  if (!triage || triage.status === 'cleared') return null;
  return (
    <span className={`inline-block px-1 rounded text-[9px] font-mono font-bold uppercase whitespace-nowrap ${COLOURS[triage.status]}`} title={triage.note}>
      {TRIAGE_LABELS[triage.status]}
    </span>
  );
};
