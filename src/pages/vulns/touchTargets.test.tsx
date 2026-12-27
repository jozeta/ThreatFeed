// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../../utils/date';
import type { Article, KevEntry, VulnData } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

vi.mock('../../services/intelligence/cvss', async (actual) => ({ ...(await actual<object>()), fetchCveDescription: vi.fn(async () => null) }));
vi.mock('../../services/intelligence/cveWatch', async (actual) => ({ ...(await actual<object>()), fetchEpssHistory: vi.fn(async () => []) }));
vi.mock('../../context/FeedContext', () => ({
  useFeeds: () => ({ kevRemoved: null, ensureKevRemoved: vi.fn(), toggleBookmark: vi.fn(), toggleRead: vi.fn() }),
}));
vi.mock('../../hooks/useCveSignals', () => ({ useCveSignals: () => ({ data: null }) }));
vi.mock('../../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: actual.DEFAULT_SETTINGS, updateSettings: vi.fn() }) };
});

const { KevTab } = await import('./KevTab');
const { CvePanel } = await import('./CvePanel');
const { ExploitedSourceChips } = await import('./signals');
const { ListArticle } = await import('../../components/ArticleCard/ListArticle');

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

const expectTap = (els: Iterable<Element>) => {
  const list = [...els];
  expect(list.length).toBeGreaterThan(0);
  for (const el of list) expect(el.classList.contains('tap-44'), el.outerHTML.slice(0, 120)).toBe(true);
};
const buttons = (host: Element, text: string | RegExp) =>
  [...host.querySelectorAll('button')].filter((b) => (typeof text === 'string' ? b.textContent!.trim() === text : text.test(b.textContent!)));
/** 44 px on phones and touch screens only: the height is dropped from sm up with a mouse */
const TOUCH_HEIGHT = ['min-h-[44px]', 'sm:[@media(pointer:fine)]:min-h-0'];

const today = localDayKey(Date.now());
const entry: KevEntry = {
  cve: 'CVE-2026-0001', vendor: 'Acme', product: 'Widget', name: 'Widget RCE', dateAdded: today, ransomware: true, cwes: ['CWE-79'],
};

describe('44 px touch targets on the KEV tab', () => {
  const tab = () => (
    <KevTab kev={[entry]} kevRemoved={null} hiddenVendorCount={0} news={new Map()} exploits={{}} cweNames={{}} stackKeywords={[]} onOpenCve={() => {}} />
  );

  it('the table box shows a cue while it scrolls sideways', async () => {
    const box = (await render(tab())).querySelector('table')!.parentElement!;
    expect(box.classList.contains('overflow-x-auto')).toBe(true);
    expect(box.classList.contains('scroll-shadow-x')).toBe(true);
  });

  it('CVE ids in the table, the cards and Patch first', async () => {
    const host = await render(tab());
    expectTap(buttons(host.querySelector('tbody')!, entry.cve));
    expectTap(buttons(host.querySelector('ul.md\\:hidden')!, entry.cve));
    expectTap(buttons(host.querySelector('ol')!, entry.cve));
  });

  it('range and ransomware chips, keeping the icon apart from its label', async () => {
    const host = await render(tab());
    for (const label of ['30 days', '90 days', '1 year', 'All', 'Ransomware-linked']) expectTap(buttons(host, label));
    expect(buttons(host, 'Ransomware-linked')[0].classList.contains('gap-1')).toBe(true);
  });

  it('the vendor select and the search field', async () => {
    const host = await render(tab());
    for (const el of [host.querySelector('select[aria-label="Filter by vendor"]')!, host.querySelector('input[placeholder="CVE, product…"]')!]) {
      for (const c of TOUCH_HEIGHT) expect(el.classList.contains(c)).toBe(true);
    }
  });

  it('clickable vendor, product and weakness bars and the vendor page button', async () => {
    const host = await render(tab());
    const bars = [...host.querySelectorAll('aside li > button:first-child')];
    expectTap(bars);
    for (const text of [/^Acme1$/, /^Acme Widget1$/, /^CWE-79/]) expect(bars.some((b) => text.test(b.textContent!))).toBe(true);
    for (const b of bars) expect(b.classList.contains('!justify-start')).toBe(true);
    expectTap(host.querySelectorAll('button[aria-label="Acme vendor page"]'));
  });
});

describe('44 px touch targets in the CVE panel', () => {
  it('Watch, Close, exploit, source, advisory and group links', async () => {
    const vulns = {
      kev: [entry], notable: [], epssTop: [], cweNames: {},
      advisories: [{ id: 'GHSA-1', cve: entry.cve, url: 'https://example.com/ghsa' }],
      exploits: { [entry.cve]: { msf: ['exploit/x'], nuclei: 'n.yaml', pocUrls: ['https://github.com/a/b'], pocs: 1 } },
      cveGroups: { [entry.cve]: ['Akira'] },
    } as unknown as VulnData;
    await render(
      <CvePanel cve={entry.cve} vulns={vulns} signals={{ exploitDb: { [entry.cve]: [1] }, exploited: {}, trending: [] } as never} news={[]} watched={false} onToggleWatch={() => {}} onOpenArticle={() => {}} onClose={() => {}} />
    );
    const panel = document.querySelector('[role="dialog"]')!;
    expectTap(buttons(panel, 'Watch'));
    expectTap(panel.querySelectorAll('button[aria-label="Close"]'));
    const links = [...panel.querySelectorAll('a[href]')].filter((a) => !a.closest('p'));
    for (const text of [/^Metasploit:/, /^Nuclei detection/, /^PoC:/, /^Exploit-DB 1/, /^NVD/, /^CVE\.org/, /^GHSA-1/, /Akira/]) {
      expect(links.some((a) => text.test(a.textContent!.trim())), String(text)).toBe(true);
    }
    expectTap(links);
  });
});

describe('44 px touch targets on exploited-source chips', () => {
  it('are not held at 28 px by their own height class', async () => {
    const host = await render(<ExploitedSourceChips sources={[{ source: 'kev', label: 'CISA KEV', url: 'https://example.com' }]} />);
    const classes = host.querySelector('a')!.className.split(' ');
    expect(classes).toContain('min-h-[44px]');
    expect(classes).toContain('sm:[@media(pointer:fine)]:min-h-[28px]');
    expect(classes).not.toContain('min-h-[28px]');
  });
});

describe('44 px touch targets in article list rows', () => {
  const article: Article = {
    id: 'a', title: 'A headline', url: 'https://example.com/a', sourceId: 's', sourceName: 'Source', tags: [], categories: [],
    publishedAt: new Date().toISOString(), fetchedAt: new Date().toISOString(), read: false, viewed: false, bookmarked: false,
  };

  it('action icons, on their own line on phones and tablets so the headline keeps its width', async () => {
    const host = await render(<ListArticle article={article} onOpen={() => {}} />);
    const actions = ['Mark as read', 'Bookmark article', 'Share article', 'Open original website', 'Open in Reader view']
      .map((label) => host.querySelector(`button[aria-label="${label}"]`)!);
    expectTap(actions);
    // One line again from xl, and from sm with a mouse (where the buttons stay small)
    const classes = host.querySelector('article')!.className.split(' ');
    for (const c of ['flex-wrap', 'sm:[@media(pointer:fine)]:flex-nowrap', 'xl:flex-nowrap']) expect(classes).toContain(c);
    expect(classes).not.toContain('sm:flex-nowrap');
  });
});
