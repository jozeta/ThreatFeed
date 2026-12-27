// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { KevEntry, VulnData } from '../../types';
import type { AppleRelease, CveSignals } from '../../types/signals';
import { vulnExtras } from '../../services/tv/dashboard';
import { vulnPanels } from '../../components/tv/vulnPanels';
import { ZeroDayLedger } from './ZeroDayLedger';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const now = new Date(2026, 9, 30, 12).getTime();
const kev = [
  { cve: 'CVE-2025-1', vendor: 'Microsoft', product: 'Windows', dateAdded: '2025-03-01' },
  { cve: 'CVE-2026-2', vendor: 'Google', product: 'Chromium V8', dateAdded: '2026-02-01' },
] as KevEntry[];
const apple: AppleRelease[] = [{ os: 'iOS', version: '27.1', name: 'iOS 27.1', date: '2026-09-01', cves: ['CVE-2026-9'], exploited: ['CVE-2026-9'] }];
const signals = { exploited: {}, exploitDb: {}, trending: [] } as unknown as CveSignals;

function render(onOpenCve = vi.fn()) {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(createElement(ZeroDayLedger, { kev, signals, apple, onOpenCve, now })));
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
