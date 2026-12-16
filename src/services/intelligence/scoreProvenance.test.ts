import { describe, expect, it } from 'vitest';
import { scoreProvenanceLabel } from './scoreProvenance';

describe('scoreProvenanceLabel', () => {
  it('labels an NVD score, with the analysis status in the title', () => {
    expect(scoreProvenanceLabel({ score: 9.8, scoreSource: 'nvd', nvdStatus: 'Analyzed' })).toEqual({
      label: 'NVD', title: 'CVSS score from NVD\'s own analysis. NVD status: Analyzed',
    });
  });

  it('labels a CNA (vendor) score, for KEV entries too (cvss field)', () => {
    const p = scoreProvenanceLabel({ cvss: 7.5, scoreSource: 'cna', nvdStatus: 'Awaiting Analysis' });
    expect(p.label).toBe('CNA');
    expect(p.title).toBe('CVSS score from the CNA (the vendor or other assigner); NVD hasn\'t scored it. NVD status: Awaiting Analysis');
  });

  it('labels unscored CVEs', () => {
    expect(scoreProvenanceLabel({ nvdStatus: 'Deferred' })).toEqual({ label: 'Unscored', title: 'No CVSS score yet. NVD status: Deferred' });
    expect(scoreProvenanceLabel({ scoreSource: 'nvd' })).toEqual({ label: 'Unscored', title: 'No CVSS score yet' });
  });

  it('treats a score of unrecorded origin (data from before 1.1) as NVD data', () => {
    expect(scoreProvenanceLabel({ score: 5 })).toEqual({ label: 'NVD', title: 'CVSS score from NVD\'s data (whether NVD or the CNA scored it was not recorded)' });
  });
});
