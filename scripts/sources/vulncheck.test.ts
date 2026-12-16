import { describe, expect, it, vi } from 'vitest';
import { fetchVulncheckKev, mapVulncheckKev } from './vulncheck';

// Shaped like the documented vulncheck-kev index entries (no key here to fetch real ones)
const entry = (cve: string | string[], date_added: unknown) => ({ vendorProject: 'Acme', product: 'Widget', cve, date_added, _timestamp: '2026-12-01T00:00:00Z' });

describe('mapVulncheckKev', () => {
  it('maps each CVE of an entry to a VulnCheck flag dated by date_added', () => {
    expect(mapVulncheckKev([entry(['CVE-2026-1001', 'CVE-2026-1002'], '2026-11-30T00:00:00Z'), entry('CVE-2025-1003', '2025-01-02T10:00:00.000Z')])).toEqual([
      { cve: 'CVE-2026-1001', source: { source: 'vulncheck', date: '2026-11-30' } },
      { cve: 'CVE-2026-1002', source: { source: 'vulncheck', date: '2026-11-30' } },
      { cve: 'CVE-2025-1003', source: { source: 'vulncheck', date: '2025-01-02' } },
    ]);
  });

  it('drops entries without a CVE and dates it can\'t read', () => {
    expect(mapVulncheckKev([entry([], '2026-01-01'), entry(['nope'], '2026-01-01'), entry(['CVE-2026-1004'], 'soon'), null])).toEqual([
      { cve: 'CVE-2026-1004', source: { source: 'vulncheck' } },
    ]);
  });
});

describe('fetchVulncheckKev', () => {
  it('follows the cursor with the key as a bearer token, never in the URL', async () => {
    const fetchJson = vi.fn()
      .mockResolvedValueOnce({ _meta: { next_cursor: 'abc' }, data: [entry(['CVE-2026-1001'], '2026-11-30')] })
      .mockResolvedValueOnce({ _meta: {}, data: [entry(['CVE-2026-1002'], '2026-12-01')] });
    const out = await fetchVulncheckKev('secret-key', fetchJson, { delayMs: 0 }); // secret-scan:allow
    expect(out.entries.map(e => e.cve)).toEqual(['CVE-2026-1001', 'CVE-2026-1002']);
    expect(out.requests).toBe(2);
    expect(fetchJson.mock.calls[0][0]).toBe('https://api.vulncheck.com/v3/index/vulncheck-kev?limit=500&start_cursor=true');
    expect(fetchJson.mock.calls[1][0]).toBe('https://api.vulncheck.com/v3/index/vulncheck-kev?limit=500&cursor=abc');
    for (const [url, headers] of fetchJson.mock.calls) {
      expect(url).not.toContain('secret-key');
      expect(headers).toEqual({ Authorization: 'Bearer secret-key' });
    }
  });

  it('fails when the page cap is hit, rather than keep a partial list', async () => {
    const fetchJson = vi.fn().mockResolvedValue({ _meta: { next_cursor: 'more' }, data: [] });
    await expect(fetchVulncheckKev('k', fetchJson, { maxPages: 3, delayMs: 0 })).rejects.toThrow(/cap/);
  });

  it('fails on a malformed answer', async () => {
    await expect(fetchVulncheckKev('k', vi.fn().mockResolvedValue({ error: true }), { delayMs: 0 })).rejects.toThrow(/VulnCheck/);
  });
});
