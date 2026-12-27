// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Article, Feed } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const article: Article = {
  id: 'a', title: 'A headline', url: 'https://example.com/a', sourceId: 's', sourceName: 'Source', tags: ['tag'], categories: ['Security News'],
  publishedAt: new Date().toISOString(), fetchedAt: new Date().toISOString(), read: false, viewed: false, bookmarked: true,
};
const feed = { id: 's', name: 'Source', url: 'https://example.com/rss', category: 'Security News', enabled: true, isCustom: true } as Feed;
const actors = vi.hoisted(() => ({ ensureActors: vi.fn(async () => null) }));

vi.mock('../context/FeedContext', () => ({
  useFeeds: () => ({
    articles: [article], feeds: [feed], feedHealth: { s: { feedId: 's', status: 'error', lastFetchedAt: article.publishedAt } },
    isRefreshing: false, refreshProgress: { completed: 0, total: 0 }, snapshotGeneratedAt: null, dataSources: [], missingFeeds: [],
    incidents: null, cveIntel: {}, vulns: null, vulnsStatus: 'failed', ensureVulns: vi.fn(async () => null),
    actors: null, ensureActors: actors.ensureActors, trends: null, ensureTrends: vi.fn(async () => null),
    toggleBookmark: vi.fn(), toggleRead: vi.fn(), refreshFeeds: vi.fn(),
  }),
}));
vi.mock('../context/FilterContext', async (importActual) => ({
  ...(await importActual<object>()),
  useFilter: () => ({ filters: {}, updateFilter: vi.fn(), resetFilters: vi.fn(), hasActiveFilters: false }),
}));
vi.mock('../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: actual.DEFAULT_SETTINGS, updateSettings: vi.fn(), updateSetting: vi.fn() }) };
});
vi.mock('../hooks/useAlertFeed', () => ({ useAlertFeed: () => ({ newCount: { news: 0, vulns: 0, ransomware: 0 } }) }));
vi.mock('../hooks/useKevRemoved', () => ({ useKevRemovedState: () => ({ data: null, failed: false }) }));

const { NavigationTabs } = await import('../components/Navigation/NavigationTabs');
const { LoadMoreButton } = await import('../components/Common/LoadMoreButton');
const { TagChip } = await import('../components/TagChip');
const { CveChip, ClusterPill } = await import('../components/Common/ThreatBadges');
const { TrendingStrip } = await import('../components/Newspaper/TrendingStrip');
const { KeywordListEditor } = await import('../pages/settings/KeywordListEditor');
const { ListArticle } = await import('../components/ArticleCard/ListArticle');
const { SourcesPage } = await import('../pages/SourcesPage');
const { FeedHealthPage } = await import('../pages/FeedHealthPage');
const { BookmarksPage } = await import('../pages/BookmarksPage');
const { VulnerabilitiesPage } = await import('../pages/VulnerabilitiesPage');
const { ActorPanelHost } = await import('../components/EntityPanelHosts');

let root: Root | null = null;
async function render(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(el));
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  window.location.hash = '';
});

const has = (els: Iterable<Element>, ...classes: string[]) => {
  const list = [...els];
  expect(list.length).toBeGreaterThan(0);
  for (const el of list) for (const c of classes) expect(el.classList.contains(c), `${c}: ${el.outerHTML.slice(0, 160)}`).toBe(true);
};
const TOUCH_HEIGHT = ['min-h-[44px]', 'sm:[@media(pointer:fine)]:min-h-0'];
const buttonsWith = (host: Element, text: RegExp) => [...host.querySelectorAll('button')].filter((b) => text.test(b.textContent!));

describe('header navigation between 640 and 1024 px', () => {
  it('scrolls the active tab into view, again when the tab changes', async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions) {
      expect(options).toEqual({ inline: 'nearest', block: 'nearest' });
      scrolled.push(this.getAttribute('title') ?? '');
    };
    await render(<NavigationTabs activeTab="vulnerabilities" onSelectTab={() => {}} />);
    expect(scrolled).toEqual(['Vulns']);
    await act(async () => root!.render(<NavigationTabs activeTab="bookmarks" onSelectTab={() => {}} />));
    expect(scrolled).toEqual(['Vulns', 'Saved']);
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('marks the sides the tab row continues past, for the edge fade', async () => {
    const host = await render(<NavigationTabs activeTab="newspaper" onSelectTab={() => {}} />);
    const row = host.querySelector<HTMLElement>('.fade-overflow-x')!;
    expect(row.querySelector('[aria-current="page"]')).not.toBeNull();
    Object.defineProperties(row, { scrollWidth: { value: 500, configurable: true }, clientWidth: { value: 300, configurable: true } });
    const scrollTo = (left: number) => act(() => { row.scrollLeft = left; row.dispatchEvent(new Event('scroll')); });
    scrollTo(0);
    expect(row.dataset.fade).toBe('end');
    scrollTo(100);
    expect(row.dataset.fade).toBe('both');
    scrollTo(200);
    expect(row.dataset.fade).toBe('start');
  });

  it('narrows the category dropdown, and gives Watchlist 44 px', async () => {
    const host = await render(<NavigationTabs activeTab="newspaper" onSelectTab={() => {}} />);
    has([host.querySelector('#nav-category-select')!], 'sm:max-w-[9rem]', 'lg:max-w-[210px]', 'truncate');
    const watch = buttonsWith(host, /Watchlist/);
    expect(watch).toHaveLength(2);
    has(watch, 'tap-44');
  });
});

describe('44 px touch targets', () => {
  it('Show more, trending chips', async () => {
    has((await render(<LoadMoreButton remaining={3} onClick={() => {}} />)).querySelectorAll('button'), 'tap-44');
    act(() => root!.unmount());
    const many = [1, 2, 3].map((n) => ({ ...article, id: `${n}`, title: 'CVE-2026-0001 exploited', cves: ['CVE-2026-0001'] }));
    has((await render(<TrendingStrip articles={many} stackKeywords={[]} onSearch={() => {}} />)).querySelectorAll('button'), 'tap-44');
  });

  it('small chips keep their look and grow only their hit area', async () => {
    const host = await render(<>
      <TagChip tag="Ransomware" />
      <CveChip cve="CVE-2026-0001" />
      <ClusterPill count={3} sources={['A', 'B']} />
      <KeywordListEditor label="Stack" keywords={['acme']} onChange={() => {}} placeholder="" emptyText="" chipClassName="" />
    </>);
    const small = [...host.querySelectorAll('button')].filter((b) => b.textContent !== 'Add');
    expect(small).toHaveLength(4);
    has(small, 'tap-44-hit');
  });

  it('a truncated tag chip clips its label, not its hit area', async () => {
    const host = await render(<ListArticle article={article} onOpen={() => {}} />);
    const chip = host.querySelector('.tag-chip')!;
    expect(chip.classList.contains('truncate')).toBe(false);
    has([chip.firstElementChild!], 'truncate');
  });

  it('Sources page actions', async () => {
    const host = await render(<SourcesPage onSelectFeed={() => {}} />);
    has(buttonsWith(host, /Add|OPML|Reset|Restore/), 'tap-44');
  });

  it('Feed Health actions', async () => {
    const host = await render(<FeedHealthPage onOpenSettings={() => {}} />);
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click());
    has(buttonsWith(host, /Probe|Retry|Copy|Refresh|Errors|All|Expand|Collapse|Diagnos|Disable/), 'tap-44');
  });

  it('Bookmarks folder and action buttons', async () => {
    const host = await render(<BookmarksPage onOpenArticle={() => {}} />);
    has(buttonsWith(host, /Export|Folder|General|All/), 'tap-44');
    has(host.querySelectorAll('select'), ...TOUCH_HEIGHT);
  });

  it('Vulnerabilities sub-tabs', async () => {
    const host = await render(<VulnerabilitiesPage onOpenArticle={() => {}} />);
    has(host.querySelectorAll('[role="tab"]'), 'tap-44');
  });
});

describe('data that failed to load', () => {
  it('shows no KEV count of 0 on the tab', async () => {
    const host = await render(<VulnerabilitiesPage onOpenArticle={() => {}} />);
    const kev = [...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent!.includes('KEV'))!;
    expect(kev.textContent).toBe('Known exploited (KEV)');
  });

  it('says so in the actor panel instead of opening nothing', async () => {
    await render(<ActorPanelHost id="G0007" onOpenArticle={() => {}} />);
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain("couldn't load actor data");
  });
});

describe('truncated tag chips', () => {
  it('no TagChip clips itself: overflow hidden would cut off its 44 px hit area', () => {
    const sources = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const offenders = Object.entries(sources)
      .filter(([file]) => !file.includes('.test.'))
      .flatMap(([file, text]) => (text.match(/<TagChip\b[^>]*>/g) ?? []).filter((tag) => /\btruncate\b/.test(tag)).map((m) => `${file}: ${m.slice(0, 80)}`));
    expect(offenders).toEqual([]);
  });
});
