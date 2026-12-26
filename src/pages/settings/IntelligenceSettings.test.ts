import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Feed, UserSettings } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const updateSettings = vi.fn();
let current: Partial<UserSettings> = {};
const feeds = ['Security News', 'Vulnerabilities', 'Malware'].map((category, i) => ({ id: `f${i}`, name: `F${i}`, url: `https://e.com/${i}`, category, enabled: true })) as unknown as Feed[];

vi.mock('../../context/FeedContext', () => ({ useFeeds: () => ({ feeds, cveIntel: {} }) }));
vi.mock('../../context/SettingsContext', async (importActual) => {
  const actual = await importActual<typeof import('../../context/SettingsContext')>();
  return { ...actual, useSettings: () => ({ settings: { ...actual.DEFAULT_SETTINGS, ...current }, updateSettings }) };
});

const { IntelligenceSettings } = await import('./IntelligenceSettings');

function render() {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(createElement(IntelligenceSettings)));
  return { host, unmount: () => act(() => root.unmount()) };
}

/** The category buttons of one section, by its heading or label text */
const sectionButtons = (host: HTMLElement, label: string) => {
  const anchor = [...host.querySelectorAll('h2, label')].find((el) => el.textContent === label)!;
  const scope = anchor.tagName === 'LABEL' ? anchor.parentElement! : anchor.closest('section')!;
  return [...scope.querySelectorAll('button')];
};

afterEach(() => {
  current = {};
  updateSettings.mockReset();
});

describe('IntelligenceSettings category toggles', () => {
  it('report their state with aria-pressed, not only by colour', () => {
    current = { disabledCategories: ['Malware'], frontPageHiddenCategories: ['Vulnerabilities'] };
    const { host, unmount } = render();
    const inUse = sectionButtons(host, 'Categories in use');
    expect(inUse.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Malware', 'false'], ['Security News', 'true'], ['Vulnerabilities', 'true'],
    ]);
    const front = sectionButtons(host, 'Categories on the front page');
    expect(front.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Security News', 'true'], ['Vulnerabilities', 'false'],
    ]);
    const source = sectionButtons(host, 'Data Source');
    expect(source.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    unmount();
  });
});

describe('IntelligenceSettings front-page categories', () => {
  it('keeps at least one category on the front page', () => {
    current = { frontPageHiddenCategories: ['Security News', 'Malware'] };
    const { host, unmount } = render();
    const front = sectionButtons(host, 'Categories on the front page');
    const last = front.find((b) => b.textContent === 'Vulnerabilities')!;
    expect(last.disabled).toBe(true);
    expect(last.title).toBe('At least one category stays on the front page');
    act(() => last.click());
    expect(updateSettings).not.toHaveBeenCalled();
    // Showing a hidden one is still allowed
    expect(front.find((b) => b.textContent === 'Malware')!.disabled).toBe(false);
    unmount();
  });

  it('does not let "Categories in use" turn off the last category shown on the front page', () => {
    current = { frontPageHiddenCategories: ['Security News', 'Malware'] };
    const { host, unmount } = render();
    const inUse = sectionButtons(host, 'Categories in use');
    const vulns = inUse.find((b) => b.textContent === 'Vulnerabilities')!;
    expect(vulns.disabled).toBe(true);
    expect(vulns.title).toBe('Show another category on the front page first');
    expect(inUse.find((b) => b.textContent === 'Malware')!.disabled).toBe(false);
    unmount();
  });

  it('is the target of the empty front page link (#/settings/mute)', () => {
    const { host, unmount } = render();
    expect(host.querySelector('section#mute-settings')?.textContent).toContain('Mute Rules');
    unmount();
  });
});
