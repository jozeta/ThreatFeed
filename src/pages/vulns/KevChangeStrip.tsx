import React, { useState } from 'react';
import type { KevEntry, KevRemovedData } from '../../types';
import { localDayKey } from '../../utils/date';

interface KevChangeStripProps {
  kev: readonly KevEntry[];
  removed: KevRemovedData | null;
  now: number;
  onOpenCve: (cve: string) => void;
}

/** What entered and left the KEV catalog in the last 7 days (today and the six days before) */
export const KevChangeStrip: React.FC<KevChangeStripProps> = ({ kev, removed, now, onOpenCve }) => {
  const [open, setOpen] = useState(false);
  const start = new Date(now);
  start.setDate(start.getDate() - 6);
  const first = localDayKey(start);
  const added = kev.filter((k) => k.dateAdded >= first).length;
  const gone = removed?.removed.filter((e) => e.removedOn >= first) ?? [];

  return (
    <div className="px-4 py-2 rounded-lg bg-theme-surface border border-theme-border text-xs font-mono text-theme-text">
      <p>
        Last 7 days: <strong>+{added}</strong> added /{' '}
        {gone.length > 0 ? (
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="tap-44 font-bold text-theme-accent underline">
            −{gone.length} removed
          </button>
        ) : <><strong>−0</strong> removed</>}
      </p>
      {open && gone.length > 0 && (
        <ul className="mt-2">
          {gone.map((e) => (
            <li key={e.cve}>
              <button onClick={() => onOpenCve(e.cve)} className="tap-44 w-full flex flex-wrap items-center justify-start gap-x-1 py-0.5 text-left hover:underline">
                <span className="font-bold text-theme-accent whitespace-nowrap">{e.cve}</span>
                {' · '}
                <span>{e.vendor} {e.product}</span>
                {' · '}
                <span className="text-theme-text-muted">removed {e.removedOn}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
