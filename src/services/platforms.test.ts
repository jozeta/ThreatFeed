import { describe, expect, it } from 'vitest';
import { parsePlatformData } from './platforms';

const valid = {
  generatedAt: '2026-12-16T06:00:00.000Z',
  updates: { apple: '2026-12-16T06:00:00.000Z', android: '2026-12-15T06:00:00.000Z', eol: 'not a date', other: '2026-12-16T06:00:00.000Z' },
  apple: [
    { os: 'iOS', version: '27.3', name: 'iOS 27.3 and iPadOS 27.3', date: '2026-12-14', url: 'https://support.apple.com/en-us/150141', cves: ['CVE-2026-1001', 'CVE-2026-1002'], exploited: ['CVE-2026-1001'] },
    { os: 'macOS', version: '26.3.1 (a)', name: 'macOS 26.3.1 (a)', date: '2026-03-17', cves: ['CVE-2026-20643'], exploited: [], bsi: true },
  ],
  android: [
    {
      month: '2026-12',
      url: 'https://source.android.com/docs/security/bulletin/2026/2026-12-01',
      pixelUrl: 'https://source.android.com/docs/security/bulletin/pixel/2026/2026-12-01',
      cves: [
        { id: 'CVE-2026-95407', spl: '2026-12-05', severity: 'Critical', component: 'Pixel', type: 'EoP', pixel: true },
        { id: 'CVE-2026-74915', spl: '2026-12-05' },
      ],
    },
  ],
  eol: [{ product: 'pixel', cycle: '6pro', label: 'Pixel 6 Pro', eol: true, eolDate: '2026-10-01', maintained: false }],
};

describe('parsePlatformData', () => {
  it('keeps a valid file', () => {
    const data = parsePlatformData(valid)!;
    expect(data.apple).toEqual(valid.apple);
    expect(data.android).toEqual(valid.android);
    expect(data.eol).toEqual(valid.eol);
    expect(data.generatedAt).toBe(valid.generatedAt);
  });

  it('keeps only known sections with valid times in updates', () => {
    expect(parsePlatformData(valid)!.updates).toEqual({ apple: valid.updates.apple, android: valid.updates.android });
  });

  it('rejects what is not a platforms file', () => {
    for (const raw of [null, 'x', [], {}, { generatedAt: 5 }]) expect(parsePlatformData(raw)).toBeNull();
  });

  it('treats missing sections as empty', () => {
    expect(parsePlatformData({ generatedAt: valid.generatedAt })).toEqual({ generatedAt: valid.generatedAt, updates: {}, apple: [], android: [], eol: [] });
  });

  it('drops malformed apple releases and bad CVE IDs and links', () => {
    const data = parsePlatformData({
      ...valid,
      apple: [
        { ...valid.apple[0], os: 'Windows' },
        { ...valid.apple[0], date: '14 Dec 2026' },
        { ...valid.apple[0], version: 7 },
        { ...valid.apple[0], url: 'javascript:alert(1)', cves: ['CVE-2026-1001', '<img>', 3], exploited: ['nope'] },
        'junk',
      ],
    })!;
    expect(data.apple).toEqual([{ os: 'iOS', version: '27.3', name: 'iOS 27.3 and iPadOS 27.3', date: '2026-12-14', cves: ['CVE-2026-1001'], exploited: [] }]);
  });

  it('drops malformed android bulletins and CVEs', () => {
    const data = parsePlatformData({
      ...valid,
      android: [
        { ...valid.android[0], url: 'http://evil.example/x', pixelUrl: 'data:x', cves: [{ id: 'CVE-1', spl: '2026-12-05' }, { id: 'CVE-2026-1', spl: 'soon' }, { id: 'CVE-2026-74915', spl: '2026-12-05', severity: 4, pixel: 'yes' }] },
        { ...valid.android[0], month: '2026-13-01' },
        { month: '2026-11', cves: [] },
      ],
    })!;
    expect(data.android).toEqual([{ month: '2026-12', url: 'http://evil.example/x', cves: [{ id: 'CVE-2026-74915', spl: '2026-12-05' }] }]);
  });

  it('drops malformed eol entries', () => {
    const data = parsePlatformData({
      ...valid,
      eol: [
        valid.eol[0],
        { ...valid.eol[0], product: 'nokia' },
        { ...valid.eol[0], eol: 'yes' },
        { ...valid.eol[0], cycle: '' },
        { ...valid.eol[0], eolDate: 'never' },
      ],
    })!;
    expect(data.eol).toEqual([valid.eol[0], { product: 'pixel', cycle: '6pro', label: 'Pixel 6 Pro', eol: true, maintained: false }]);
  });
});
