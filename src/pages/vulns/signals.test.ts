import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CveSignals } from '../../types/signals';
import { ExploitedFlag, PlatformChips, ScoredPill, TrendingBadge } from './signals';

const CVE = 'CVE-2026-1234';
const signals: CveSignals = {
  generatedAt: '2026-12-16T00:00:00Z', updates: {},
  exploited: { [CVE]: [{ source: 'vulncheck', date: '2026-03-01' }, { source: 'euvd', date: '2026-03-02' }] },
  exploitDb: { [CVE]: [1, 2, 3, 4, 5, 6, 7] },
  trending: [{ cve: CVE, rank: 4 }],
};
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe('signal markers', () => {
  it('labels a score with who gave it, and an unscored CVE as such', () => {
    expect(html(createElement(ScoredPill, { score: 9.8, scoreSource: 'cna', nvdStatus: 'Awaiting Analysis' }))).toMatch(/9\.8.*CNA/);
    expect(html(createElement(ScoredPill, { nvdStatus: 'Deferred' }))).toContain('Unscored');
  });

  it('shows platform chips', () => {
    expect(html(createElement(PlatformChips, { entry: { vendor: 'Google', product: 'Chromium V8' } }))).toContain('Chrome');
    expect(html(createElement(PlatformChips, { entry: { vendor: 'Cisco', product: 'IOS XE' } }))).toBe('');
  });

  it('flags exploited CVEs only when they are not in KEV', () => {
    expect(html(createElement(ExploitedFlag, { cve: CVE, signals, inKev: false }))).toContain('VulnCheck KEV');
    expect(html(createElement(ExploitedFlag, { cve: CVE, signals, inKev: true }))).toBe('');
    expect(html(createElement(ExploitedFlag, { cve: 'CVE-2026-9999', signals, inKev: false }))).toBe('');
  });

  it('links a trending CVE to cvemon with its rank', () => {
    const out = html(createElement(TrendingBadge, { cve: CVE, signals }));
    expect(out).toContain(`https://cvemon.intruder.io/cves/${CVE}`);
    expect(out).toContain('Trending #4');
    expect(html(createElement(TrendingBadge, { cve: CVE, signals: null }))).toBe('');
  });
});
