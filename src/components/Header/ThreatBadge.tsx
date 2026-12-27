import { useEffect, useRef, useState } from 'react';
import { useThreat } from '../../hooks/useThreat';
import { buildHash } from '../../hooks/useHashRoute';
import { THREAT_LABELS, THREAT_THRESHOLDS } from '../../services/intelligence/threatLevel';
import type { ThreatData, ZeroDayPlatform } from '../../types';
import { usePanelLayer } from '../Common/panelStack';
import { ThreatLabel } from './ThreatLabel';

const PLATFORM_NAMES: Record<ZeroDayPlatform, string> = { apple: 'Apple', android: 'Android', chrome: 'Chrome', microsoft: 'Microsoft' };
const RECENT_SHOWN = 5;

// Each threshold is a minimum, hence the "+"
const kevs = (n: number) => `${n}+ KEV additions`;
const zeroDays = (n: number) => `${n}+ zero-day${n === 1 ? '' : 's'}`;

function rules(): string[] {
  const { yellow, orange, red } = THREAT_THRESHOLDS;
  const either = (t: { kev: number; zeroDays: number }) => `${kevs(t.kev)} or ${zeroDays(t.zeroDays)}`;
  return [
    `${THREAT_LABELS.yellow}: ${either(yellow)}`,
    `${THREAT_LABELS.orange}: ${either(orange)}`,
    `${THREAT_LABELS.red}: ${either(red)}, or ${kevs(orange.kev)} and ${zeroDays(orange.zeroDays)}`,
  ];
}

interface ThreatBadgeProps {
  threat: ThreatData | null;
  /** The header has slid out of view: the popover goes with it */
  collapsed?: boolean;
}

/**
 * The threat level with the numbers behind it in a popover. The popover is placed against the nearest positioned
 * ancestor (the status bar), so it stays on screen wherever the button sits.
 */
export function ThreatBadge({ threat, collapsed = false }: ThreatBadgeProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const shown = open && threat !== null;

  // Back to the button, unless the click that closed the popover put focus on something else
  const close = () => {
    setOpen(false);
    const focused = document.activeElement;
    if (focused === document.body || popoverRef.current?.contains(focused)) buttonRef.current?.focus({ preventScroll: true });
  };

  // Escape, through the app's one stack for panels and modals
  usePanelLayer(shown, close);

  useEffect(() => {
    if (!shown) return;
    popoverRef.current?.focus({ preventScroll: true });
    const onClick = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [shown]);

  useEffect(() => {
    if (collapsed) setOpen(false);
  }, [collapsed]);

  if (!threat) return null;

  const recent = threat.recentZeroDays.slice(0, RECENT_SHOWN);
  const generated = new Date(threat.generatedAt);
  const time = generated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const asOf = generated.toDateString() === new Date().toDateString()
    ? time
    : `${generated.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;

  return (
    <div
      ref={rootRef}
      className="threat-badge"
      // Tabbing (or a script) moving focus elsewhere closes it, leaving focus there; clicks are handled above
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Threat level: the numbers behind it"
        className="tap-44 p-1.5 rounded hover:bg-theme-card hover:text-theme-text transition-colors flex items-center font-semibold"
      >
        <ThreatLabel level={threat.level} prefixClassName="sr-only sm:not-sr-only sm:whitespace-nowrap" />
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Threat level details"
          tabIndex={-1}
          className="absolute right-4 sm:right-6 lg:right-8 top-full z-50 w-80 max-w-[calc(100%-2rem)] max-h-[70vh] overflow-y-auto overscroll-contain rounded-md border border-theme-border bg-theme-surface p-3 text-left text-xs text-theme-text shadow-xl space-y-2"
        >
          <ul className="space-y-0.5 font-semibold">
            <li>KEV additions, 7 days: {threat.kev7d}</li>
            <li>Zero-days on Apple, Android, Chrome, Microsoft, 7 days: {threat.zeroDays7d}</li>
          </ul>
          {recent.length > 0 && (
            <div>
              <p className="text-theme-text-muted">Recent zero-days</p>
              <ul>
                {recent.map((z) => (
                  <li key={`${z.cve}-${z.platform}`}>{z.cve} · {PLATFORM_NAMES[z.platform]} · {z.date}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="text-theme-text-muted">
            <p>Levels, counted over 7 days:</p>
            <ul>
              {rules().map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </div>
          <p className="text-theme-text-muted">As of {asOf}</p>
          <div className="flex gap-4">
            <a href={buildHash('vulnerabilities', 'kev')} onClick={close} className="tap-44 underline text-accent-readable">KEV list</a>
            <a href={buildHash('vulnerabilities', 'epss')} onClick={close} className="tap-44 underline text-accent-readable">Zero-day ledger</a>
          </div>
        </div>
      )}
    </div>
  );
}

/** ThreatBadge with the published level */
export function ThreatStatus({ collapsed }: { collapsed?: boolean }) {
  return <ThreatBadge threat={useThreat()} collapsed={collapsed} />;
}
