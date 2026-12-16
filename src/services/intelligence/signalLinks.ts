import type { CveSignals } from '../../types/signals';

const ranks = new WeakMap<CveSignals, Map<string, number>>();

/** A CVE's place in cvemon's most-discussed list (1 = top), or undefined when it isn't trending */
export function trendingRank(signals: CveSignals | null | undefined, cve: string): number | undefined {
  if (!signals) return undefined;
  let index = ranks.get(signals);
  if (!index) {
    index = new Map(signals.trending.map((t) => [t.cve, t.rank]));
    ranks.set(signals, index);
  }
  return index.get(cve);
}

export const cvemonUrl = (cve: string) => `https://cvemon.intruder.io/cves/${encodeURIComponent(cve)}`;
export const exploitDbUrl = (id: number) => `https://www.exploit-db.com/exploits/${id}`;
