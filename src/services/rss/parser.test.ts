import { describe, expect, it } from 'vitest';
import { dateFromDescription, normalizeUrl, parseFeedXml, parseRss2Json } from './parser';
import { hasFallbackDate } from '../articles/merge';
import { sanitizeStoredArticle } from './sanitizer';
import { feed, rss, rssItem } from '../../test/fixtures';

describe('parseFeedXml', () => {
  it('parses an empty but valid feed', () => {
    expect(parseFeedXml(rss(''), feed())).toEqual([]);
  });

  it('rejects well-formed XML that is not a feed', () => {
    expect(() => parseFeedXml('<error><message>Rate limited</message></error>', feed())).toThrow(/XML/);
  });

  it('parses Atom', () => {
    const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A</title><id>urn:1</id><link href="https://e.com/a"/><updated>2026-10-27T00:00:00Z</updated></entry></feed>';
    expect(parseFeedXml(atom, feed())).toHaveLength(1);
  });

  it('keeps only the newest maxItems entries, by date', () => {
    const items = [3, 1, 2].map(d => rssItem(`Item ${d}`, 'x', [], new Date(Date.UTC(2026, 9, d)))).join('');
    expect(parseFeedXml(rss(items), feed(), 2).map(a => a.title)).toEqual(['Item 3', 'Item 2']);
  });
});

describe('undated items', () => {
  it('get the fetch time as their date, marked as a fallback', () => {
    const undated = '<item><title>No date</title><link>https://e.com/x</link><guid>nd-1</guid></item>';
    const dated = rssItem('Dated', 'x', [], new Date(Date.UTC(2026, 9, 1)));
    const [a, b] = parseFeedXml(rss(undated + dated), feed());
    const noDate = [a, b].find(x => x.title === 'No date')!;
    const withDate = [a, b].find(x => x.title === 'Dated')!;
    expect(hasFallbackDate(noDate)).toBe(true);
    expect(hasFallbackDate(withDate)).toBe(false);
    const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A</title><id>urn:1</id><link href="https://e.com/a"/></entry></feed>';
    expect(hasFallbackDate(parseFeedXml(atom, feed())[0])).toBe(true);
    expect(hasFallbackDate(parseRss2Json({ items: [{ title: 'J', link: 'https://e.com/j', guid: 'j-1' }] }, feed())[0])).toBe(true);
  });
});

describe('dates read from the description of undated items', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  it('reads a leading ISO date', () => {
    expect(dateFromDescription('  2026-12-15 \u2022 ANY.RUN \u2022 win.x', now)).toBe('2026-12-15T00:00:00.000Z');
  });
  it('ignores dates not at the start, impossible dates and future dates', () => {
    expect(dateFromDescription('Published 2026-12-15', now)).toBe('');
    expect(dateFromDescription('2026-13-45 text', now)).toBe('');
    expect(dateFromDescription('2026-02-31 text', now)).toBe('');
    expect(dateFromDescription('2027-01-01 text', now)).toBe('');
    expect(dateFromDescription('', now)).toBe('');
  });
  it('is used for an undated RSS item and not marked as a fallback', () => {
    const item = '<item><title>Mal</title><link>https://e.com/m</link><guid>m-1</guid><description>&lt;!-- --&gt;&lt;div&gt; 2026-12-15 &amp;#x2022; Vendor&lt;/div&gt;</description></item>';
    const [a] = parseFeedXml(rss(item), feed());
    expect(a.publishedAt).toBe('2026-12-15T00:00:00.000Z');
    expect(hasFallbackDate(a)).toBe(false);
  });
  it('never overrides a real date', () => {
    const item = '<item><title>T</title><link>https://e.com/t</link><guid>t-1</guid><pubDate>Wed, 02 Dec 2026 10:00:00 GMT</pubDate><description>2026-12-15 x</description></item>';
    expect(parseFeedXml(rss(item), feed())[0].publishedAt).toBe('2026-12-02T10:00:00.000Z');
  });
});

describe('URL safety', () => {
  it('drops non-http links and strips tracking parameters', () => {
    expect(normalizeUrl('javascript:alert(1)')).toBe('');
    expect(normalizeUrl('https://e.com/a/?utm_source=x')).toBe('https://e.com/a');
  });

  it('resolves relative item links against the feed URL, never against the app', () => {
    expect(normalizeUrl('/2026/12/post.html', 'https://blog.example/feed.xml')).toBe('https://blog.example/2026/12/post.html');
    expect(normalizeUrl('/2026/12/post.html')).toBe('');
    expect(normalizeUrl('javascript:alert(1)', 'https://blog.example/feed.xml')).toBe('');
    const item = '<item><title>Rel</title><link>/2026/12/post.html</link><guid>rel-1</guid></item>';
    const [a] = parseFeedXml(rss(item), feed({ url: 'https://blog.example/feed.xml' }));
    expect(a.url).toBe('https://blog.example/2026/12/post.html');
    const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A</title><id>urn:1</id><link href="posts/a"/></entry></feed>';
    expect(parseFeedXml(atom, feed({ url: 'https://blog.example/atom/feed.xml' }))[0].url).toBe('https://blog.example/atom/posts/a');
  });

  it('sanitizes imported articles', () => {
    const a = sanitizeStoredArticle({
      id: 'x', title: '<b>T</b>', sourceId: 's', url: 'javascript:alert(1)', image: 'data:image/png;base64,AAA',
      content: '<img src=x onerror=alert(1)><script>alert(2)</script><p>ok</p>', tags: ['a', 5], bookmarked: 1,
    })!;
    expect(a.url).toBe('');
    expect(a.image).toBeUndefined();
    expect(a.content).not.toMatch(/onerror|script/i);
    expect(a.content).toContain('<p>ok</p>');
    expect(a.tags).toEqual(['a']);
    expect(a.bookmarked).toBe(true);
    expect(sanitizeStoredArticle({ title: 'x', sourceId: 's' })).toBeNull();
  });
});

describe('dates in the future', () => {
  const day = 24 * 60 * 60 * 1000;
  it('a pubDate more than a day ahead is treated as undated (RSS, Atom and rss2json)', () => {
    const ahead = new Date(Date.now() + 400 * day);
    const [a] = parseFeedXml(rss(rssItem('Future', 'x', [], ahead)), feed());
    expect(hasFallbackDate(a)).toBe(true);
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A</title><id>urn:1</id><link href="https://e.com/a"/><updated>${ahead.toISOString()}</updated></entry></feed>`;
    expect(hasFallbackDate(parseFeedXml(atom, feed())[0])).toBe(true);
    expect(hasFallbackDate(parseRss2Json({ items: [{ title: 'J', link: 'https://e.com/j', guid: 'j-1', pubDate: ahead.toUTCString() }] }, feed())[0])).toBe(true);
  });

  it('falls back to a date in the description first', () => {
    const ahead = new Date(Date.now() + 3 * day);
    const [a] = parseFeedXml(rss(rssItem('Future', '2026-01-02 • Vendor', [], ahead)), feed());
    expect(a.publishedAt).toBe('2026-01-02T00:00:00.000Z');
  });

  it('keeps a date a few hours ahead (time zone slips)', () => {
    const soon = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const [a] = parseFeedXml(rss(rssItem('Soon', 'x', [], soon)), feed());
    expect(hasFallbackDate(a)).toBe(false);
    expect(Date.parse(a.publishedAt)).toBe(Math.floor(soon.getTime() / 1000) * 1000);
  });
});

describe('image URLs', () => {
  const withMedia = (tag: string) => rss(`<item xmlns:media="http://search.yahoo.com/mrss/"><title>I</title><link>https://site.example/posts/1</link><guid>i-1</guid>${tag}</item>`);

  it('drops javascript: and data: image URLs', () => {
    expect(parseFeedXml(withMedia('<media:content url="javascript:alert(1)//http"/>'), feed())[0].image).toBeUndefined();
    expect(parseFeedXml(withMedia('<enclosure type="image/png" url="javascript:alert(1)"/>'), feed())[0].image).toBeUndefined();
    expect(parseFeedXml(withMedia('<enclosure type="image/png" url="data:image/png;base64,AAAA"/>'), feed())[0].image).toBeUndefined();
    expect(parseRss2Json({ items: [{ title: 'J', link: 'https://e.com/j', guid: 'j', thumbnail: 'javascript:alert(1)' }] }, feed())[0].image).toBeUndefined();
    expect(parseRss2Json({ items: [{ title: 'J', link: 'https://e.com/j', guid: 'j', enclosure: { link: 'data:image/png;base64,AAAA' } }] }, feed())[0].image).toBeUndefined();
  });

  it('falls through to the next candidate when one is unsafe', () => {
    const xml = withMedia('<media:content url="javascript:x"/><media:thumbnail url="https://cdn.example/t.jpg"/>');
    expect(parseFeedXml(xml, feed())[0].image).toBe('https://cdn.example/t.jpg');
  });

  it('resolves relative and protocol-relative image URLs against the article link', () => {
    expect(parseFeedXml(withMedia('<media:content url="/img/a.jpg"/>'), feed())[0].image).toBe('https://site.example/img/a.jpg');
    expect(parseFeedXml(withMedia('<enclosure type="image/jpeg" url="//cdn.example/b.jpg"/>'), feed())[0].image).toBe('https://cdn.example/b.jpg');
    expect(parseRss2Json({ items: [{ title: 'J', link: 'https://e.com/a/', guid: 'j', thumbnail: 'pic.png' }] }, feed())[0].image).toBe('https://e.com/a/pic.png');
  });

  it('keeps a plain https image URL as it is', () => {
    expect(parseFeedXml(withMedia('<media:content url="https://cdn.example/c.jpg?w=1"/>'), feed())[0].image).toBe('https://cdn.example/c.jpg?w=1');
  });
});
