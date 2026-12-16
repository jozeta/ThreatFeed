import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCvss } from './cvss';

afterEach(() => vi.unstubAllGlobals());

const answer = (metric: object) => new Response(JSON.stringify({ vulnerabilities: [{ cve: { metrics: { cvssMetricV31: [metric] } } }] }), { status: 200 });

describe('fetchCvss', () => {
  it('records whether NVD or the CNA scored the CVE', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ source: 'psirt@acme.com', type: 'Secondary', cvssData: { baseScore: 7.5, baseSeverity: 'HIGH', version: '3.1' } })));
    expect(await fetchCvss('CVE-2026-7001')).toEqual({ score: 7.5, severity: 'HIGH', version: '3.1', scoreSource: 'cna' });
    vi.stubGlobal('fetch', vi.fn(async () => answer({ source: 'nvd@nist.gov', type: 'Primary', cvssData: { baseScore: 9.8, baseSeverity: 'CRITICAL', version: '3.1' } })));
    expect((await fetchCvss('CVE-2026-7002'))?.scoreSource).toBe('nvd');
  });
});
