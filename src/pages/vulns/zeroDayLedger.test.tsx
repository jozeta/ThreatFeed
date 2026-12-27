// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { KevEntry, VulnData } from '../../types';
import type { AppleRelease, CveSignals } from '../../types/signals';
import { vulnExtras } from '../../services/tv/dashboard';
import { vulnPanels } from '../../components/tv/vulnPanels';
import { ExploitTab } from './ExploitTab';
import { ZeroDayLedger } from './ZeroDayLedger';

type Load = { data: unknown; loading: boolean; error: string | null };
const hooks = vi.hoisted(() => ({ signals: {} as Load, platforms: {} as Load }));
vi.mock('../../hooks/useCveSignals', () => ({ useCveSignals: () => hooks.signals }));
vi.mock('../../hooks/usePlatforms', () => ({ usePlatforms: () => hooks.platforms }));
vi.mock('../../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: actual.DEFAULT_SETTINGS, updateSettings: vi.fn() }) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const now = new Date(2026, 9, 30, 12).getTime();
const kev = [
  { cve: 'CVE-2025-1', vendor: 'Microsoft', product: 'Windows', dateAdded: '2025-03-01' },
  { cve: 'CVE-2026-2', vendor: 'Google', product: 'Chromium V8', dateAdded: '2026-02-01' },
] as KevEntry[];
const apple: AppleRelease[] = [{ os: 'iOS', version: '27.1', name: 'iOS 27.1', date: '2026-09-01', cves: ['CVE-2026-9'], exploited: ['CVE-2026-9'] }];
const signals = { exploited: {}, exploitDb: {}, trending: [] } as unknown as CveSignals;

function render(onOpenCve = vi.fn(), props: Partial<Parameters<typeof ZeroDayLedger>[0]> = {}) {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(createElement(ZeroDayLedger, { kev, signals, apple, onOpenCve, now, ...props })));
  return { host, onOpenCve, unmount: () => act(() => root.unmount()) };
}

describe('ZeroDayLedger', () => {
  it('has a row per year with a count per platform and a total, and the footnote', () => {
    const { host, unmount } = render();
    expect(host.textContent).toContain('Zero-days per year');
    const rows = [...host.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent));
    expect(rows).toEqual([
      ['2025', '0', '0', '0', '1', '1'],
      ['2026', '1', '0', '1', '0', '2'],
    ]);
    expect(host.textContent).toContain("KEV started in November 2021 with a backlog, so 2021–2022 include older CVEs. Android counts come from KEV only; the Android bulletins don't mark exploited CVEs.");
    unmount();
  });

  it("lists this year's CVEs per platform as buttons that open the CVE", () => {
    const { host, onOpenCve, unmount } = render();
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['CVE-2026-9', 'CVE-2026-2']);
    act(() => buttons[0].click());
    expect(onOpenCve).toHaveBeenCalledWith('CVE-2026-9');
    unmount();
  });
});

describe('ZeroDayLedger while its data is missing', () => {
  it('shows a loading line instead of the figures', () => {
    const { host, unmount } = render(vi.fn(), { loading: true });
    expect(host.textContent).toContain('Loading zero-day data…');
    expect(host.querySelector('table')).toBeNull();
    expect(host.querySelector('button')).toBeNull();
    expect(host.textContent).not.toContain('This year');
    unmount();
  });

  it('says which data failed and keeps the figures', () => {
    const one = render(vi.fn(), { failed: ['Apple releases'] });
    expect(one.host.textContent).toContain("Couldn't load Apple releases; counts are incomplete.");
    expect(one.host.querySelector('table')).not.toBeNull();
    one.unmount();
    const both = render(vi.fn(), { failed: ['Apple releases', 'exploitation signals'] });
    expect(both.host.textContent).toContain("Couldn't load Apple releases and exploitation signals; counts are incomplete.");
    both.unmount();
  });

  it('has a zero row for the current year when it has no entries', () => {
    const { host, unmount } = render(vi.fn(), { now: new Date(2027, 0, 5).getTime() });
    const last = host.querySelector('tbody tr:last-child')!;
    expect([...last.children].map((c) => c.textContent)).toEqual(['2027', '0', '0', '0', '0', '0']);
    unmount();
  });
});

describe('ZeroDayLedger for assistive technology', () => {
  it('announces loading and failure through one status region that stays', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const draw = (props: Partial<Parameters<typeof ZeroDayLedger>[0]>) =>
      act(() => root.render(createElement(ZeroDayLedger, { kev, signals, apple, onOpenCve: vi.fn(), now, ...props })));
    draw({ loading: true });
    const status = host.querySelector('[role="status"]')!;
    expect(status.textContent).toBe('Loading zero-day data…');
    draw({});
    expect(host.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toBe('');
    draw({ failed: ['Apple releases'] });
    expect(host.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toBe("Couldn't load Apple releases; counts are incomplete.");
    expect(host.querySelectorAll('[role="status"]')).toHaveLength(1);
    act(() => root.unmount());
  });

  it('names the table after its heading, with column headers', () => {
    const { host, unmount } = render();
    const id = host.querySelector('table')!.getAttribute('aria-labelledby')!;
    expect(host.querySelector(`[id="${id}"]`)!.textContent).toBe('Zero-days per year');
    expect([...host.querySelectorAll('thead th')].every((th) => th.getAttribute('scope') === 'col')).toBe(true);
    unmount();
  });
});

describe('the ledger on the Exploit tab', () => {
  const ready: Load = { data: signals, loading: false, error: null };
  const loading: Load = { data: null, loading: true, error: null };
  const failed: Load = { data: null, loading: false, error: 'HTTP 500' };
  const tab = (s: Load, p: Load) => {
    hooks.signals = s;
    hooks.platforms = p;
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() => root.render(createElement(ExploitTab, { epssTop: [], kev, kevVisible: kev, exploits: {}, news: new Map(), onOpenCve: vi.fn() })));
    const text = host.textContent ?? '';
    act(() => root.unmount());
    return text;
  };
  const platforms: Load = { data: { apple }, loading: false, error: null };

  it('waits for both files', () => {
    expect(tab(loading, platforms)).toContain('Loading zero-day data…');
    expect(tab(ready, loading)).toContain('Loading zero-day data…');
    expect(tab(ready, platforms)).not.toContain('Loading zero-day data…');
    expect(tab(ready, platforms)).not.toContain('counts are incomplete');
  });
  it('names the file that failed', () => {
    expect(tab(failed, platforms)).toContain("Couldn't load exploitation signals; counts are incomplete.");
    expect(tab(ready, failed)).toContain("Couldn't load Apple releases; counts are incomplete.");
  });
});

describe('zero-days this year on the TV', () => {
  const vulns = { kev: [], notable: [], exploits: {} } as unknown as VulnData;
  const counts = (n: number) => [{ platform: 'Apple', count: n }, { platform: 'Android', count: 0 }, { platform: 'Chrome', count: 0 }, { platform: 'Microsoft', count: 0 }];
  const ids = (p: { id: string }[]) => p.map((x) => x.id);
  const ctx = { vulns, msrc: null, stats: null, stackKeywords: [], watchedCves: [], now };

  it('counts each platform, this year only', () => {
    const older: AppleRelease = { ...apple[0], date: '2025-12-01', exploited: ['CVE-2025-7'] };
    expect(vulnExtras(vulns, null, [], [], now, signals, [...apple, older]).zeroDaysThisYear).toEqual(counts(1));
  });
  it('is empty without the signals or the Apple releases', () => {
    expect(vulnExtras(vulns, null, [], [], now).zeroDaysThisYear).toEqual([]);
    expect(vulnExtras(vulns, null, [], [], now, signals).zeroDaysThisYear).toEqual([]);
    expect(vulnExtras(vulns, null, [], [], now, null, apple).zeroDaysThisYear).toEqual([]);
  });
  it('has a panel only when some platform has one', () => {
    expect(ids(vulnPanels({ ...ctx, signals, apple }))).toContain('zeroDays');
    expect(ids(vulnPanels({ ...ctx, signals, apple: [] }))).not.toContain('zeroDays');
    expect(ids(vulnPanels(ctx))).not.toContain('zeroDays');
  });
});
