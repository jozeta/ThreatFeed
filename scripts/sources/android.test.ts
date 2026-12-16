import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { bulletinUrl, fetchAndroid, groupBulletins, osvToCves, readOsvZip } from './android';
import osvAndroid from './fixtures/osv-android.json';

const records = () => structuredClone(osvAndroid) as unknown[];
const byId = (id: string) => records().find(r => (r as { id: string }).id === id);

describe('osvToCves', () => {
  it('maps an ASB record', () => {
    expect(osvToCves(byId('ASB-A-527038637'))).toEqual([{ id: 'CVE-2026-58934', spl: '2026-11-01', severity: 'High', component: 'Framework', type: 'EoP' }]);
  });

  it('marks Pixel Update Bulletin records', () => {
    expect(osvToCves(byId('PUB-A-534335867'))).toEqual([{ id: 'CVE-2026-95407', spl: '2026-12-05', severity: 'Critical', component: 'Pixel', type: 'EoP', pixel: true }]);
  });

  it('gives every CVE of a record with several, and names the SoC vendor from the aliases', () => {
    const cves = osvToCves(byId('ASB-A-557043205'));
    expect(cves.map(c => c.id)).toEqual(['CVE-2026-20545', 'CVE-2026-20546', 'CVE-2026-20547', 'CVE-2026-20548']);
    expect(cves[0]).toEqual({ id: 'CVE-2026-20545', spl: '2026-11-05', severity: 'Critical', component: 'MediaTek components', type: 'EoP' });
  });

  it('names kernel vendor components and drops an Unknown type', () => {
    expect(osvToCves(byId('ASB-A-394100273'))).toEqual([{ id: 'CVE-2025-21467', spl: '2025-05-05', severity: 'High', component: 'Qualcomm components' }]);
  });

  it('drops records without a CVE or a patch level, and junk', () => {
    const r = byId('ASB-A-527038637') as { aliases: string[]; affected: { ecosystem_specific: { spl?: string } }[] };
    expect(osvToCves({ ...r, aliases: ['A-1'] })).toEqual([]);
    expect(osvToCves({ ...r, affected: r.affected.map(a => ({ ...a, ecosystem_specific: { ...a.ecosystem_specific, spl: 'x' } })) })).toEqual([]);
    for (const junk of [null, 'x', {}, { id: 5 }, { id: 'CVE-2026-1234', affected: 'x' }]) expect(osvToCves(junk)).toEqual([]);
  });
});

describe('bulletinUrl', () => {
  it('follows the yearly folders used from 2026', () => {
    expect(bulletinUrl('2026-12', false)).toBe('https://source.android.com/docs/security/bulletin/2026/2026-12-01');
    expect(bulletinUrl('2026-12', true)).toBe('https://source.android.com/docs/security/bulletin/pixel/2026/2026-12-01');
    expect(bulletinUrl('2025-12', false)).toBe('https://source.android.com/docs/security/bulletin/2025-12-01');
    expect(bulletinUrl('2025-12', true)).toBe('https://source.android.com/docs/security/bulletin/pixel/2025-12-01');
  });
});

describe('groupBulletins', () => {
  it('groups by patch-level month within the window, newest first, most severe first', () => {
    const bulletins = groupBulletins(records().flatMap(osvToCves), '2024-12');
    expect(bulletins.map(b => b.month)).toEqual(['2026-12', '2026-11', '2025-05']);
    expect(bulletins[0].pixelUrl).toBe('https://source.android.com/docs/security/bulletin/pixel/2026/2026-12-01');
    expect(bulletins[1].pixelUrl).toBeUndefined();
    expect(bulletins[1].cves.map(c => c.severity)).toEqual(['Critical', 'Critical', 'Critical', 'Critical', 'High']);
  });

  it('dedupes a CVE listed twice in a month', () => {
    const cve = { id: 'CVE-2026-1111', spl: '2026-11-01' };
    expect(groupBulletins([cve, { ...cve, spl: '2026-11-05' }], '2024-12')[0].cves).toEqual([cve]);
  });
});

describe('readOsvZip', () => {
  it('reads every JSON record of the archive and skips broken ones', () => {
    const zip = zipSync({ 'a.json': strToU8(JSON.stringify(byId('PUB-A-534335867'))), 'b.json': strToU8('{broken'), 'c.txt': strToU8('x') });
    const out = readOsvZip(zip);
    expect(out.records).toHaveLength(1);
    expect(out.broken).toBe(1);
  });
});

describe('fetchAndroid', () => {
  const zip = zipSync({ 'a.json': strToU8(JSON.stringify(byId('PUB-A-534335867'))) });

  it('builds the bulletins from the archive', async () => {
    const out = await fetchAndroid(async () => ({ status: 200, body: zip }), [], undefined, '2024-12');
    expect(out.data.map(b => b.month)).toEqual(['2026-12']);
  });

  it('asks If-Modified-Since and keeps the previous data on 304', async () => {
    const previous = groupBulletins(osvToCves(byId('ASB-A-527038637')), '2024-12');
    let sent: string | undefined;
    const out = await fetchAndroid(async (_url, since) => { sent = since; return { status: 304 }; }, previous, '2026-12-15T06:00:00.000Z', '2024-12');
    expect(sent).toBe('Tue, 15 Dec 2026 06:00:00 GMT');
    expect(out.data).toEqual(previous);
  });

  it('does not ask If-Modified-Since without previous data', async () => {
    let sent: string | undefined = 'x';
    await fetchAndroid(async (_url, since) => { sent = since; return { status: 200, body: zip }; }, [], '2026-12-15T06:00:00.000Z', '2024-12');
    expect(sent).toBeUndefined();
  });

  it('fails on an HTTP error or an archive with no bulletins', async () => {
    await expect(fetchAndroid(async () => ({ status: 500 }), [], undefined, '2024-12')).rejects.toThrow('HTTP 500');
    await expect(fetchAndroid(async () => ({ status: 200, body: zipSync({}) }), [], undefined, '2024-12')).rejects.toThrow(/no bulletins/);
  });
});
