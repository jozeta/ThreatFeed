import React from 'react';
import type { VulnData } from '../../types';
import type { VulnsLoadStatus } from '../../context/FeedContext';

/** Where data/vulns.json stands for the page, from FeedContext's last request and whether a server snapshot is in use */
export type VulnsState = 'ready' | 'loading' | 'failed' | 'no-snapshot';

export function vulnsState(vulns: VulnData | null, status: VulnsLoadStatus, hasSnapshot: boolean): VulnsState {
  if (vulns) return 'ready';
  if (status === 'failed') return hasSnapshot ? 'failed' : 'no-snapshot';
  return 'loading';
}

/** What a vulns.json tab shows without the data: loading, a failed request with Retry, or no snapshot at all */
export const VulnsUnavailable: React.FC<{ state: Exclude<VulnsState, 'ready'>; onRetry: () => void; noData: React.ReactNode }> = ({ state, onRetry, noData }) => {
  if (state === 'loading') return <p className="text-xs font-mono text-theme-text-muted animate-pulse">Loading vulnerability data…</p>;
  if (state === 'no-snapshot') return <>{noData}</>;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm font-serif text-theme-text-muted">The vulnerability data couldn't be loaded. Check the connection and try again.</p>
      <button onClick={onRetry} className="press px-3 py-2 rounded border border-theme-border bg-theme-card text-xs font-mono font-bold text-theme-text hover:border-theme-accent min-h-[44px] sm:[@media(pointer:fine)]:min-h-0 sm:[@media(pointer:fine)]:py-1.5">
        Retry
      </button>
    </div>
  );
};
