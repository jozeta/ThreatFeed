import type { CveRecord, KevEntry } from '../../types';

export interface ScoreProvenance {
  label: 'NVD' | 'CNA' | 'Unscored';
  title: string; // a tooltip that says what the label means, with NVD's analysis status when known
}

type Scored = Partial<Pick<CveRecord, 'score' | 'scoreSource' | 'nvdStatus'>> & Partial<Pick<KevEntry, 'cvss'>>;

/** Who a CVSS score comes from: NVD's own analysis, the CNA (vendor), or nobody yet */
export function scoreProvenanceLabel(rec: Scored): ScoreProvenance {
  const status = rec.nvdStatus ? `. NVD status: ${rec.nvdStatus}` : '';
  const score = rec.score ?? rec.cvss;
  if (typeof score !== 'number') return { label: 'Unscored', title: `No CVSS score yet${status}` };
  if (rec.scoreSource === 'cna') return { label: 'CNA', title: `CVSS score from the CNA (the vendor or other assigner); NVD hasn't scored it${status}` };
  if (rec.scoreSource === 'nvd') return { label: 'NVD', title: `CVSS score from NVD's own analysis${status}` };
  return { label: 'NVD', title: `CVSS score from NVD's data (whether NVD or the CNA scored it was not recorded)${status}` };
}
