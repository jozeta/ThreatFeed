// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localDayKey } from '../../utils/date';
import type { KevEntry, KevRemovedData, VulnData } from '../../types';

vi.mock('../../services/intelligence/cvss', async (actual) => ({ ...(await actual<object>()), fetchCveDescription: vi.fn(async () => null) }));
vi.mock('../../services/intelligence/cveWatch', async (actual) => ({ ...(await actual<object>()), fetchEpssHistory: vi.fn(async () => []) }));

vi.mock('../../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: actual.DEFAULT_SETTINGS, updateSettings: () => {} }) };
});

const { KevDueSoon } = await import('./KevDueSoon');
const { KevChangeStrip } = await import('./KevChangeStrip');
const { CvePanel } = await import('./CvePanel');
const { KevTab } = await import('./KevTab');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
});

const entry = (cve: string, dueDate: string, dateAdded = '2026-12-01'): KevEntry => ({
  cve, vendor: 'Acme', product: 'Widget', name: cve, dateAdded, dueDate, ransomware: false, cwes: [],
});
const removed: KevRemovedData = {
  version: 1,
  generatedAt: '2026-12-27T00:00:00Z',
  removed: [
    { cve: 'CVE-2026-0001', vendor: 'Acme', product: 'Widget', name: 'gone', dateAdded: '2026-12-01', removedOn: '2026-12-21' },
    { cve: 'CVE-2026-0002', vendor: 'Acme', product: 'Widget', name: 'gone long ago', dateAdded: '2026-11-01', removedOn: '2026-12-20' },
  ],
};

describe('KevDueSoon', () => {
  it('renders nothing when no deadline is near', async () => {
    const host = await render(<KevDueSoon kev={[entry('CVE-2026-1', '2027-06-01')]} today="2026-12-27" onOpenCve={() => {}} />);
    expect(host.innerHTML).toBe('');
  });

  it('lists an overdue entry as a button that opens the CVE', async () => {
    const onOpen = vi.fn();
    const host = await render(<KevDueSoon kev={[entry('CVE-2026-1', '2026-12-24')]} today="2026-12-27" onOpenCve={onOpen} />);
    expect(host.textContent).toContain('Due soon');
    expect(host.textContent).toContain('Overdue');
    expect(host.textContent).not.toContain('This week');
    const row = host.querySelector('button')!;
    expect(row.textContent).toBe('CVE-2026-1 · Acme Widget · 3 days overdue');
    act(() => row.click());
    expect(onOpen).toHaveBeenCalledWith('CVE-2026-1');
  });
});

describe('KevChangeStrip', () => {
  const now = new Date(2026, 11, 27, 12, 0).getTime();

  it('counts today and the six days before, and lists the removed CVEs on demand', async () => {
    const onOpen = vi.fn();
    const kev = [entry('a', '2027-01-01', '2026-12-27'), entry('b', '2027-01-01', '2026-12-21'), entry('c', '2027-01-01', '2026-12-20')];
    const host = await render(<KevChangeStrip kev={kev} removed={removed} now={now} onOpenCve={onOpen} />);
    expect(host.textContent).toContain('Last 7 days: +2 added / −1 removed');
    const toggle = host.querySelector('button')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(host.textContent).not.toContain('CVE-2026-0001');
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(host.textContent).toContain('CVE-2026-0001');
    expect(host.textContent).toContain('removed 2026-12-21');
    expect(host.textContent).not.toContain('CVE-2026-0002');
    const row = [...host.querySelectorAll('button')].find((b) => b.textContent!.startsWith('CVE-2026-0001'))!;
    expect(row.textContent).toBe('CVE-2026-0001 · Acme Widget · removed 2026-12-21');
    expect(row.classList.contains('tap-44')).toBe(true);
    act(() => row.click());
    expect(onOpen).toHaveBeenCalledWith('CVE-2026-0001');
  });

  it('does not claim zero removals while they are loading or unavailable', async () => {
    const host = await render(<KevChangeStrip kev={[]} removed={null} now={now} onOpenCve={() => {}} />);
    expect(host.textContent).toContain('+0 added / removals loading…');
    await act(async () => root!.render(<KevChangeStrip kev={[]} removed={null} removedFailed now={now} onOpenCve={() => {}} />));
    expect(host.textContent).toContain('+0 added / removals unavailable');
    expect(host.textContent).not.toContain('−0');
  });

  it('has no toggle when nothing was removed', async () => {
    const host = await render(<KevChangeStrip kev={[]} removed={{ ...removed, removed: [] }} now={now} onOpenCve={() => {}} />);
    expect(host.textContent).toContain('Last 7 days: +0 added / −0 removed');
    expect(host.querySelector('button')).toBeNull();
  });
});

describe('CvePanel', () => {
  const panel = (vulns: VulnData | null) => (
    <CvePanel cve="CVE-2026-0002" vulns={vulns} kevRemoved={removed} news={[]} watched={false} onToggleWatch={() => {}} onOpenArticle={() => {}} onClose={() => {}} />
  );

  const loaded = (kev: KevEntry[]) => ({ kev, notable: [], advisories: [], epssTop: [] }) as unknown as VulnData;

  it('notes when a CVE was removed from KEV', async () => {
    await render(panel(loaded([])));
    expect(document.body.textContent).toContain('Removed from KEV on 2026-12-20');
  });

  it('says nothing about removal until the catalog has loaded', async () => {
    await render(panel(null));
    expect(document.body.textContent).not.toContain('Removed from KEV');
  });

  it('shows the KEV facts, not the note, while the CVE is in the catalog', async () => {
    await render(panel(loaded([entry('CVE-2026-0002', '2027-01-01')])));
    expect(document.body.textContent).toContain('Added to KEV');
    expect(document.body.textContent).not.toContain('Removed from KEV');
  });
});

describe('KevTab with vendors hidden', () => {
  const tab = (hidden: number) => (
    <KevTab kev={[entry('CVE-2026-1', localDayKey(Date.now()))]} kevRemoved={null} hiddenVendorCount={hidden}
      news={new Map()} exploits={{}} cweNames={{}} stackKeywords={[]} onOpenCve={() => {}} />
  );

  it('says the weekly strip and due list cover the shown vendors', async () => {
    const host = await render(tab(3));
    expect(host.textContent).toContain('Last 7 days (shown vendors):');
    expect(host.textContent).toContain('Due soon (shown vendors)');
  });

  it('says nothing about it when no vendor is hidden', async () => {
    const host = await render(tab(0));
    expect(host.textContent).not.toContain('(shown vendors)');
  });
});

describe('KevTab removed list', () => {
  afterEach(() => { window.location.hash = ''; });

  it.each(['kevVendor=Acme', 'q=acme'])('applies the %s filter to removed entries', async (filter) => {
    window.location.hash = `#/vulns/kev?${filter}`;
    const today = localDayKey(Date.now());
    const gone = (cve: string, vendor: string) => ({ cve, vendor, product: 'Widget', name: 'gone', dateAdded: today, removedOn: today });
    const host = await render(
      <KevTab kev={[]} kevRemoved={{ version: 1, generatedAt: '', removed: [gone('CVE-2026-0001', 'Acme'), gone('CVE-2026-0002', 'Globex')] }}
        hiddenVendorCount={0} news={new Map()} exploits={{}} cweNames={{}} stackKeywords={[]} onOpenCve={() => {}} />
    );
    const toggle = [...host.querySelectorAll('button')].find((b) => b.textContent === '−1 removed')!;
    act(() => toggle.click());
    expect(host.textContent).toContain('CVE-2026-0001');
    expect(host.textContent).not.toContain('CVE-2026-0002');
  });
});
