import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';

describe('iPhone safe areas', () => {
  it('the viewport covers the whole screen, so env(safe-area-inset-*) has values', () => {
    const viewport = new DOMParser().parseFromString(html, 'text/html').querySelector('meta[name="viewport"]');
    expect(viewport?.getAttribute('content')).toContain('viewport-fit=cover');
  });
});
