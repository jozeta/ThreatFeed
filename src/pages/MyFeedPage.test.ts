import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlertRow } from '../hooks/useAlertFeed';
import { VulnRow } from './MyFeedPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row: AlertRow = {
  kind: 'vulns',
  ref: 'CVE-2026-1234',
  isNew: false,
  firstMatchedAt: '2026-12-20T10:00:00Z',
  matches: [{
    ruleId: 'r1', ruleName: 'Watched vendor', kind: 'vulns', itemId: 'CVE-2026-1234', ref: 'CVE-2026-1234',
    title: 'Example product flaw', firstMatchedAt: '2026-12-20T10:00:00Z', notifiable: false,
  }],
} as AlertRow;

describe('VulnRow', () => {
  it('opens the alert from a keyboard-focusable button on the CVE id, once per click', () => {
    const onOpen = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(createElement(VulnRow, { row, vulns: null, onOpen })));
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === 'CVE-2026-1234');
    expect(button).toBeDefined();
    button!.focus();
    expect(document.activeElement).toBe(button);
    act(() => button!.click());
    expect(onOpen).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    host.remove();
  });
});
