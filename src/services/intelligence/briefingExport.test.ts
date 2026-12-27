import { describe, expect, it } from 'vitest';
import { buildBriefing, buildWeeklyBriefing, briefingToHtml, briefingToMarkdown, kevDueText, withDevices } from './briefing';
import type { VulnData } from '../../types';
import { article } from '../../test/fixtures';

describe('briefingToHtml', () => {
  const now = Date.now();
  const build = (overrides = {}) =>
    buildBriefing([article('a', { severity: 'critical', severityScore: 9, publishedAt: new Date(now - 3600_000).toISOString(), ...overrides })], {}, [], [], 24, now);

  it('is a self-contained document with the Markdown section headings', () => {
    const b = build();
    const html = briefingToHtml(b);
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('<h1');
    expect(html).toContain('Critical &amp; High Severity');
    expect(html).not.toMatch(/<script|<link|<style/i);
    expect(briefingToMarkdown(b)).toContain('## Critical & High Severity');
  });

  it('escapes markup in story titles', () => {
    const html = briefingToHtml(build({ title: '<script>alert(1)</script> "x"' }));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &quot;x&quot;');
  });

  it('keeps https links and drops a javascript: link', () => {
    expect(briefingToHtml(build())).toContain('href="https://example.com/a"');
    const html = briefingToHtml(build({ url: 'javascript:alert(1)' }));
    expect(html).not.toContain('javascript:');
    expect(html).toContain('Article a');
  });
});

describe('KEV deadlines and devices', () => {
  const now = new Date(2026, 11, 27, 12).getTime();
  const kev = (cve: string, dueDate: string) => ({ cve, vendor: 'V', product: 'P', name: 'N', dateAdded: '2026-12-20', dueDate, ransomware: false, cwes: [] });
  const vulns = (entries: ReturnType<typeof kev>[]): VulnData => ({ updatedAt: '', kev: entries, nvd: null, notable: [], advisories: [], epssTop: [] });
  const build = (entries: ReturnType<typeof kev>[]) => buildBriefing([], {}, [], [], 24, now, null, vulns(entries));

  it('counts KEV entries due within a week or overdue, soonest first', () => {
    expect(build([kev('CVE-2026-1', '2026-12-28')]).kevDue).toEqual({ count: 1, cves: ['CVE-2026-1'] });
    const b = build([kev('CVE-2026-4', '2027-01-03'), kev('CVE-2026-3', '2026-12-28'), kev('CVE-2026-2', '2026-12-27'), kev('CVE-2026-1', '2026-12-26'), kev('CVE-2026-5', '2027-01-20')]);
    expect(b.kevDue).toEqual({ count: 4, cves: ['CVE-2026-1', 'CVE-2026-2', 'CVE-2026-3'] });
    expect(buildWeeklyBriefing([], {}, [], [], now, null, vulns([kev('CVE-2026-1', '2026-12-28')])).kevDue?.count).toBe(1);
  });

  it('counts only the vendors shown, when given the vendor filter', () => {
    const entries = [kev('CVE-2026-1', '2026-12-28'), { ...kev('CVE-2026-2', '2026-12-28'), vendor: 'Other' }];
    const filter = { shownVulnVendors: ['V'], hiddenVulnVendors: [] };
    const b = buildBriefing([], {}, [], [], 24, now, null, vulns(entries), filter);
    expect(b.kevDue).toEqual({ count: 1, cves: ['CVE-2026-1'], scoped: true });
    expect(buildWeeklyBriefing([], {}, [], [], now, null, vulns(entries), filter).kevDue?.count).toBe(1);
    // A count narrowed by the vendor filter says so, on the page's line and in both exports
    expect(kevDueText(b.kevDue!)).toBe('1 CISA KEV CVE (shown vendors) due within 7 days or overdue: CVE-2026-1');
    expect(briefingToMarkdown(b)).toContain('(shown vendors)');
    expect(briefingToHtml(b)).toContain('(shown vendors)');
  });

  it('marks nothing as scoped when the filter hides no due entry', () => {
    const filter = { shownVulnVendors: ['V'], hiddenVulnVendors: [] };
    expect(buildBriefing([], {}, [], [], 24, now, null, vulns([kev('CVE-2026-1', '2026-12-28')]), filter).kevDue).toEqual({ count: 1, cves: ['CVE-2026-1'] });
  });

  it('leaves kevDue out when nothing is due or there is no vulnerability data', () => {
    expect(build([kev('CVE-2026-5', '2027-01-20')]).kevDue).toBeUndefined();
    expect(buildBriefing([], {}, [], [], 24, now).kevDue).toBeUndefined();
  });

  it('exports the due line and the devices, escaped in HTML', () => {
    const b = {
      ...build([kev('CVE-2026-1', '2026-12-28')]),
      devices: [{ id: 'd', label: '<b>x</b>', tone: 'ok' as const, text: '<b>x</b> · iOS 26.3 — up to date ✓' }],
    };
    const md = briefingToMarkdown(b);
    expect(md).toContain('**Overdue and due this week:**');
    expect(md).toContain('CVE-2026-1');
    expect(md).toContain('## My devices');
    expect(md).toContain('<b>x</b> · iOS 26.3 — up to date ✓');
    const html = briefingToHtml(b);
    expect(html).toContain('Overdue and due this week');
    expect(html).toContain('My devices');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt; · iOS 26.3');
    expect(html).not.toContain('<b>');
  });

  it('carries the KEV caveat into both exports only when KEV was not loaded', () => {
    const devices = [{ id: 'd', label: 'Phone', tone: 'ok' as const, text: 'Phone · iOS 26.3 — up to date ✓' }];
    const without = withDevices(build([]), devices, false);
    expect(without.devicesKevMissing).toBe(true);
    expect(briefingToMarkdown(without)).toContain('## My devices\n\n_KEV not loaded: exploited counts may be low_\n\n- Phone');
    expect(briefingToHtml(without)).toMatch(/My devices<\/h2>\n<p[^>]*><em>KEV not loaded: exploited counts may be low<\/em><\/p>\n<ul/);
    const loaded = withDevices(build([]), devices, true);
    expect(loaded.devicesKevMissing).toBeUndefined();
    expect(briefingToMarkdown(loaded) + briefingToHtml(loaded)).not.toContain('KEV not loaded');
    const none = withDevices(build([]), [], false);
    expect(briefingToMarkdown(none) + briefingToHtml(none)).not.toContain('KEV not loaded');
  });

  it('has neither section when there is nothing to show', () => {
    const b = { ...build([]), devices: [] };
    expect(briefingToMarkdown(b) + briefingToHtml(b)).not.toMatch(/due this week|My devices/i);
  });
});
