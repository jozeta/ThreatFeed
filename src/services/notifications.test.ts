import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatAlertNotification, listenForNotificationClicks, notifyAlertMatches } from './notifications';
import type { AlertMatch } from './intelligence/alertEngine';

const match = (i: number, kind: 'news' | 'vulns'): AlertMatch => ({
  ruleId: `r${i}`, ruleName: `Rule ${i}`, kind, itemId: `i${i}`, ref: `ref${i}`,
  title: `Title ${i}`, firstMatchedAt: '2026-01-01T00:00:00Z', notifiable: true,
});

describe('formatAlertNotification', () => {
  it('summarises many matches and opens the vulns tab when any is a vuln', () => {
    const matches = [1, 2, 3, 4, 5].map(i => match(i, 'news')).concat(match(6, 'vulns'));
    const { title, body, hash } = formatAlertNotification(matches);
    expect(title).toBe('ThreatFeed: 6 new matches');
    const lines = body.split('\n');
    expect(lines).toHaveLength(5);
    expect(lines.slice(0, 4).every(l => l.startsWith('•') && /\[Rule \d\]$/.test(l))).toBe(true);
    expect(lines[4]).toBe('…and 2 more');
    expect(hash).toBe('#/feed/vulns');
  });

  it('uses the singular and the news tab for a single news match', () => {
    const { title, body, hash } = formatAlertNotification([match(1, 'news')]);
    expect(title).toBe('ThreatFeed: 1 new match');
    expect(body).toBe('• Title 1 [Rule 1]');
    expect(hash).toBe('#/feed/news');
  });
});

describe('notifyAlertMatches', () => {
  const shown = vi.fn();
  const constructed = vi.fn();
  let throwOnConstruct = false;
  class FakeNotification {
    static permission = 'granted';
    onclick: (() => void) | null = null;
    constructor(title: string, options: NotificationOptions) {
      if (throwOnConstruct) throw new TypeError("Failed to construct 'Notification': Illegal constructor.");
      constructed(title, options);
    }
    close() {}
  }
  const setWorker = (value: unknown) => Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value });

  beforeEach(() => {
    shown.mockReset();
    constructed.mockReset();
    throwOnConstruct = false;
    vi.stubGlobal('Notification', FakeNotification);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('shows it through the service worker when one is registered (Android Chrome has no Notification constructor)', async () => {
    throwOnConstruct = true;
    const registration = { active: {}, showNotification: shown.mockResolvedValue(undefined) };
    setWorker({ getRegistration: async () => registration, ready: Promise.resolve(registration) });
    await notifyAlertMatches([match(1, 'vulns')]);
    expect(shown).toHaveBeenCalledWith('ThreatFeed: 1 new match', expect.objectContaining({
      body: '• Title 1 [Rule 1]', tag: 'threatfeed-alerts', data: { hash: '#/feed/vulns' },
    }));
  });

  it('falls back to the constructor without a service worker, and a constructor that throws does not escape', async () => {
    setWorker({ getRegistration: async () => undefined, ready: new Promise(() => {}) });
    await notifyAlertMatches([match(1, 'news')]);
    expect(constructed).toHaveBeenCalledWith('ThreatFeed: 1 new match', expect.objectContaining({ tag: 'threatfeed-alerts' }));
    throwOnConstruct = true;
    await expect(notifyAlertMatches([match(1, 'news')])).resolves.toBeUndefined();
  });

  it('does not wait forever for a worker that never becomes ready', async () => {
    vi.useFakeTimers();
    setWorker({ getRegistration: async () => ({ active: null, showNotification: shown }), ready: new Promise(() => {}) });
    const done = notifyAlertMatches([match(1, 'news')]);
    await vi.advanceTimersByTimeAsync(5000);
    await done;
    expect(shown).not.toHaveBeenCalled();
    expect(constructed).toHaveBeenCalledTimes(1);
  });
});

describe('listenForNotificationClicks', () => {
  it("opens the hash the service worker passes on from a notification's click", () => {
    const target = new EventTarget();
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: target });
    window.location.hash = '#/';
    const stop = listenForNotificationClicks();
    target.dispatchEvent(new MessageEvent('message', { data: { type: 'threatfeed:notification-click', hash: '#/feed/vulns' } }));
    expect(window.location.hash).toBe('#/feed/vulns');
    target.dispatchEvent(new MessageEvent('message', { data: { type: 'threatfeed:notification-click', hash: 'javascript:alert(1)' } }));
    expect(window.location.hash).toBe('#/feed/vulns');
    stop();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });
});
