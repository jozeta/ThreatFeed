import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Storage reads find nothing and writes do nothing
vi.mock('./services/storage/indexeddb', async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(Object.keys(real).map((k) => [k, typeof real[k] === 'function' ? vi.fn().mockResolvedValue(null) : real[k]]));
});

// A minimal feed store: no articles, every action a no-op
vi.mock('./context/FeedContext', () => {
  const base: Record<string, unknown> = {
    articles: [], feeds: [], isRefreshing: false, activeArticle: null, visitBaseline: null,
    initialSyncDone: false, vulns: null, cveIntel: null, snapshotGeneratedAt: null, feedHealth: {},
  };
  const action = /^(set|toggle|mark|refresh|ensure|add|remove|update|delete|import|clear|reset|load|save|dismiss|record|retry)/;
  const value = new Proxy(base, { get: (t, k: string) => (k in t ? t[k] : action.test(k) ? () => undefined : undefined) });
  return { useFeeds: () => value, isBackedOff: () => false };
});

import { App } from './App';
import { FilterProvider, useFilter } from './context/FilterContext';
import { SettingsProvider } from './context/SettingsContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

window.matchMedia ??= ((query: string) => ({
  matches: false, media: query, onchange: null,
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
})) as typeof window.matchMedia;

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

let root: Root;
let host: HTMLDivElement;
let filters!: ReturnType<typeof useFilter>['filters'];
const Probe = () => { filters = useFilter().filters; return null; };

async function renderApp() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(createElement(SettingsProvider, null, createElement(FilterProvider, null, createElement(App), createElement(Probe))));
  });
}
const tab = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label))!;

beforeEach(() => { window.history.replaceState(null, '', '/#/'); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

describe('App navigation tabs', () => {
  it('opening Unread does not set the shared read-status filter, so the front page is unfiltered after Back', async () => {
    await renderApp();
    await act(async () => tab('Unread').click());
    expect(window.location.hash).toBe('#/unread');
    expect(filters.readStatus).toBe('all');
    expect(host.textContent).toContain("You're all caught up."); // the Unread page still reads as unread when empty
    await act(async () => tab('Newspaper').click());
    expect(host.textContent).not.toContain('Status: unread');
  });
});
