import { describe, expect, it } from 'vitest';
import type { CveSignals } from '../../types/signals';
import { cvemonUrl, exploitDbUrl, trendingRank } from './signalLinks';

const signals: CveSignals = {
  generatedAt: '2026-12-16T00:00:00Z', updates: {}, exploited: {}, exploitDb: {},
  trending: [{ cve: 'CVE-2026-0002', rank: 2 }, { cve: 'CVE-2026-0001', rank: 1 }],
};

describe('signal links', () => {
  it('finds a CVE\'s trending rank', () => {
    expect(trendingRank(signals, 'CVE-2026-0001')).toBe(1);
    expect(trendingRank(signals, 'CVE-2026-0002')).toBe(2);
    expect(trendingRank(signals, 'CVE-2026-0003')).toBeUndefined();
    expect(trendingRank(null, 'CVE-2026-0001')).toBeUndefined();
  });

  it('builds cvemon and Exploit-DB links', () => {
    expect(cvemonUrl('CVE-2026-0001')).toBe('https://cvemon.intruder.io/cves/CVE-2026-0001');
    expect(exploitDbUrl(51234)).toBe('https://www.exploit-db.com/exploits/51234');
  });
});
