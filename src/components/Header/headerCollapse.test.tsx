// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';

vi.mock('../../context/FeedContext', () => ({
  useFeeds: () => ({
    articles: [], feeds: [], isRefreshing: false, refreshProgress: { completed: 0, total: 0 },
    lastUpdated: null, refreshFeeds: vi.fn(), isOffline: false, feedHealth: {},
  }),
}));
vi.mock('../../context/SettingsContext', () => ({ useSettings: () => ({ settings: { theme: 'dark', savedSearches: [] }, updateSettings: vi.fn() }) }));
vi.mock('../../context/FilterContext', () => ({
  useFilter: () => ({ filters: { searchQuery: '' }, updateFilter: vi.fn(), resetFilters: vi.fn(), hasActiveFilters: false }),
}));
vi.mock('../Navigation/NavigationTabs', () => ({ NavigationTabs: () => null }));
vi.mock('./ViewControls', () => ({ ViewControls: () => null }));
vi.mock('./NewSinceVisit', () => ({ NewSinceVisit: () => null }));
vi.mock('../../hooks/useThreat', () => ({
  useThreat: () => ({ version: 1, generatedAt: '2026-12-27T12:00:00Z', level: 'green', kev7d: 0, zeroDays7d: 0, recentZeroDays: [] }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
const scrollTo = (y: number) => act(() => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
  window.dispatchEvent(new Event('scroll'));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  vi.unstubAllGlobals();
});

const render = () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Header onOpenSettings={vi.fn()} onOpenShortcuts={vi.fn()} onToggleFilterDrawer={vi.fn()} isFilterOpen={false} activeTab="newspaper" onSelectTab={vi.fn()} />));
  return { host, masthead: host.querySelector('header > div') as HTMLElement & { inert?: boolean } };
};

describe('Header scrolled with focus in the masthead', () => {
  it('stays expanded and keeps focus on the threat badge, then collapses once focus has left', () => {
    const { host, masthead } = render();
    const badge = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    act(() => badge.focus());
    scrollTo(1000);
    expect(masthead.inert).toBe(false);
    expect(document.activeElement).toBe(badge);
    act(() => badge.blur());
    scrollTo(1001);
    expect(masthead.inert).toBe(true);
  });
});

describe('Header scrolled with the threat popover in use', () => {
  it('stays expanded while the popover holds focus, and collapses once it is closed', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(<Header onOpenSettings={vi.fn()} onOpenShortcuts={vi.fn()} onToggleFilterDrawer={vi.fn()} isFilterOpen={false} activeTab="newspaper" onSelectTab={vi.fn()} />));
    const badge = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    const masthead = host.querySelector('header > div') as HTMLElement & { inert?: boolean };
    act(() => badge.click());
    const dialog = () => host.querySelector('[role="dialog"]');
    scrollTo(1000);
    expect(masthead.inert).toBe(false);
    expect(dialog()?.contains(document.activeElement)).toBe(true);
    act(() => badge.click());
    expect(dialog()).toBeNull();
    act(() => badge.blur());
    scrollTo(1001);
    expect(masthead.inert).toBe(true);
  });
});
