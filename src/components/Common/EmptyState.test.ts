import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Article, Feed, UserSettings } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let articles: Partial<Article>[] = [];
const feeds = [{ id: 'sec', category: 'Security News' }, { id: 'gad', category: 'Gadgets' }] as Feed[];
let settingsOver: Partial<UserSettings> = {};
const updateSettings = vi.fn();

vi.mock('../../context/FeedContext', () => ({ useFeeds: () => ({ articles, feeds, refreshFeeds: vi.fn(), isRefreshing: false }) }));
vi.mock('../../context/FilterContext', () => ({
  useFilter: () => ({ filters: { readStatus: 'all', selectedCategory: '' }, resetFilters: vi.fn(), hasActiveFilters: false }),
}));
vi.mock('../../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: { ...actual.DEFAULT_SETTINGS, ...settingsOver }, updateSettings }) };
});

const { EmptyState } = await import('./EmptyState');

function render() {
  window.location.hash = '#/';
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(createElement(EmptyState)));
  return { host, unmount: () => act(() => root.unmount()) };
}

afterEach(() => {
  articles = [];
  settingsOver = {};
  updateSettings.mockReset();
});

describe('EmptyState on the front page', () => {
  it('says nothing has been fetched when the store is empty', () => {
    const { host, unmount } = render();
    expect(host.textContent).toContain('No articles have been retrieved yet');
    unmount();
  });

  it('points to the mute rules when muted keywords and hidden categories hide every article', () => {
    // One article muted by "deal", one from a category hidden on the front page
    articles = [
      { id: 'a', read: false, sourceId: 'gad', title: 'Weekly deal roundup', description: '', tags: [], bookmarked: false },
      { id: 'b', read: false, sourceId: 'sec', title: 'Ransomware hits hospital', description: '', tags: [], bookmarked: false },
    ];
    settingsOver = { mutedKeywords: ['deal'], frontPageHiddenCategories: ['Security News'] };
    const { host, unmount } = render();
    expect(host.textContent).not.toContain('No articles have been retrieved yet');
    expect(host.textContent).toContain('muted keywords');
    expect(host.textContent).toContain('categories hidden from the front page');
    expect(host.querySelector('a[href="#/settings/mute"]')).not.toBeNull();
    unmount();
  });

  it('does not blame hidden categories or mutes that hide nothing', () => {
    articles = [{ id: 'a', read: true, sourceId: 'sec', title: 'Ransomware hits hospital', description: '', tags: [], bookmarked: false }];
    settingsOver = { hideReadArticles: true, mutedKeywords: ['deal'], frontPageHiddenCategories: ['Gadgets'] };
    const { host, unmount } = render();
    expect(host.textContent).toContain('read articles are hidden');
    expect(host.textContent).not.toContain('muted keywords');
    expect(host.textContent).not.toContain('categories hidden from the front page');
    unmount();
  });

  it('offers to show read articles when hiding them leaves nothing', () => {
    articles = [{ id: 'a', read: true }];
    settingsOver = { hideReadArticles: true };
    const { host, unmount } = render();
    expect(host.textContent).toContain('read articles are hidden');
    const show = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Show read articles');
    expect(show).toBeDefined();
    act(() => show!.click());
    expect(updateSettings).toHaveBeenCalledWith({ hideReadArticles: false });
    unmount();
  });
});
