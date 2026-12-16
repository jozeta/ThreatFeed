import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCvemonRss } from './cvemon';

const fixture = readFileSync(resolve(__dirname, 'fixtures/cvemon.xml'), 'utf8');

describe('parseCvemonRss', () => {
  it('lists the trending CVEs in feed order with the list\'s build time (real feed, trimmed)', () => {
    expect(parseCvemonRss(fixture)).toEqual({
      trending: [
        { cve: 'CVE-2026-145421', rank: 1 },
        { cve: 'CVE-2026-145396', rank: 2 },
        { cve: 'CVE-2026-145402', rank: 3 },
      ],
      trendingAt: '2026-12-16T06:27:13.000Z',
    });
  });

  it('skips items whose title is not a CVE, dedupes, and caps the list', () => {
    const items = ['CVE-2026-1001', '<b>x</b>', 'CVE-2026-1001', 'CVE-2026-1002', 'CVE-2026-1003']
      .map(t => `<item><title><![CDATA[${t}]]></title></item>`).join('');
    const out = parseCvemonRss(`<rss><channel>${items}</channel></rss>`, 2);
    expect(out.trending).toEqual([{ cve: 'CVE-2026-1001', rank: 1 }, { cve: 'CVE-2026-1002', rank: 2 }]);
    expect(out.trendingAt).toBeUndefined();
  });

  it('throws on something that is not RSS', () => {
    expect(() => parseCvemonRss('<html><body>down</body></html>')).toThrow(/cvemon/);
    expect(() => parseCvemonRss('not xml <')).toThrow(/cvemon/);
  });
});
