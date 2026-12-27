import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThreatData } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let loaded: ThreatData | null = null;
vi.mock('../../hooks/useThreat', () => ({ useThreat: () => loaded }));
vi.mock('../../context/FeedContext', () => ({ useFeeds: () => ({ lastUpdated: null, snapshotGeneratedAt: null }) }));

const { ThreatBadge } = await import('./ThreatBadge');
const { default: TvFooter } = await import('../tv/TvFooter');

const orange: ThreatData = {
  version: 1,
  generatedAt: new Date(2026, 11, 27, 13, 5).toISOString(),
  level: 'orange',
  kev7d: 23,
  zeroDays7d: 2,
  recentZeroDays: ['apple', 'android', 'chrome', 'microsoft', 'apple', 'chrome'].map((platform, i) => ({
    cve: `CVE-2026-100${i}`, platform: platform as ThreatData['recentZeroDays'][number]['platform'], date: `2026-12-2${6 - i}`,
  })),
};

let cleanup: (() => void) | undefined;
function mount(el: React.ReactElement) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(el));
  cleanup = () => { act(() => root.unmount()); host.remove(); };
  return host;
}
const badge = (props: { threat: ThreatData | null; collapsed?: boolean }) => mount(createElement(ThreatBadge, props));
const button = (host: HTMLElement) => host.querySelector('button')!;
const dialog = (host: HTMLElement) => host.querySelector<HTMLElement>('[role="dialog"]');
const open = (host: HTMLElement) => act(() => button(host).click());
const pressEscape = () => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  loaded = null;
  vi.useRealTimers();
});

describe('ThreatBadge', () => {
  it('renders nothing until the data is there', () => {
    expect(badge({ threat: null }).innerHTML).toBe('');
  });

  it('shows the level as text with a coloured dot, as a 44 px popover button', () => {
    const host = badge({ threat: orange });
    expect(button(host).textContent).toBe('THREAT · HIGH');
    expect(button(host).classList.contains('tap-44')).toBe(true);
    expect(button(host).getAttribute('aria-haspopup')).toBe('dialog');
    expect(button(host).getAttribute('aria-expanded')).toBe('false');
    expect(button(host).querySelector('.bg-orange-500')).not.toBeNull();
    expect(dialog(host)).toBeNull();
  });

  it('opens a popover with the numbers, rules, time and links, and moves focus into it', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 18, 0) });
    const host = badge({ threat: orange });
    open(host);
    const pop = dialog(host)!;
    expect(button(host).getAttribute('aria-expanded')).toBe('true');
    expect(pop.getAttribute('aria-label')).toBeTruthy();
    expect(pop.contains(document.activeElement)).toBe(true);
    expect(pop.classList.contains('overscroll-contain')).toBe(true); // scrolling it doesn't scroll the page
    expect(pop.textContent).toContain('KEV additions, 7 days: 23');
    expect(pop.textContent).toContain('Zero-days on Apple, Android, Chrome, Microsoft, 7 days: 2');
    expect(pop.textContent).toContain('CVE-2026-1000 · Apple · 2026-12-26');
    expect(pop.textContent).toContain('CVE-2026-1004 · Apple · 2026-12-22');
    expect(pop.textContent).not.toContain('CVE-2026-1005');
    expect(pop.textContent).toContain('Elevated: 12+ KEV additions or 1+ zero-day');
    expect(pop.textContent).toContain('High: 22+ KEV additions or 3+ zero-days');
    expect(pop.textContent).toContain('Severe: 32+ KEV additions or 6+ zero-days, or 22+ KEV additions and 3+ zero-days');
    expect(pop.textContent).toContain('As of 13:05');
    expect(pop.querySelector('a[href="#/vulns/kev"]')?.textContent).toBe('KEV list');
    expect(pop.querySelector('a[href="#/vulns/epss"]')?.textContent).toBe('Zero-day ledger');
  });

  it('dates the "as of" line when the data is not from today', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 0, 30) });
    const host = badge({ threat: orange });
    open(host);
    expect(dialog(host)!.textContent).toContain('As of 27 Dec 13:05');
  });

  it('keeps "THREAT · " on the same line as the level on wider bars', () => {
    const host = badge({ threat: orange });
    expect(button(host).querySelector('.sr-only')!.classList.contains('sm:whitespace-nowrap')).toBe(true);
  });

  it('closes on Escape and returns focus to the button', () => {
    const host = badge({ threat: orange });
    open(host);
    pressEscape();
    expect(dialog(host)).toBeNull();
    expect(button(host).getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button(host));
  });

  it('closes on an outside click, not on a click inside', () => {
    const host = badge({ threat: orange });
    open(host);
    act(() => dialog(host)!.click());
    expect(dialog(host)).not.toBeNull();
    act(() => document.body.click());
    expect(dialog(host)).toBeNull();
    expect(document.activeElement).toBe(button(host));
  });

  it('leaves focus on another control the user clicked', () => {
    const host = badge({ threat: orange });
    const other = document.createElement('button');
    host.appendChild(other);
    open(host);
    act(() => { other.focus(); other.click(); });
    expect(dialog(host)).toBeNull();
    expect(document.activeElement).toBe(other);
  });

  it('closes when focus leaves it, without taking focus back', () => {
    const host = badge({ threat: orange });
    const other = document.createElement('button');
    host.appendChild(other);
    open(host);
    act(() => dialog(host)!.querySelector('a')!.focus()); // moving around inside keeps it open
    act(() => button(host).focus());
    expect(dialog(host)).not.toBeNull();
    act(() => other.focus());
    expect(dialog(host)).toBeNull();
    expect(document.activeElement).toBe(other);
  });

  it('closes when a link in it is followed, or when the header collapses', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    cleanup = () => { act(() => root.unmount()); host.remove(); };
    act(() => root.render(createElement(ThreatBadge, { threat: orange })));
    open(host);
    act(() => dialog(host)!.querySelector('a')!.click());
    expect(dialog(host)).toBeNull();
    open(host);
    act(() => root.render(createElement(ThreatBadge, { threat: orange, collapsed: true })));
    expect(dialog(host)).toBeNull();
  });
});

describe('TvFooter threat level', () => {
  it('shows the level with its dot when loaded', () => {
    loaded = orange;
    const host = mount(createElement(TvFooter, { label: null }));
    expect(host.querySelector('.tv-threat')?.textContent).toBe('THREAT · HIGH');
    expect(host.querySelector('.tv-threat .bg-orange-500')).not.toBeNull();
  });

  it('shows none before that', () => {
    expect(mount(createElement(TvFooter, { label: null })).textContent).not.toContain('THREAT');
  });
});
