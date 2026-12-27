// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const stored: Record<string, unknown> = { savedSearchSeen: { cisco: '2026-12-01T00:00:00.000Z' } };
const getStoredValue = vi.fn(async (key: string) => stored[key]);
vi.mock('../services/storage/indexeddb', () => ({
  getStoredValue,
  updateStoredValue: vi.fn(async (key: string, change: (current: unknown) => unknown) => { stored[key] = change(stored[key] ?? null); }),
}));
vi.mock('../context/FeedContext', () => ({ useFeeds: () => ({ articles: [], feeds: [] }) }));
vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: { savedSearches: ['cisco'] } }) }));

const { useSavedSearchSeen } = await import('./useSavedSearchSeen');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useSavedSearchSeen', () => {
  it('shares what was marked as seen between every user of the hook, reading storage once', async () => {
    const hooks: ReturnType<typeof useSavedSearchSeen>[] = [];
    const Consumer = ({ i }: { i: number }) => {
      hooks[i] = useSavedSearchSeen();
      return null;
    };
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<><Consumer i={0} /><Consumer i={1} /></>));
    expect(hooks[1]).toMatchObject({ loaded: true, seen: { cisco: '2026-12-01T00:00:00.000Z' } });

    await act(async () => hooks[0].markSeen('cisco'));
    expect(hooks[1].seen.cisco).not.toBe('2026-12-01T00:00:00.000Z');
    expect(hooks[1].seen.cisco).toBe(hooks[0].seen.cisco);
    expect((stored.savedSearchSeen as Record<string, string>).cisco).toBe(hooks[0].seen.cisco);
    expect(getStoredValue).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
  });
});
