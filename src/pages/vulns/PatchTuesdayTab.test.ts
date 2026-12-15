import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PatchCve } from '../../types';
import { FlaggedCveChip } from './PatchTuesdayTab';

const cve: PatchCve = {
  cve: 'CVE-2026-21001', title: 'Windows Common Log File System Driver Elevation of Privilege Vulnerability',
  exploited: true, publiclyDisclosed: true, products: [],
};

describe('FlaggedCveChip', () => {
  // At 375 px a chip with a long title was wider than the column and the page scrolled sideways
  it('can shrink to its column, truncating the title instead of overflowing', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(createElement(FlaggedCveChip, { c: cve, onOpenCve: () => {} }));
    const classes = (el: Element | null) => el?.className.split(/\s+/) ?? [];
    const li = host.querySelector('li');
    const button = host.querySelector('button');
    const title = button?.querySelectorAll('span')[1] ?? null;
    expect(classes(li)).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full']));
    expect(classes(button)).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full']));
    expect(classes(title)).toEqual(expect.arrayContaining(['min-w-0', 'shrink', 'truncate']));
    expect(title?.textContent).toBe('Windows Common Log File System Driver Elevation of Privilege');
  });
});
