import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Feed } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const removeFeed = vi.fn();
const customFeed = {
  id: 'custom-1',
  name: 'My Custom Feed',
  url: 'https://example.com/feed.xml',
  category: 'Security News',
  enabled: true,
  isCustom: true,
} as unknown as Feed;

vi.mock('../context/FeedContext', () => ({
  useFeeds: () => ({
    feeds: [customFeed],
    articles: [],
    feedHealth: {},
    toggleFeedEnabled: vi.fn(),
    addCustomFeed: vi.fn(),
    addCustomFeeds: vi.fn(),
    updateFeed: vi.fn(),
    removeFeed,
    resetFeedsToDefault: vi.fn(),
    refreshFeeds: vi.fn(),
    isRefreshing: false,
  }),
}));
vi.mock('../context/FilterContext', () => ({ useFilter: () => ({ updateFilter: vi.fn() }) }));

const { SourcesPage } = await import('./SourcesPage');

function render() {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(createElement(SourcesPage, { onSelectFeed: () => {} })));
  return { host, unmount: () => act(() => root.unmount()) };
}

const deleteButton = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('button[title="Delete custom feed"]')!;

afterEach(() => {
  vi.restoreAllMocks();
  removeFeed.mockReset();
});

describe('SourcesPage feed row', () => {
  it('asks before deleting a custom feed and keeps it when cancelled', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { host, unmount } = render();
    act(() => deleteButton(host).click());
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm.mock.calls[0][0]).toContain('My Custom Feed');
    expect(removeFeed).not.toHaveBeenCalled();
    unmount();
  });

  it('deletes the custom feed once confirmed', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { host, unmount } = render();
    act(() => deleteButton(host).click());
    expect(removeFeed).toHaveBeenCalledWith('custom-1');
    unmount();
  });

  it('gives the refresh, edit and delete buttons a 44 px touch target', () => {
    const { host, unmount } = render();
    for (const title of ['Refresh this feed', 'Edit feed metadata', 'Delete custom feed']) {
      expect(host.querySelector(`button[title="${title}"]`)?.classList.contains('tap-44')).toBe(true);
    }
    unmount();
  });
});
