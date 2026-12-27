import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Article, UserSettings } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const recent = new Date(Date.now() - 3_600_000).toISOString();
const art = (id: string, title: string): Article => ({
  id, title, url: `https://example.com/${id}`, sourceId: 's', sourceName: 'Source', tags: [], categories: [],
  publishedAt: recent, fetchedAt: recent, read: false, viewed: false, bookmarked: false,
});
const articles = [art('a', 'Ransomware hits hospital'), art('b', 'Weekly ransomware deal')];
let settingsOver: Partial<UserSettings> = {};
let stored: unknown = null;
let extra: Article[] = [];
const feeds = [{ id: 'gad', category: 'Gadgets' }];
const updateFilter = vi.fn();

vi.mock('../context/FeedContext', () => ({
  useFeeds: () => ({ articles: [...articles, ...extra], feeds, toggleBookmark: vi.fn(), toggleRead: vi.fn() }),
}));
vi.mock('../context/FilterContext', async (importActual) => {
  const actual = await importActual<typeof import('../context/FilterContext')>();
  return {
    ...actual,
    useFilter: () => ({ filters: actual.INITIAL_FILTERS, updateFilter, resetFilters: vi.fn(), hasActiveFilters: false }),
  };
});
vi.mock('../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: { ...actual.DEFAULT_SETTINGS, ...settingsOver }, updateSettings: vi.fn() }) };
});
vi.mock('../services/storage/indexeddb', async (importActual) => ({
  ...(await importActual<typeof import('../services/storage/indexeddb')>()),
  getStoredValue: vi.fn(async () => stored),
  updateStoredValue: vi.fn(async (_key: string, update: (c: unknown) => unknown) => { stored = update(stored); }),
}));

const { SavedSearchSection } = await import('./MyFeedPage');
const { FilterBar } = await import('../components/FilterBar/FilterBar');
const { resetSavedSearchSeen } = await import('../hooks/useSavedSearchSeen');

async function render(element: React.ReactElement) {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => { root.render(element); });
  return { host, unmount: () => act(() => root.unmount()) };
}
const button = (host: HTMLElement, text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!;

afterEach(() => {
  settingsOver = {};
  stored = null;
  resetSavedSearchSeen();
  extra = [];
  updateFilter.mockReset();
  window.location.hash = '';
});

describe('Saved searches in My Feed', () => {
  it('is hidden without saved searches', async () => {
    const { host, unmount } = await render(createElement(SavedSearchSection, { onOpenArticle: vi.fn() }));
    expect(host.innerHTML).toBe('');
    unmount();
  });

  it('lists each search with its new count and matches, leaving muted stories out', async () => {
    settingsOver = { savedSearches: ['ransomware'], mutedKeywords: ['deal'] };
    const onOpenArticle = vi.fn();
    const { host, unmount } = await render(createElement(SavedSearchSection, { onOpenArticle }));
    expect(host.textContent).toContain('1 new');
    expect(host.textContent).toContain('Ransomware hits hospital');
    expect(host.textContent).not.toContain('Weekly ransomware deal');
    await act(async () => { host.querySelector('article')!.click(); });
    expect(onOpenArticle).toHaveBeenCalledWith(articles[0], [articles[0]]);
    unmount();
  });

  it.each([
    ['a feed in a category hidden from the front page', { sourceId: 'gad' }, { frontPageHiddenCategories: ['Gadgets'] }],
    ['a read story while read stories are hidden', { read: true }, { hideReadArticles: true }],
  ])('leaves out %s', async (_name, article, settings) => {
    extra = [{ ...art('x', 'Ransomware excluded story'), ...article }];
    settingsOver = { savedSearches: ['ransomware'], frontPageHiddenCategories: [], hideReadArticles: false, ...settings };
    const { host, unmount } = await render(createElement(SavedSearchSection, { onOpenArticle: vi.fn() }));
    expect(host.textContent).toContain('2 new');
    expect(host.textContent).not.toContain('Ransomware excluded story');
    unmount();
  });

  it('gives the article actions of a match 44 px touch targets', async () => {
    settingsOver = { savedSearches: ['ransomware'] };
    const { host, unmount } = await render(createElement(SavedSearchSection, { onOpenArticle: vi.fn() }));
    const action = host.querySelector('article button[aria-label="Bookmark article"]')!;
    expect(action.classList.contains('tap-44')).toBe(true);
    unmount();
  });

  it('shows each match with its whole title above the source line', async () => {
    settingsOver = { savedSearches: ['ransomware'], mutedKeywords: ['deal'] };
    const { host, unmount } = await render(createElement(SavedSearchSection, { onOpenArticle: vi.fn() }));
    const row = host.querySelector('article')!;
    const title = row.querySelector('h3')!;
    expect(title.textContent).toBe('Ransomware hits hospital');
    expect(title.classList.contains('truncate')).toBe(false);
    expect(row.classList.contains('flex-col')).toBe(true);
    expect(row.classList.contains('lg:flex-row')).toBe(true);
    expect(row.textContent).toContain('Source');
    expect(row.className).toContain('border-theme-border');
    expect(row.className).not.toContain('border-theme-border/60');
    unmount();
  });

  it('forgets the opened times of searches that are no longer saved', async () => {
    settingsOver = { savedSearches: ['ransomware'] };
    stored = { removed: '2026-01-01T00:00:00.000Z' };
    const { host, unmount } = await render(createElement(SavedSearchSection, { onOpenArticle: vi.fn() }));
    await act(async () => { button(host, 'ransomware').click(); });
    expect(Object.keys(stored as object)).toEqual(['ransomware']);
    unmount();
  });

  it('opens a search on the front page and marks it seen', async () => {
    settingsOver = { savedSearches: ['ransomware'] };
    const { host, unmount } = await render(createElement(SavedSearchSection, { onOpenArticle: vi.fn() }));
    window.location.hash = '#/feed';
    await act(async () => { button(host, 'ransomware').click(); });
    expect(updateFilter).toHaveBeenCalledWith('searchQuery', 'ransomware');
    expect(updateFilter).toHaveBeenCalledWith('sortBy', 'relevance');
    expect(window.location.hash).toBe('#/');
    expect(stored).toHaveProperty('ransomware');
    expect(host.textContent).not.toContain('new');
    unmount();
  });
});

describe('Saved search chips', () => {
  it('shows the new count until the chip is clicked', async () => {
    settingsOver = { savedSearches: ['ransomware', 'nothing-matches'] };
    const { host, unmount } = await render(createElement(FilterBar, { isOpen: true, onClose: vi.fn() }));
    expect(button(host, 'nothing-matches')).toBeDefined();
    expect(button(host, 'ransomware · 2').getAttribute('aria-label')).toBe('ransomware, 2 new');
    expect(button(host, 'nothing-matches').hasAttribute('aria-label')).toBe(false);
    await act(async () => { button(host, 'ransomware · 2').click(); });
    expect(updateFilter).toHaveBeenCalledWith('searchQuery', 'ransomware');
    expect(button(host, 'ransomware')).toBeDefined();
    expect(stored).toHaveProperty('ransomware');
    expect(host.querySelector('[title=\'Remove saved search "ransomware"\']')).not.toBeNull();
    unmount();
  });

  it('counts from the stored time', async () => {
    settingsOver = { savedSearches: ['ransomware'] };
    stored = { ransomware: new Date().toISOString() };
    const { host, unmount } = await render(createElement(FilterBar, { isOpen: true, onClose: vi.fn() }));
    expect(button(host, 'ransomware')).toBeDefined();
    unmount();
  });
});
