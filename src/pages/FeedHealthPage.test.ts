import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { Feed } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const refreshFeeds = vi.fn();
const feed = { id: 'f1', name: 'Example Feed', url: 'https://example.com/rss', category: 'Security News', enabled: true } as unknown as Feed;

vi.mock('../context/FeedContext', () => ({
  useFeeds: () => ({
    feeds: [feed],
    articles: [],
    feedHealth: { f1: { feedId: 'f1', status: 'error', lastFetchedAt: '2026-12-20T10:00:00Z' } },
    refreshFeeds,
    refreshFailedFeeds: vi.fn(),
    isRefreshing: false,
    refreshProgress: { completed: 0, total: 0 },
    toggleFeedEnabled: vi.fn(),
    snapshotGeneratedAt: null,
    dataSources: [],
    missingFeeds: [],
  }),
}));
vi.mock('../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: actual.DEFAULT_SETTINGS, updateSettings: vi.fn(), updateSetting: vi.fn() }) };
});

const { FeedHealthPage } = await import('./FeedHealthPage');

describe('FeedHealthPage feed accordion', () => {
  it('toggles a feed row from a button that reports aria-expanded; Retry does not toggle', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() => root.render(createElement(FeedHealthPage, { onOpenSettings: () => {} })));
    const toggle = host.querySelector<HTMLButtonElement>('button[aria-expanded][aria-label*="Example Feed"]');
    expect(toggle).not.toBeNull();
    expect(toggle!.getAttribute('aria-expanded')).toBe('false');
    act(() => toggle!.click());
    expect(toggle!.getAttribute('aria-expanded')).toBe('true');

    const retry = host.querySelector<HTMLButtonElement>('button[title="Retry fetch for this feed"]')!;
    act(() => retry.click());
    expect(refreshFeeds).toHaveBeenCalledWith('f1');
    expect(toggle!.getAttribute('aria-expanded')).toBe('true');

    act(() => toggle!.click());
    expect(toggle!.getAttribute('aria-expanded')).toBe('false');
    act(() => root.unmount());
  });
});
