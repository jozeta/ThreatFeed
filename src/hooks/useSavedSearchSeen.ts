import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useFeeds } from '../context/FeedContext';
import { useSettings } from '../context/SettingsContext';
import { INITIAL_FILTERS } from '../context/FilterContext';
import { filterAndSortArticles } from '../services/articles/filterSort';
import { SavedSearchCount, savedSearchCounts, savedSearchMatcher } from '../services/savedSearchCounts';
import { getStoredValue, updateStoredValue } from '../services/storage/indexeddb';

// Device-local: not part of backups or Gist sync
const KEY = 'savedSearchSeen';

type Seen = Record<string, string>;

// One store for every user of the hook, so opening a search in one place clears its count everywhere
let state: { seen: Seen; loaded: boolean } = { seen: {}, loaded: false };
let loading = false;
const listeners = new Set<() => void>();

const setState = (next: typeof state) => {
  state = next;
  listeners.forEach((notify) => notify());
};

const load = () => {
  if (loading) return;
  loading = true;
  getStoredValue<Seen>(KEY)
    // a search opened while loading stays opened
    .then((stored) => setState({ seen: { ...stored, ...state.seen }, loaded: true }))
    .catch((err) => {
      loading = false; // the next user of the hook tries again
      console.error('Failed to load when searches were opened:', err);
    });
};

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  load();
  return () => { listeners.delete(notify); };
};

const getState = () => state;

/** Tests only: forgets what was loaded, as a page load would */
export function resetSavedSearchSeen() {
  state = { seen: {}, loaded: false };
  loading = false;
}

/** When each saved search was last opened on this device */
export function useSavedSearchSeen(): { seen: Seen; loaded: boolean; markSeen: (q: string) => void } {
  const { seen, loaded } = useSyncExternalStore(subscribe, getState);
  const { settings: { savedSearches } } = useSettings();

  const markSeen = useCallback((q: string) => {
    const at = new Date().toISOString();
    setState({ ...state, seen: { ...state.seen, [q]: at } });
    // Times of searches that have since been removed are dropped here
    const kept = (stored: Seen | null) => Object.entries(stored ?? {}).filter(([k]) => savedSearches.includes(k));
    updateStoredValue<Seen>(KEY, (stored) => ({ ...Object.fromEntries(kept(stored)), [q]: at }))
      .catch((err) => console.error('Failed to save when a search was opened:', err));
  }, [savedSearches]);

  return { seen, loaded, markSeen };
}

/**
 * New counts and newest matches for the saved searches, over what the front page would show for them
 * (muted stories and hidden categories left out). Empty until the opened times have loaded, or when not `enabled`.
 */
export function useSavedSearches(enabled = true): { results: Record<string, SavedSearchCount>; markSeen: (q: string) => void } {
  const { articles, feeds } = useFeeds();
  const { settings } = useSettings();
  const { seen, loaded, markSeen } = useSavedSearchSeen();
  const { savedSearches, hideReadArticles, mutedKeywords, frontPageHiddenCategories } = settings;
  const active = enabled && savedSearches.length > 0;

  const pool = useMemo(
    () => active
      ? filterAndSortArticles(articles, INITIAL_FILTERS, hideReadArticles, feeds, [], { mutedKeywords, hiddenCategories: frontPageHiddenCategories })
      : [],
    [active, articles, feeds, hideReadArticles, mutedKeywords, frontPageHiddenCategories]
  );
  // Indexing is keyed on which articles are searched, so reading or bookmarking one doesn't redo it
  const idsKey = useMemo(() => pool.map((a) => a.id).join('|'), [pool]);
  const match = useMemo(
    () => savedSearchMatcher(pool, savedSearches),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pool is captured via idsKey
    [idsKey, savedSearches]
  );
  const results = useMemo(
    () => (active && loaded ? savedSearchCounts(savedSearches, pool, seen, Date.now(), match) : {}),
    [active, loaded, savedSearches, pool, seen, match]
  );

  return { results, markSeen };
}
