import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ListView } from './ListView';
import { ListThumbnailView } from './ListThumbnailView';

const props = { articles: [], isLoading: true, onOpenArticle: () => {} };

describe('list layouts while the first articles load', () => {
  it('Compact List shows a loading skeleton, not an empty box', () => {
    const html = renderToStaticMarkup(createElement(ListView, props));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading articles"');
    expect(html).toContain('animate-pulse');
  });

  it('List + Thumbnails shows a loading skeleton with thumbnails', () => {
    const html = renderToStaticMarkup(createElement(ListThumbnailView, props));
    expect(html).toContain('role="status"');
    expect(html).toContain('data-thumbnails="true"');
  });
});
