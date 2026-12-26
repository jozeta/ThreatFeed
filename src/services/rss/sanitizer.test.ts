import { describe, it, expect } from 'vitest';
import { sanitizeHtml, safeHttpUrl, sanitizeStoredArticle, stripHtmlToText, withSafeLinks } from './sanitizer';
import { article } from '../../test/fixtures';

const parse = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};

describe('sanitizeHtml classes (SEC-004)', () => {
  it('keeps only language-* classes on code', () => {
    const out = parse(sanitizeHtml('<code class="language-js foo">x</code>'));
    expect(out.querySelector('code')?.getAttribute('class')).toBe('language-js');
  });

  it('keeps only language-* classes on pre', () => {
    const out = parse(sanitizeHtml('<pre class="fixed language-python z-50"><code>x</code></pre>'));
    expect(out.querySelector('pre')?.getAttribute('class')).toBe('language-python');
  });

  it('drops the class attribute when no language-* token remains', () => {
    const out = parse(sanitizeHtml('<code class="foo bar">x</code>'));
    expect(out.querySelector('code')?.hasAttribute('class')).toBe(false);
  });

  it('removes classes from links and other elements', () => {
    const out = parse(sanitizeHtml(
      '<a class="fixed inset-0 z-50" href="https://x.example/">l</a><p class="language-js">p</p><span class="sr-only">s</span>',
    ));
    expect(out.querySelector('a')?.hasAttribute('class')).toBe(false);
    expect(out.querySelector('p')?.hasAttribute('class')).toBe(false);
    expect(out.querySelector('span')?.hasAttribute('class')).toBe(false);
  });
});

describe('sanitizeHtml hardening', () => {
  it('removes scripts, event handlers and style', () => {
    const out = sanitizeHtml('<p style="position:fixed" onclick="x()">a</p><script>alert(1)</script><img src="https://x.example/a.png" onerror="alert(1)">');
    expect(out).not.toMatch(/script|onerror|onclick|style/i);
  });

  it('removes javascript: and data:text/html hrefs', () => {
    const out = sanitizeHtml('<a href="javascript:alert(1)">a</a><a href="data:text/html,<b>x</b>">b</a>');
    expect(out).not.toMatch(/javascript:|data:text\/html/i);
  });

  it('adds target and rel to links', () => {
    const a = parse(sanitizeHtml('<a href="https://x.example/">l</a>')).querySelector('a');
    expect(a?.getAttribute('target')).toBe('_blank');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('truncates payloads over 300,000 characters with a note', () => {
    const out = sanitizeHtml('<p>' + 'a'.repeat(310000) + '</p>');
    expect(out).toContain('[Article content truncated for length]');
    expect(out.length).toBeLessThan(310000);
  });

  it('strips large base64 images', () => {
    const big = 'A'.repeat(11000);
    const out = sanitizeHtml(`<img src="data:image/png;base64,${big}">` + '<p>' + 'a'.repeat(100000) + '</p>');
    expect(out).not.toContain(big);
  });
});

describe('safeHttpUrl', () => {
  it('accepts http and https', () => {
    expect(safeHttpUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(safeHttpUrl('http://example.com')).toBe('http://example.com');
  });

  it('rejects other schemes, relative URLs and empty input', () => {
    expect(safeHttpUrl('JAVASCRIPT:alert(1)')).toBe('');
    expect(safeHttpUrl('//evil')).toBe('');
    expect(safeHttpUrl('data:text/html,x')).toBe('');
    expect(safeHttpUrl('')).toBe('');
    expect(safeHttpUrl(undefined)).toBe('');
  });
});

describe('stripHtmlToText', () => {
  it('returns plain text with entities decoded and whitespace collapsed', () => {
    expect(stripHtmlToText('<p>Fish &amp; chips</p>\n\n<b>now</b>')).toBe('Fish & chips now');
  });
  it('drops script and style contents', () => {
    expect(stripHtmlToText('a<script>alert(1)</script><style>p{}</style>b')).toBe('ab');
  });
  it('never touches the live document while parsing', () => {
    const before = document.body.innerHTML;
    stripHtmlToText('<img src=x onerror="document.body.dataset.pwned=1">x');
    expect(document.body.dataset.pwned).toBeUndefined();
    expect(document.body.innerHTML).toBe(before);
  });
  it('returns an empty string for empty input', () => {
    expect(stripHtmlToText('')).toBe('');
  });
});

describe('sanitizeStoredArticle state fields', () => {
  it('drops malformed folder, notes and timestamps so they cannot crash the Saved page or reader', () => {
    const a = sanitizeStoredArticle({
      id: 'a1', title: 'T', sourceId: 's', url: 'https://example.com/a',
      bookmarkFolder: { x: 1 }, bookmarkNotes: ['n'], readAt: 42, customTags: 'x',
    })!;
    expect(a.bookmarkFolder).toBeUndefined();
    expect(a.bookmarkNotes).toBeUndefined();
    expect(a.readAt).toBeUndefined();
    expect(a.customTags).toEqual([]);
  });

  it('keeps valid folder and notes', () => {
    const a = sanitizeStoredArticle({ id: 'a1', title: 'T', sourceId: 's', bookmarkFolder: 'Work', bookmarkNotes: 'note' })!;
    expect(a.bookmarkFolder).toBe('Work');
    expect(a.bookmarkNotes).toBe('note');
  });
});

describe('sanitizeHtml images', () => {
  it('keeps images lazy, async and without a referrer', () => {
    const img = parse(sanitizeHtml('<p><img src="https://cdn.example.com/a.jpg" alt="a"></p>')).querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://cdn.example.com/a.jpg');
    expect(img?.getAttribute('loading')).toBe('lazy');
    expect(img?.getAttribute('decoding')).toBe('async');
    expect(img?.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('drops every image when images are off, keeping the text around them', () => {
    const out = parse(sanitizeHtml('<figure><img src="https://cdn.example.com/a.jpg"><figcaption>Cap</figcaption></figure><p>Text<img src="/local.png"></p>', { allowImages: false }));
    expect(out.querySelector('img')).toBeNull();
    expect(out.textContent).toContain('Cap');
    expect(out.textContent).toContain('Text');
  });

  it('a later call without the option keeps images again', () => {
    sanitizeHtml('<img src="https://cdn.example.com/a.jpg">', { allowImages: false });
    expect(parse(sanitizeHtml('<img src="https://cdn.example.com/a.jpg">')).querySelector('img')).not.toBeNull();
  });
});

describe('withSafeLinks', () => {
  it('drops non-http(s) article and image links of articles from the snapshot', () => {
    const a = withSafeLinks({ ...article('a'), url: 'javascript:alert(1)', image: 'data:image/png;base64,AA' });
    expect(a.url).toBe('');
    expect(a.image).toBeUndefined();
    const ok = article('b', { url: 'https://e.com/x', image: 'https://e.com/i.png' });
    expect(withSafeLinks(ok)).toMatchObject({ url: 'https://e.com/x', image: 'https://e.com/i.png' });
  });
});
