import { describe, expect, it } from 'vitest';
import { buildBriefing, buildWeeklyBriefing, briefingToHtml, briefingToMarkdown } from './briefing';
import { article } from '../../test/fixtures';
import type { IncidentData, VulnData } from '../../types';

const now = Date.parse('2026-12-16T12:00:00Z');
const daysAgo = (d: number) => new Date(now - d * 86400e3).toISOString();

const vulns: VulnData = {
  updatedAt: daysAgo(0),
  kev: [
    { cve: 'CVE-2026-10', vendor: 'Ivanti', product: 'EPMM', name: 'Ivanti EPMM auth bypass', dateAdded: daysAgo(2).slice(0, 10), ransomware: true, cwes: [] },
    { cve: 'CVE-2026-11', vendor: 'Cisco', product: 'ASA', name: 'Cisco ASA RCE', dateAdded: daysAgo(6).slice(0, 10), ransomware: false, cwes: [] },
    { cve: 'CVE-2025-12', vendor: 'Old', product: 'Thing', name: 'Old entry', dateAdded: daysAgo(20).slice(0, 10), ransomware: false, cwes: [] },
  ],
  nvd: null,
  notable: [],
  advisories: [],
  epssTop: [],
};

const incidents: IncidentData = {
  updatedAt: daysAgo(0),
  groups: {},
  breaches: [],
  victims: [
    { id: 'v1', victim: 'Acme', group: 'qilin', discoveredAt: daysAgo(1) },
    { id: 'v2', victim: 'Beta', group: 'qilin', discoveredAt: daysAgo(3) },
    { id: 'v3', victim: 'Gamma', group: 'akira', discoveredAt: daysAgo(5) },
    { id: 'v4', victim: 'Old', group: 'akira', discoveredAt: daysAgo(10) },
  ],
};

const articles = [
  // One story, three outlets (shared CVE), four days ago
  article('w1', { sourceId: 's1', sourceName: 'One', title: 'Ivanti EPMM exploited', publishedAt: daysAgo(4), cves: ['CVE-2026-10'], severity: 'high' }),
  article('w2', { sourceId: 's2', sourceName: 'Two', title: 'Ivanti EPMM attacks', publishedAt: daysAgo(4), cves: ['CVE-2026-10'], severity: 'high' }),
  article('w3', { sourceId: 's3', sourceName: 'Three', title: 'EPMM bug under attack', publishedAt: daysAgo(4), cves: ['CVE-2026-10'], severity: 'high' }),
  // Two outlets
  article('x1', { sourceId: 's1', sourceName: 'One', title: 'Cisco ASA flaw', publishedAt: daysAgo(1), cves: ['CVE-2026-11'], severity: 'critical' }),
  article('x2', { sourceId: 's4', sourceName: 'Four', title: 'Cisco ASA flaw patched', publishedAt: daysAgo(1), cves: ['CVE-2026-11'], severity: 'critical' }),
  // Single source, and one outside the week
  article('y1', { sourceId: 's5', title: 'A lone story', publishedAt: daysAgo(2) }),
  article('z1', { sourceId: 's1', title: 'Two weeks old', publishedAt: daysAgo(14) }),
];

describe('buildWeeklyBriefing', () => {
  const b = buildWeeklyBriefing(articles, {}, [], [], now, incidents, vulns);

  it('covers the last 7 days', () => {
    expect(b.span).toBe('week');
    expect(b.windowHours).toBe(168);
    expect(b.articleCount).toBe(6);
  });

  it('ranks the stories covered by the most distinct sources first, single-source ones left out', () => {
    expect(b.corroborated.map(s => s.sources)).toEqual([3, 2]);
    expect(b.corroborated[0].cluster.clusterSize).toBe(3);
  });

  it('lists the KEV catalog entries added this week, newest first', () => {
    expect(b.kevAdded.map(k => k.cve)).toEqual(['CVE-2026-10', 'CVE-2026-11']);
  });

  it('counts this week\'s leak-site victims by group', () => {
    expect(b.ransomware.count).toBe(3);
    expect(b.ransomware.byGroup[0]).toEqual(['Qilin', 2]);
  });

  it('exports as a weekly document with the weekly sections', () => {
    const md = briefingToMarkdown(b);
    expect(md).toContain('# ThreatFeed Weekly Briefing');
    expect(md).toContain('## Most-Covered Stories');
    expect(md).toContain('## Added to CISA KEV This Week');
    expect(md).toContain('CVE-2026-11');
    const html = briefingToHtml(b);
    expect(html).toContain('<title>ThreatFeed Weekly Briefing</title>');
    expect(html).toContain('Most-Covered Stories');
  });

  it('leaves the daily briefing as it was', () => {
    const daily = buildBriefing(articles, {}, [], [], 24, now, incidents, vulns);
    expect(daily.span).toBe('day');
    const md = briefingToMarkdown(daily);
    expect(md).toContain('# ThreatFeed Daily Briefing');
    expect(md).not.toContain('Most-Covered Stories');
    expect(md).not.toContain('Added to CISA KEV This Week');
  });
});
