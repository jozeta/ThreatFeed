import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const filters = vi.hoisted(() => ({ searchQuery: '' }));
vi.mock('../../context/FeedContext', () => ({
  useFeeds: () => ({
    articles: [],
    feeds: [],
    isRefreshing: false,
    refreshProgress: { completed: 0, total: 0 },
    lastUpdated: null,
    refreshFeeds: vi.fn(),
    isOffline: false,
    feedHealth: {},
    visitBaseline: null,
    markAllAsRead: vi.fn(),
  }),
}));
vi.mock('../../context/FilterContext', () => ({
  useFilter: () => ({ filters, updateFilter: vi.fn(), resetFilters: vi.fn(), hasActiveFilters: false }),
}));
vi.mock('../../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../../context/SettingsContext')>();
  return {
    ...actual,
    useSettings: () => ({ settings: { ...actual.DEFAULT_SETTINGS, layout: 'newspaper' }, updateSettings: vi.fn(), updateSetting: vi.fn() }),
  };
});
vi.mock('../../hooks/useAlertFeed', () => ({ useAlertFeed: () => ({ newCount: 0 }) }));

const { Header } = await import('./Header');
const { ViewControls } = await import('./ViewControls');
const { CustomizeSectionsModal } = await import('../Newspaper/CustomizeSectionsModal');

function mount(el: React.ReactElement) {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(el));
  return { host, unmount: () => act(() => root.unmount()) };
}

const hasTap = (host: HTMLElement, selector: string) => {
  const els = [...host.querySelectorAll(selector)];
  expect(els.length).toBeGreaterThan(0);
  return els.every((el) => el.classList.contains('tap-44'));
};

describe('44 px touch targets', () => {
  it('header icon buttons (refresh, sources, health, theme, settings)', () => {
    const { host, unmount } = mount(createElement(Header, {
      onOpenSettings: () => {}, onOpenShortcuts: () => {}, onToggleFilterDrawer: () => {},
      isFilterOpen: false, activeTab: 'newspaper', onSelectTab: () => {},
    }));
    for (const t of ['Refresh feeds (r)', 'Intelligence Sources & Feeds', 'Settings & Preferences']) {
      expect(hasTap(host, `button[title="${t}"]`)).toBe(true);
    }
    expect(hasTap(host, 'button[title^="Feed Health"]')).toBe(true);
    expect(hasTap(host, 'button[title^="Current theme"]')).toBe(true);
    unmount();
  });

  it.each([
    ['ransomware', true],
    ['', false],
  ])('the search box leaves room for its 44 px save and clear buttons only when they show (query "%s")', (query, padded) => {
    filters.searchQuery = query;
    const { host, unmount } = mount(createElement(Header, {
      onOpenSettings: () => {}, onOpenShortcuts: () => {}, onToggleFilterDrawer: () => {},
      isFilterOpen: false, activeTab: 'newspaper', onSelectTab: () => {},
    }));
    const input = host.querySelector('#global-search-input')!;
    expect(input.classList.contains('search-input-pad')).toBe(padded);
    expect(input.classList.contains('pr-3')).toBe(!padded);
    expect(input.classList.contains('min-h-[44px]')).toBe(true);
    filters.searchQuery = '';
    unmount();
  });

  it('layout switcher and mode buttons', () => {
    const { host, unmount } = mount(createElement(ViewControls, { className: 'flex' }));
    // jsdom's selector engine trips over the "+" in a quoted attribute value, so match titles in JS.
    const byTitle = new Map([...host.querySelectorAll('button')].map((b) => [b.title, b]));
    for (const t of ['Newspaper Editorial Layout', 'List + Thumbnails Layout', 'Compact List Layout', 'Mark all as read']) {
      expect(byTitle.get(t)?.classList.contains('tap-44')).toBe(true);
    }
    unmount();
  });

  it('move section up / down in Customize sections', () => {
    const { host, unmount } = mount(createElement(CustomizeSectionsModal, { isOpen: true, onClose: () => {} }));
    expect(hasTap(host, 'button[title="Move section up"]')).toBe(true);
    expect(hasTap(host, 'button[title="Move section down"]')).toBe(true);
    unmount();
  });
});
