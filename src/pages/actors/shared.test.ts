import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { Article } from '../../types';
import { Coverage } from './shared';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const article = (id: string): Article => ({
  id, title: `Story ${id}`, url: `https://example.test/${id}`, sourceId: 's', sourceName: 'Source',
  publishedAt: '2026-12-01T00:00:00.000Z', tags: [], categories: [], read: false, viewed: false, bookmarked: false,
});

describe('Coverage', () => {
  it('opens an article together with the list it shows, so the reader walks that list', () => {
    const onOpenArticle = vi.fn();
    const articles = Array.from({ length: 14 }, (_, i) => article(String(i)));
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() => root.render(createElement(Coverage, { articles, onOpenArticle })));
    act(() => host.querySelectorAll('button')[1].click());
    expect(onOpenArticle).toHaveBeenCalledWith(articles[1], articles.slice(0, 12));
    act(() => root.unmount());
  });
});
