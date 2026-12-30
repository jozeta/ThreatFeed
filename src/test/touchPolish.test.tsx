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

// Vitest hands CSS imports over empty, ?raw included, so the stylesheet is read from disk (the app's tsconfig has no Node types)
// @ts-expect-error -- node:fs has no types here
const { readFileSync } = (await import('node:fs')) as { readFileSync: (path: string, encoding: 'utf8') => string };
const INDEX_CSS = readFileSync(`${(globalThis as unknown as { process: { cwd: () => string } }).process.cwd()}/src/index.css`, 'utf8');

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
  it('scrolls only the tab row, and only when the active tab is out of view', async () => {
    const intoView = vi.fn();
    Element.prototype.scrollIntoView = intoView; // would scroll the window too
    const lefts: Record<string, number> = { Newspaper: 0, Vulns: 420, Saved: 500 };
    let row: HTMLElement | null = null;
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const tab = lefts[this.getAttribute('title') ?? ''];
      const left = tab === undefined ? 0 : tab - (row?.scrollLeft ?? 0);
      const width = tab === undefined ? 300 : 80;
      return { left, right: left + width, width, top: 0, bottom: 40, height: 40, x: left, y: 0, toJSON: () => ({}) };
    });
    const host = await render(<NavigationTabs activeTab="newspaper" onSelectTab={() => {}} />);
    row = host.querySelector<HTMLElement>('.fade-overflow-x')!;
    const show = (tab: 'newspaper' | 'vulnerabilities' | 'bookmarks') => act(async () => root!.render(<NavigationTabs activeTab={tab} onSelectTab={() => {}} />));
    expect(row.scrollLeft).toBe(0);
    await show('vulnerabilities'); // 420–500 in a 300 px row
    expect(row.scrollLeft).toBe(232); // 200 past the edge, plus the fade's 32
    await show('bookmarks');
    expect(row.scrollLeft).toBe(312);
    await show('newspaper');
    expect(row.scrollLeft).toBe(0);
    expect(intoView).not.toHaveBeenCalled();
    rect.mockRestore();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('moves an active tab out from under the edge fade', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const lefts: Record<string, number> = { Newspaper: 0, Briefing: 200 };
    let row: HTMLElement | null = null;
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const tab = lefts[this.getAttribute('title') ?? ''];
      const left = tab === undefined ? 0 : tab - (row?.scrollLeft ?? 0);
      const width = tab === undefined ? 300 : 80;
      return { left, right: left + width, width, top: 0, bottom: 40, height: 40, x: left, y: 0, toJSON: () => ({}) };
    });
    const host = await render(<NavigationTabs activeTab="newspaper" onSelectTab={() => {}} />);
    row = host.querySelector<HTMLElement>('.fade-overflow-x')!;
    row.dataset.fade = 'end'; // the row continues past its right edge, so the last 2rem (32 px) is faded
    await act(async () => root!.render(<NavigationTabs activeTab="briefing" onSelectTab={() => {}} />));
    // Briefing spans 200–280 in a 300 px row: inside the row, but 12 px of it under the fade
    expect(row.scrollLeft).toBe(12);
    rect.mockRestore();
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
    has(small.slice(0, 3), 'tap-44-hit');
    has(small.slice(3), 'tap-44'); // a remove button is a real box: an unseen one would reach the next row's chip
  });

  it('a truncated tag chip clips its label, not its hit area', async () => {
    const host = await render(<ListArticle article={article} onOpen={() => {}} />);
    const chip = host.querySelector('.tag-chip')!;
    expect(chip.classList.contains('truncate')).toBe(false);
    has([chip.firstElementChild!], 'truncate');
  });

  it('nothing around the list category chip clips its hit area', async () => {
    const host = await render(<ListArticle article={article} onOpen={() => {}} />);
    for (let el = host.querySelector('.tag-chip')!.parentElement!; el.tagName !== 'ARTICLE'; el = el.parentElement!) {
      expect(el.className).not.toMatch(/(^| )(truncate|overflow-hidden)( |$)/);
    }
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

const TOUCH_MIN = ['min-h-[44px]', 'sm:[@media(pointer:fine)]:min-h-0'];
const { SettingsPage } = await import('../pages/SettingsPage');

describe('Settings', () => {
  it('every button is 44 px tall on touch: segmented choices included', async () => {
    const host = await render(<SettingsPage />);
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.length).toBeGreaterThan(30);
    const small = buttons.filter((b) => !/(^| )(tap-44|tap-44-hit|min-h-\[44px\])( |$)/.test(b.className));
    expect(small.map((b) => b.outerHTML.slice(0, 120))).toEqual([]);
  });

  it('draws the selected swatch check mark in the on-accent colour', async () => {
    const host = await render(<SettingsPage />);
    const check = host.querySelector('button[title="Crimson"] svg')!;
    expect(check.classList.contains('text-on-accent')).toBe(true);
  });
});

describe('navigation on touch screens', () => {
  it('header tabs and the phone bottom bar are 44 px tall', async () => {
    const host = await render(<NavigationTabs activeTab="newspaper" onSelectTab={() => {}} />);
    has(host.querySelectorAll('.fade-overflow-x > button'), ...TOUCH_MIN);
    has(document.body.querySelectorAll('nav.fixed button'), 'min-h-[44px]');
  });
});

describe('headlines and footnote links keep their look with a 44 px hit area', () => {
  const sources = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const lines = Object.entries(sources)
    .filter(([file]) => !file.includes('.test.'))
    .flatMap(([file, text]) => text.split('\n').map((line) => ({ file, line: line.trim() })));
  const untouched = (found: typeof lines) => found.filter((f) => !/tap-44/.test(f.line)).map((f) => `${f.file}: ${f.line.slice(0, 90)}`);

  it('article headline buttons', () => {
    const headlines = lines.filter((f) => /<button onClick=\{\(\) => onOpen(Article)?\(/.test(f.line) && f.line.includes('font-serif'));
    expect(headlines.length).toBeGreaterThan(8);
    expect(untouched(headlines)).toEqual([]);
  });

  it('Ransomware.live and cvemon links', () => {
    const links = lines.filter((f) => /<a [^>]*href=(\{cvemonUrl|"https:\/\/(www\.ransomware\.live|cvemon)|\{a\.link\})/.test(f.line));
    expect(links.length).toBeGreaterThan(3);
    expect(untouched(links)).toEqual([]);
  });

  it('the Trending badge link', async () => {
    const { TrendingBadge } = await import('../pages/vulns/signals');
    const signals = { cvemon: { 'CVE-2026-0001': { rank: 1 } }, trending: [{ cve: 'CVE-2026-0001', rank: 1 }] };
    const host = await render(<TrendingBadge cve="CVE-2026-0001" signals={signals as never} />);
    has(host.querySelectorAll('a'), 'tap-44-hit');
  });

  it('feed URL links in Sources and Feed Health, whose text truncates inside them', async () => {
    for (const page of [<SourcesPage onSelectFeed={() => {}} />, <FeedHealthPage onOpenSettings={() => {}} />]) {
      const host = await render(page);
      const link = host.querySelector('a[href="https://example.com/rss"]')!;
      has([link], 'tap-44-tall');
      expect(link.classList.contains('truncate')).toBe(false);
      expect(link.querySelector('.truncate')).not.toBeNull();
      act(() => root!.unmount());
    }
  });
});

describe('the last small controls from the touch sweep', () => {
  const sources = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

  it('keeps 44 px on wide touch screens too: the mouse alone drops it', () => {
    const offenders = Object.entries(sources)
      .filter(([file]) => !file.includes('.test.') && !file.includes('ReaderModal'))
      .filter(([, text]) => /sm:min-h-0/.test(text))
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it('icon buttons inside Settings chips are real 44 px boxes', async () => {
    const host = await render(<SettingsPage />);
    const icons = [...host.querySelectorAll('button[title^="Remove "][title$="from watchlist"], button[title^="Delete folder"]')];
    has(icons, 'tap-44');
    has(host.querySelectorAll('button[title^="Section is"]'), 'tap-44');
    for (const label of [...host.querySelectorAll('input[type="checkbox"]:not(.sr-only)')].map((i) => i.closest('label'))) {
      if (label) has([label], 'min-h-[44px]');
    }
  });

  it('header tabs are 44 px wide as well', async () => {
    const host = await render(<NavigationTabs activeTab="newspaper" onSelectTab={() => {}} />);
    has(host.querySelectorAll('.fade-overflow-x > button'), '[@media(pointer:coarse)]:min-w-[44px]');
  });
});

describe('filter panel and reader', () => {
  const sources = import.meta.glob(['../components/FilterBar/FilterBar.tsx', '../components/Reader/ReaderModal.tsx', '../pages/BookmarksPage.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

  it('gives every control a 44 px height or hit area on touch', () => {
    const bare = Object.entries(sources).flatMap(([file, text]) =>
      (text.match(/<(button|select|textarea|input|a)\b(?:=>|[^>])*>/g) ?? [])
        .filter((tag) => !/tap-44|min-h-\[|type="(checkbox|file)"/.test(tag))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, ' ').slice(0, 110)}`));
    expect(bare).toEqual([]);
  });

  it('removes an active filter with a real button, not a bare icon', () => {
    expect(sources['../components/FilterBar/FilterBar.tsx']).not.toMatch(/<X [^>]*onClick/);
  });
});

describe('an unseen hit box never reaches past its own place', () => {
  const sources = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const app = Object.entries(sources).filter(([file]) => !file.includes('.test.'));
  const lines = app.flatMap(([file, text]) => text.split('\n').map((line) => `${file}: ${line.trim()}`));

  it('is used only on chips, which reserve room for it: never on text or on a positioned button', () => {
    const offenders = lines.filter((l) => l.includes('tap-44-hit') && (!/rounded|\$\{tag\}|tag-chip/.test(l) || /\babsolute\b|font-serif|underline/.test(l.replace('hover:underline', ''))));
    expect(offenders).toEqual([]);
  });

  it('chip rows need no padding tricks', () => {
    expect(lines.filter((l) => /pointer:coarse\)\]:-m[ytb]-/.test(l))).toEqual([]);
  });

  it('puts tap-44 on controls, never on the icon inside one', () => {
    const icons = app.flatMap(([file, text]) => (text.match(/<(Copy|Check|X|Plus|Trash2|ExternalLink|Star|Folder|Bell|BellOff|RefreshCw)\b[^>]*\btap-44[^>]*>/g) ?? []).map((m) => `${file}: ${m}`));
    expect(icons).toEqual([]);
  });

  it('leaves the disclosure marker of a summary alone', () => {
    const forced = lines.filter((l) => /<summary [^>]*(tap-44(?![-\w])|!flex|!block)/.test(l));
    expect(forced).toEqual([]);
  });

  it('keeps a mouse-desktop ellipsis: a truncating span inside a button is a block', () => {
    expect(lines.filter((l) => /<button .*><span className="truncate">/.test(l))).toEqual([]);
  });

  it('the saved search field keeps its text clear of the 44 px clear button', () => {
    const page = sources['../pages/BookmarksPage.tsx'];
    expect(page).toMatch(/\[@media\(pointer:coarse\)\]:pr-14/);
  });
});

describe('dialogs and TV mode on touch screens', () => {
  const TOUCH_CLASS = /(^| )(tap-44|tap-44-tall|min-h-\[44px\])( |$)/;
  const bare = (root: Element) =>
    [...root.querySelectorAll('button, a[href], input:not([type="checkbox"]):not([type="file"]), select, textarea')]
      .filter((el) => !TOUCH_CLASS.test(el.getAttribute('class') ?? ''))
      .map((el) => el.outerHTML.slice(0, 120));

  it('Customize sections: every control', async () => {
    const { CustomizeSectionsModal } = await import('../components/Newspaper/CustomizeSectionsModal');
    await render(<CustomizeSectionsModal isOpen onClose={() => {}} />);
    const modal = document.body.querySelector('.glass-modal')!;
    expect(modal.querySelectorAll('input').length).toBeGreaterThan(3);
    expect(bare(modal)).toEqual([]);
  });

  it('source add and keyword monitor dialogs: every control', async () => {
    const host = await render(<SourcesPage onSelectFeed={() => {}} />);
    for (const open of [/Add Custom Feed/, /Monitor/]) {
      await act(async () => buttonsWith(host, open)[0].click());
      const modal = host.querySelector('.glass-modal')!;
      expect(modal.querySelectorAll('input').length).toBeGreaterThan(0);
      expect(bare(modal)).toEqual([]);
      await act(async () => buttonsWith(modal, /Cancel/)[0].click());
    }
  });

  it('alert rule editor: every control, nested groups included', async () => {
    const { RuleEditor } = await import('../pages/settings/RuleEditor');
    const draft = { id: 'r', name: '', kind: 'news', enabled: true, notify: false, root: { op: 'all', items: [] }, createdAt: '', updatedAt: '' } as const;
    const host = await render(<RuleEditor rule={draft as never} isNew lists={{ watchlistKeywords: [], stackKeywords: [], watchedCves: [] }}
      onSave={() => {}} onCancel={() => {}} preview={() => 0} onDuplicate={() => {}} requestNotify={async () => true} />);
    await act(async () => buttonsWith(host, /\+ group/)[0].click());
    expect(host.querySelector('input[aria-label="Rule name"]')).not.toBeNull();
    expect(bare(host)).toEqual([]);
  });

  it('the TV exit button', () => {
    const shell = (import.meta.glob('../components/tv/TvShell.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['../components/tv/TvShell.tsx'];
    const exit = shell.match(/<button[^>]*aria-label="Exit TV mode"[^>]*>/s)![0];
    expect(exit).toMatch(/\btap-44\b/);
  });
});

describe('safe areas of TV mode and centred dialogs', () => {
  const css = INDEX_CSS;
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf('}', at));
  };
  const sources = import.meta.glob('../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

  it('a centred dialog keeps clear of every inset, and fits the visible height', () => {
    const pad = rule('.modal-safe');
    for (const side of ['top', 'right', 'bottom', 'left']) expect(pad).toContain(`max(1rem, env(safe-area-inset-${side}))`);
    const height = rule('.modal-safe > .modal-safe-h');
    expect(height).toMatch(/min\(var\(--modal-max-h\), calc\(100dvh - max\(1rem, env\(safe-area-inset-top\)\) - max\(1rem, env\(safe-area-inset-bottom\)\)\)\)/);
  });

  it('browsers without dvh keep the dialog\'s own vh cap', () => {
    // var() makes an unsupported 100dvh fail only at computed-value time, which would drop max-height to none
    const at = css.indexOf('.modal-safe > .modal-safe-h {');
    const supports = css.lastIndexOf('@supports (height: 100dvh)', at);
    expect(supports).toBeGreaterThan(-1);
    expect(css.slice(supports, at)).not.toMatch(/\n\}/); // no closing brace between the @supports and the rule
  });

  it('every centred overlay uses it, and every capped dialog its height', () => {
    const overlays = Object.entries(sources).filter(([file]) => !file.includes('.test.'))
      .flatMap(([file, text]) => (text.match(/<div[^>]*className="fixed inset-0[^"]*items-(center|start)[^"]*"/g) ?? []).map((tag) => `${file}: ${tag}`));
    expect(overlays.length).toBeGreaterThanOrEqual(6);
    expect(overlays.filter((o) => !/\bmodal-safe\b/.test(o) || /\bp-4\b/.test(o))).toEqual([]);
    const capped = Object.entries(sources).filter(([file]) => !file.includes('.test.'))
      .flatMap(([file, text]) => (text.match(/className="glass-modal[^"]*max-h-\[[^"]*"/g) ?? []).map((tag) => `${file}: ${tag}`));
    expect(capped.length).toBeGreaterThanOrEqual(3);
    expect(capped.filter((c) => !/\bmodal-safe-h\b/.test(c) || !/\[--modal-max-h:\d+vh\]/.test(c))).toEqual([]);
  });

  it('a scrolling dialog taller than the screen starts at its top, instead of overflowing both edges', () => {
    const scrolling = Object.entries(sources).filter(([file]) => !file.includes('.test.'))
      .flatMap(([file, text]) => [...text.matchAll(/className="fixed inset-0[^"]*overflow-y-auto[^"]*modal-safe[^"]*"[^<]*<div className="glass-modal[^"]*"/g)].map((m) => `${file}: ${m[0]}`));
    expect(scrolling.length).toBe(3);
    expect(scrolling.filter((s) => /items-center/.test(s) || !/glass-modal[^"]*\bmy-auto\b/.test(s))).toEqual([]);
  });

  it('the feed debugger overlay starts at the top of the screen: its page spaces its children', () => {
    expect(sources['../pages/FeedHealthPage.tsx']).toMatch(/<div className="fixed inset-0 z-50 !mt-0 [^"]*modal-safe/);
  });

  it('TV mode: the walls, the footer and the exit button', () => {
    const wall = rule('.tv-wall');
    for (const side of ['top', 'right', 'bottom', 'left']) expect(wall).toContain(`env(safe-area-inset-${side})`);
    const footer = rule('.tv-footer');
    expect(footer).toContain('env(safe-area-inset-right)');
    expect(footer).toContain('env(safe-area-inset-bottom)');
    const exit = rule('.tv-exit');
    expect(exit).toContain('env(safe-area-inset-top)');
    expect(exit).toContain('env(safe-area-inset-right)');
    expect(sources['../components/tv/TvShell.tsx']).toMatch(/aria-label="Exit TV mode"\s+className="tv-exit /);
  });
});

describe('links inside a sentence', () => {
  const sources = import.meta.glob(['../pages/MyFeedPage.tsx', '../pages/settings/AlertRulesSettings.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const css = INDEX_CSS;

  it('get an unseen 44 px box on touch, and keep their look', () => {
    expect(sources['../pages/MyFeedPage.tsx']).toMatch(/<a href=\{buildHash\('settings', 'alert-rules'\)\} className="[^"]*\btap-44-inline\b/);
    expect(sources['../pages/settings/AlertRulesSettings.tsx']).toMatch(/<a href=\{`#\$\{source\.anchor\}`\} className="[^"]*\btap-44-inline\b"[^\n]*>edit<\/a>/);
    const box = css.slice(css.indexOf('.tap-44-inline::after'));
    expect(box.slice(0, box.indexOf('}'))).toMatch(/width: max\(100%, 44px\);[\s\S]*height: max\(100%, 44px\);/);
  });

  it('the article-age choices are 44 px wide on a phone', async () => {
    const host = await render(<SettingsPage />);
    const grid = buttonsWith(host, /^14d$/)[0].parentElement!;
    has([grid], 'grid-cols-6', 'max-sm:gap-1');
  });
});
