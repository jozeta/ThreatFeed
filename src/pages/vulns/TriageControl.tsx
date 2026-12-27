import React, { useEffect, useRef, useState } from 'react';
import { MAX_TRIAGE_NOTE, TRIAGE_LABELS } from '../../services/triage';
import type { CveTriage, TriageStatus } from '../../types';
import { chipClass, SectionTitle } from '../incidents/shared';

interface TriageControlProps {
  cve: string;
  triage: CveTriage | undefined; // the active status (activeTriage), if any
  onChange: (next: CveTriage) => void;
}

const STATUSES = Object.keys(TRIAGE_LABELS) as TriageStatus[];
const cleanNote = (note: string) => note.trim().slice(0, MAX_TRIAGE_NOTE);

/** Where this CVE stands for the user: a status and, once there is one, a short note */
export const TriageControl: React.FC<TriageControlProps> = ({ cve, triage, onChange }) => {
  const [draft, setDraft] = useState(triage?.note ?? '');
  const currentRef = useRef<HTMLButtonElement>(null); // the pressed status
  // Also follows a note changed elsewhere (sync, import)
  useEffect(() => setDraft(triage?.note ?? ''), [cve, triage?.note]);

  const save = (status: CveTriage['status'], note = '') =>
    onChange({ status, ...(note ? { note } : {}), updatedAt: new Date().toISOString() });
  const saveNote = () => {
    if (triage && cleanNote(draft) !== (triage.note ?? '')) save(triage.status, cleanNote(draft));
  };

  return (
    <div>
      <SectionTitle>Triage</SectionTitle>
      <div role="group" aria-label="Triage status" className="flex flex-wrap items-center gap-2">
        {STATUSES.map((s) => (
          <button key={s} ref={triage?.status === s ? currentRef : undefined} type="button" aria-pressed={triage?.status === s} onClick={() => save(s, cleanNote(draft))} className={`${chipClass(triage?.status === s)} tap-44`}>
            {TRIAGE_LABELS[s]}
          </button>
        ))}
        {/* Clear goes away once used, so focus moves to the status it cleared first */}
        {triage && (
          <button type="button" onClick={() => { currentRef.current?.focus(); setDraft(''); save('cleared'); }} className="tap-44 px-1 text-xs font-mono text-theme-text-muted hover:text-theme-text underline">
            Clear
          </button>
        )}
      </div>
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={saveNote}
        onKeyDown={(e) => { if (e.key === 'Enter') saveNote(); }}
        maxLength={MAX_TRIAGE_NOTE}
        disabled={!triage}
        aria-label={`Triage note for ${cve}`}
        placeholder={triage ? 'Note (optional)' : 'Set a status to add a note'}
        className="mt-2 w-full min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 bg-theme-card border border-theme-border rounded px-2 py-1.5 text-base [@media(pointer:fine)]:text-xs font-mono text-theme-text focus:outline-none focus:border-theme-accent disabled:opacity-50"
      />
      {triage && (
        <p className="mt-1 text-[11px] font-mono text-theme-text-muted">
          Set {new Date(triage.updatedAt).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
        </p>
      )}
    </div>
  );
};
