import { act, createElement, useCallback, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeAllPanels, openPanel, useHashRoute } from './useHashRoute';
import { useReaderHistory } from './useReaderHistory';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Back (history.go) lands asynchronously, with a popstate
const pops = (n = 1) => new Promise<void>((resolve) => {
  let left = n;
  const on = () => { if (--left === 0) { window.removeEventListener('popstate', on); resolve(); } };
  window.addEventListener('popstate', on);
});

let open!: (id: string) => void;
let close!: () => void;
let reading: string | null = null;
const Reader = () => {
  const [route] = useHashRoute();
  const [article, setArticle] = useState<string | null>(null);
  reading = article;
  open = setArticle;
  close = useCallback(() => setArticle(null), []);
  useReaderHistory(article !== null, close, route.page);
  return null;
};

let root: Root;
beforeEach(async () => {
  window.history.replaceState(null, '', '#/');
  window.history.pushState(null, '', '#/vulns'); // a page visited in the app before the reader
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Reader)));
});
afterEach(async () => { await act(async () => root.unmount()); });

describe('useReaderHistory', () => {
  it('Back closes the reader and stays on the page under it', async () => {
    const length = window.history.length;
    await act(async () => open('a'));
    expect(window.history.length).toBe(length + 1);
    await act(async () => { const p = pops(); window.history.back(); await p; });
    expect(reading).toBeNull();
    expect(window.location.hash).toBe('#/vulns');
  });

  it('closing with X or Escape takes its entry off again, and Next/Prev add none', async () => {
    const length = window.history.length;
    await act(async () => open('a'));
    await act(async () => open('b')); // Next
    expect(window.history.length).toBe(length + 1);
    let p = pops();
    await act(async () => close());
    await act(async () => { await p; });
    expect(reading).toBeNull();
    // Reopening reuses the slot instead of piling up entries
    await act(async () => open('c'));
    expect(window.history.length).toBe(length + 1);
    p = pops();
    window.history.back();
    await act(async () => { await p; });
    expect(reading).toBeNull();
    expect(window.location.hash).toBe('#/vulns');
  });

  it('a panel opened from the reader closes Back to the reader, which stays open', async () => {
    await act(async () => open('a'));
    act(() => openPanel('vendor', 'Fortinet'));
    await act(async () => { const p = pops(); window.history.back(); await p; });
    expect(window.location.hash).toBe('#/vulns');
    expect(reading).toBe('a');
  });

  it('reading from a panel (panels close by going Back) keeps the reader open, and Back then closes it', async () => {
    act(() => openPanel('vendor', 'Fortinet'));
    const p = pops();
    await act(async () => { closeAllPanels(); open('a'); });
    await act(async () => { await p; });
    expect(reading).toBe('a');
    expect(window.location.hash).toBe('#/vulns');
    await act(async () => { const p = pops(); window.history.back(); await p; });
    expect(reading).toBeNull();
    expect(window.location.hash).toBe('#/vulns');
  });

  it('a page change underneath closes the reader', async () => {
    await act(async () => open('a'));
    await act(async () => { window.location.hash = '#/briefing'; await new Promise((r) => setTimeout(r, 0)); });
    expect(reading).toBeNull();
  });
});
