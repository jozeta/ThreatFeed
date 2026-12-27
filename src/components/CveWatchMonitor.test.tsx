// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { CveWatchStore } from '../services/intelligence/cveWatch';

const CVE = 'CVE-2026-0001';
const listed = { kev: true, kevDateAdded: '2026-10-01', articleIds: [], kevGoneSince: '2026-01-01' };
const stored: Record<string, unknown> = { cveWatch: { notified: { [CVE]: listed }, seen: { [CVE]: listed } } };

vi.mock('../services/storage/indexeddb', () => ({
  getStoredValue: vi.fn(async (key: string) => stored[key]),
  saveStoredValue: vi.fn(async (key: string, value: unknown) => { stored[key] = value; }),
}));
vi.mock('../hooks/useKevRemoved', () => ({ loadKevRemoved: vi.fn(async () => null), kevRemovedSet: () => new Set() }));
const feeds = { articles: [], cveIntel: {}, vulns: { kev: [] }, ensureVulns: vi.fn(async () => {}), snapshotGeneratedAt: null, isRefreshing: false };
vi.mock('../context/FeedContext', () => ({ useFeeds: () => feeds }));
vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: { watchedCves: [CVE] } }) }));

const { CveWatchMonitor } = await import('./CveWatchMonitor');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('CveWatchMonitor', () => {
  it('expires an unconfirmed KEV listing from both baselines', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<CveWatchMonitor />));
    await vi.waitFor(() => expect((stored.cveWatch as CveWatchStore).notified[CVE].kev).toBe(false));
    expect((stored.cveWatch as CveWatchStore).seen[CVE]).toEqual({ kev: false, articleIds: [] });
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });
});
