import { THREAT_LABELS, ThreatLevelId } from '../../services/intelligence/threatLevel';

const DOTS: Record<ThreatLevelId, string> = { green: 'bg-emerald-500', yellow: 'bg-yellow-400', orange: 'bg-orange-500', red: 'bg-red-500' };

/** A coloured dot and "THREAT · HIGH"; `prefixClassName` lets a narrow bar hide "THREAT · " (screen readers keep it) */
export function ThreatLabel({ level, prefixClassName }: { level: ThreatLevelId; prefixClassName?: string }) {
  return (
    <>
      <span aria-hidden="true" className={`inline-block w-2 h-2 rounded-full mr-1.5 shrink-0 ring-1 ring-black/20 dark:ring-white/20 ${DOTS[level]}`} />
      <span className="whitespace-nowrap">
        <span className={prefixClassName}>THREAT · </span>
        {THREAT_LABELS[level].toUpperCase()}
      </span>
    </>
  );
}
