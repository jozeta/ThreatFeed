import { describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

vi.mock('../services/storage/indexeddb', () => ({
  getSettingsFromDB: vi.fn().mockResolvedValue(null),
  saveSettingsToDB: vi.fn().mockResolvedValue(undefined),
}));

import { SettingsProvider, useSettings } from './SettingsContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('SettingsProvider sync log', () => {
  it('records list deletions on update but nothing on reset, keeping the existing log', async () => {
    let ctx!: ReturnType<typeof useSettings>;
    const Probe = () => { ctx = useSettings(); return null; };
    const root = createRoot(document.createElement('div'));
    await act(async () => { root.render(createElement(SettingsProvider, null, createElement(Probe))); });

    await act(async () => { ctx.updateSettings({ mutedKeywords: ['deal'] }); });
    await act(async () => { ctx.updateSettings({ mutedKeywords: [] }); });
    const log = ctx.settings.syncLog;
    expect(log?.mutedKeywords?.deal.removed).toBe(true);

    await act(async () => { ctx.updateSettings({ stackKeywords: ['Okta'] }); });
    const beforeReset = ctx.settings.syncLog;
    await act(async () => { ctx.resetSettings(); });
    expect(ctx.settings.stackKeywords).toEqual([]);
    expect(ctx.settings.syncLog).toBe(beforeReset); // no removal recorded for Okta or the default lists
    act(() => root.unmount());
  });
});

describe('SettingsProvider theme', () => {
  it("follows the system's light/dark switch while the theme is 'system', and stops listening after", async () => {
    let dark = false;
    const listeners = new Set<() => void>();
    const query = {
      get matches() { return dark; }, media: '(prefers-color-scheme: dark)',
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    };
    vi.stubGlobal('matchMedia', () => query);
    let ctx!: ReturnType<typeof useSettings>;
    const Probe = () => { ctx = useSettings(); return null; };
    const root = createRoot(document.createElement('div'));
    await act(async () => { root.render(createElement(SettingsProvider, null, createElement(Probe))); });
    await act(async () => { ctx.updateSettings({ theme: 'system' }); });
    const html = document.documentElement.classList;
    expect(html.contains('light')).toBe(true);

    dark = true;
    await act(async () => { listeners.forEach((fn) => fn()); });
    expect(html.contains('dark')).toBe(true);
    expect(html.contains('light')).toBe(false);

    await act(async () => { ctx.updateSettings({ theme: 'light' }); });
    expect(listeners.size).toBe(0);
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });
});

describe('SettingsProvider accent', () => {
  it('sets readable accent text colours beside the accent, and drops them for a value it cannot read', async () => {
    let ctx!: ReturnType<typeof useSettings>;
    const Probe = () => { ctx = useSettings(); return null; };
    const root = createRoot(document.createElement('div'));
    await act(async () => { root.render(createElement(SettingsProvider, null, createElement(Probe))); });
    const style = document.documentElement.style;

    await act(async () => { ctx.updateSettings({ accentColor: '#f59e0b' }); });
    expect(style.getPropertyValue('--color-accent-text-light')).toMatch(/^#[0-9a-f]{6}$/);
    expect(style.getPropertyValue('--color-accent-text-light')).not.toBe('#f59e0b');
    expect(style.getPropertyValue('--color-accent-text-dark')).toBe('#f59e0b');

    await act(async () => { ctx.updateSettings({ accentColor: 'tomato' }); });
    expect(style.getPropertyValue('--color-accent-text-light')).toBe('');
    expect(style.getPropertyValue('--color-accent-text-dark')).toBe('');
    act(() => root.unmount());
  });
});
