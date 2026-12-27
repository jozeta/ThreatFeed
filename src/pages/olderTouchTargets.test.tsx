// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AlertRow } from '../hooks/useAlertFeed';
import type { Article, VulnData } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const article: Article = {
  id: 'a', title: 'A headline', url: 'https://example.com/a', sourceId: 's', sourceName: 'Source', tags: ['tag'], categories: ['News'],
  publishedAt: new Date().toISOString(), fetchedAt: new Date().toISOString(), read: false, viewed: false, bookmarked: false,
};
const newsRow = (ruleId: string): AlertRow => ({
  kind: 'news', ref: 'a', isNew: false, firstMatchedAt: article.publishedAt,
  matches: [{ ruleId, ruleName: ruleId, kind: 'news', itemId: 'a', ref: 'a', title: 'A headline', firstMatchedAt: article.publishedAt, notifiable: false }],
}) as AlertRow;

vi.mock('../services/intelligence/cvss', async (actual) => ({ ...(await actual<object>()), fetchCveDescription: vi.fn(async () => null) }));
vi.mock('../services/intelligence/cveWatch', async (actual) => ({
  ...(await actual<object>()),
  fetchEpssHistory: vi.fn(async () => []),
  fetchEpssScores: vi.fn(async () => new Map()),
  loadWatchStore: vi.fn(async () => ({ seen: {} })),
}));
vi.mock('../context/FeedContext', () => ({
  useFeeds: () => ({ articles: [article], feeds: [], incidents: null, cveIntel: {}, toggleBookmark: vi.fn(), toggleRead: vi.fn(), kevRemoved: null, ensureKevRemoved: vi.fn() }),
}));
vi.mock('../context/FilterContext', async (importActual) => ({
  ...(await importActual<object>()),
  useFilter: () => ({ filters: {}, updateFilter: vi.fn(), resetFilters: vi.fn(), hasActiveFilters: false }),
}));
vi.mock('../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: { ...actual.DEFAULT_SETTINGS, layout: 'list' }, updateSettings: vi.fn() }) };
});
vi.mock('../hooks/useAlertFeed', () => ({
  useAlertFeed: () => ({ news: [newsRow('one'), newsRow('two')], vulns: [], ransomware: [], newCount: { news: 0, vulns: 0, ransomware: 0 }, markSeen: vi.fn() }),
}));
vi.mock('../hooks/useVulns', () => ({ useVulns: () => null, useRansomwareIntel: () => null }));
vi.mock('../hooks/useLeakSiteVictims', () => ({ useLeakSiteVictims: () => ({ victims: [], structured: true }) }));
vi.mock('../hooks/useCveSignals', () => ({ useCveSignals: () => ({ data: null }) }));
vi.mock('../hooks/useKevRemoved', () => ({ useKevRemoved: () => null, kevRemovedMap: () => new Map() }));

const { MyFeedPage } = await import('./MyFeedPage');
const { RansomwarePage } = await import('./RansomwarePage');
const { BreachesTab } = await import('./incidents/BreachesTab');
const { PublicReportsTab } = await import('./incidents/PublicReportsTab');
const { NavigationTabs } = await import('../components/Navigation/NavigationTabs');
const { VictimsTab } = await import('./incidents/VictimsTab');
const { GroupsTab } = await import('./incidents/GroupsTab');
const { WatchingTab } = await import('./vulns/WatchingTab');
const { KevTab } = await import('./vulns/KevTab');
const { CvePanel } = await import('./vulns/CvePanel');
const { CweChip } = await import('./vulns/shared');
const { CveTimelineList } = await import('./vulns/signals');
const { ThumbnailArticle } = await import('../components/ArticleCard/ThumbnailArticle');
const { HeroArticle } = await import('../components/ArticleCard/HeroArticle');
const { BannerArticle } = await import('../components/ArticleCard/BannerArticle');
const { FeatureArticle } = await import('../components/ArticleCard/FeatureArticle');
const { TextArticle } = await import('../components/ArticleCard/TextArticle');
const { QuarterBriefArticle } = await import('../components/ArticleCard/QuarterBriefArticle');
const { ListArticle } = await import('../components/ArticleCard/ListArticle');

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

const has = (el: Element | null | undefined, ...classes: string[]) => {
  expect(el).toBeTruthy();
  for (const c of classes) expect(el!.className.split(' '), el!.outerHTML.slice(0, 140)).toContain(c);
};
const button = (host: Element, text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
const TOUCH_HEIGHT = ['min-h-[44px]', 'sm:[@media(pointer:fine)]:min-h-0'];
/** Wrapping on phones and touch screens only, the same conditions as .tap-44 */
const TOUCH_WRAP = ['max-sm:flex-wrap', '[@media(pointer:coarse)]:flex-wrap'];

describe('44 px touch targets on the remaining small controls', () => {
  it('both category dropdowns in the navigation', async () => {
    const selects = [...(await render(<NavigationTabs activeTab="newspaper" onSelectTab={() => {}} />)).querySelectorAll('select')];
    expect(selects).toHaveLength(2);
    for (const s of selects) has(s, ...TOUCH_HEIGHT);
  });

  it.each([
    ['victims', () => <VictimsTab victims={[]} structured intel={null} />, 3],
    ['groups', () => <GroupsTab victims={[]} intel={null} onOpenGroup={() => {}} />, 1],
    ['breaches', () => <BreachesTab breaches={[]} />, 1],
  ])('dropdowns on the %s tab', async (_name, element, count) => {
    const selects = [...(await render(element())).querySelectorAll('select')];
    expect(selects).toHaveLength(count);
    for (const s of selects) has(s, ...TOUCH_HEIGHT);
  });

  it('CWE chips: a small chip with a 44 px hit area', async () => {
    has((await render(<CweChip cwe="CWE-79" />)).querySelector('button'), 'tap-44-hit');
  });

  it('the CVSS slider', async () => {
    const host = await render(<KevTab kev={[]} kevRemoved={null} hiddenVendorCount={0} news={new Map()} exploits={{}} cweNames={{}} stackKeywords={[]} onOpenCve={() => {}} />);
    has(host.querySelector('input[type="range"]'), ...TOUCH_HEIGHT);
  });

  it('My Feed rule chips', async () => {
    const host = await render(<MyFeedPage onOpenArticle={() => {}} />);
    for (const t of ['All', 'one', 'two']) has(button(host, t), 'tap-44');
  });

  it('Ransomware page tabs and the search field of each tab', async () => {
    const host = await render(<RansomwarePage onOpenArticle={() => {}} />);
    const tabs = [...host.querySelectorAll('[role="tab"]')];
    expect(tabs).toHaveLength(6);
    for (const t of tabs) has(t, 'tap-44');
    has(host.querySelector('input[placeholder="Victim, domain…"]'), ...TOUCH_HEIGHT);
  });

  it.each([
    ['Groups', () => <GroupsTab victims={[]} intel={null} onOpenGroup={() => {}} />, 'Group, alias'],
    ['Public reports', () => <PublicReportsTab attacks={[]} />, 'Organisation'],
    ['Data breaches', () => <BreachesTab breaches={[]} />, 'Company or domain'],
  ])('%s search field', async (_name, element, placeholder) => {
    const host = await render(element());
    has(host.querySelector(`input[placeholder^="${placeholder}"]`), ...TOUCH_HEIGHT);
  });

  it('CVE panel news headlines', async () => {
    await render(<CvePanel cve="CVE-2026-0001" vulns={null} news={[article]} watched={false} onToggleWatch={() => {}} onOpenArticle={() => {}} onClose={() => {}} />);
    // In the timeline and in the "In the news" list
    const headlines = [...document.body.querySelectorAll('button')].filter((b) => b.textContent === 'A headline');
    expect(headlines).toHaveLength(2);
    for (const b of headlines) has(b, 'tap-44', '!justify-start', 'text-left');
  });

  it('CVE timeline: the headline stays on its own line and the label on the dot', async () => {
    const events = [{ kind: 'news' as const, date: '2026-10-01', label: 'First report', url: 'https://example.com/a', detail: 'A headline', articleId: 'a' }];
    const host = await render(<CveTimelineList events={events} onOpenArticle={() => {}} />);
    // .tap-44 turns the button into an inline-flex box on touch, so a block element around it starts the line
    const detail = button(host, 'A headline')!;
    expect(detail.parentElement!.tagName).toBe('DIV');
    expect(detail.parentElement!.childElementCount).toBe(1);
    has(host.querySelector('a'), 'tap-44', '!justify-start', '!items-start');
  });

  it('Watching tab: unwatch button and CVE input', async () => {
    const host = await render(<WatchingTab watched={['CVE-2026-0001']} vulns={null as unknown as VulnData} cveIntel={{}} articles={[]} onWatch={() => {}} onUnwatch={() => {}} onOpenCve={() => {}} />);
    has(host.querySelector('button[aria-label="Stop watching CVE-2026-0001"]'), 'tap-44');
    has(host.querySelector('input[aria-label="CVE to watch"]'), ...TOUCH_HEIGHT);
  });
});

describe('article cards on touch screens', () => {
  const open = () => {};
  it.each([
    ['newspaper thumbnail', () => <ThumbnailArticle article={article} onOpen={open} variant="newspaper" />],
    ['thumbnail', () => <ThumbnailArticle article={article} onOpen={open} />],
    ['hero', () => <HeroArticle article={article} onOpen={open} />],
    ['banner', () => <BannerArticle article={article} onOpen={open} />],
    ['feature', () => <FeatureArticle article={article} onOpen={open} />],
    ['text', () => <TextArticle article={article} onOpen={open} />],
    ['quarter brief', () => <QuarterBriefArticle article={article} onOpen={open} />],
  ])('%s card: 44 px actions on a row that wraps', async (_name, element) => {
    const host = await render(element());
    const action = host.querySelector('button[aria-label="Bookmark article"]');
    has(action, 'tap-44');
    const actions = action!.parentElement!;
    has(actions, 'max-sm:ml-auto', '[@media(pointer:coarse)]:ml-auto', ...TOUCH_WRAP);
    const footer = actions.parentElement!;
    // Footers that already wrap everywhere keep doing so
    if (!footer.classList.contains('flex-wrap')) has(footer, ...TOUCH_WRAP);
  });
});

describe('newspaper thumbnail on touch screens', () => {
  it('gives the actions the whole card width, under image and text', async () => {
    const host = await render(<ThumbnailArticle article={article} onOpen={() => {}} variant="newspaper" />);
    const footer = host.querySelector('button[aria-label="Bookmark article"]')!.parentElement!.parentElement!;
    const column = footer.parentElement!;
    has(column.parentElement, ...TOUCH_WRAP);
    has(column, 'max-sm:contents', '[@media(pointer:coarse)]:contents');
    has(column.firstElementChild, 'flex-1', 'min-w-0');
    has(footer, 'w-full');
  });
});

describe('compact list below 1024 px', () => {
  // max-lg alone: phones, tablets and narrow mouse windows. From 1024 px the one-line row is untouched
  it('puts time, badges and source under a full-width headline, whatever the pointer', async () => {
    const host = await render(<ListArticle article={article} onOpen={() => {}} />);
    const headline = host.querySelector('h4')!.parentElement!;
    has(headline, 'max-lg:order-1', 'max-lg:basis-[calc(100%-1.25rem)]');
    has(headline.parentElement, 'max-lg:flex-wrap', 'max-lg:gap-y-1');
    const time = host.querySelector('time')!;
    has(time, 'max-lg:order-2', 'max-lg:ml-5', 'max-lg:w-auto');
    has(time.nextElementSibling, 'max-lg:order-2');
    // The source column shows from 768 px: it belongs on the meta line, not before the headline
    has(headline.nextElementSibling, 'max-lg:order-2');
    expect(host.querySelector('article')!.innerHTML).not.toContain('pointer:coarse)]:order');
  });
});
