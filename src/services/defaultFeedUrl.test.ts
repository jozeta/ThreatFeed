import { describe, expect, it } from 'vitest';
import type { Feed } from '../types';
import { mergeDefaultFeedUrl, withDefaultUrl } from './defaultFeedUrl';

const def: Feed = { id: 'f', name: 'F', url: 'https://new.example/feed', category: 'Threat Intel', tags: ['a'], enabled: true };
const stored = (over: Partial<Feed>): Feed => ({ ...def, url: 'https://old.example/feed', category: 'Mine', tags: ['mine'], ...over });

describe('mergeDefaultFeedUrl', () => {
  it('follows a corrected default URL the user never edited, keeping category and tags', () => {
    const out = mergeDefaultFeedUrl(stored({ defaultUrl: 'https://old.example/feed' }), def);
    expect(out).toMatchObject({ url: def.url, defaultUrl: def.url, category: 'Mine', tags: ['mine'] });
  });

  it("keeps the user's own URL when the default changes", () => {
    const out = mergeDefaultFeedUrl(stored({ url: 'https://mine.example/rss', defaultUrl: 'https://old.example/feed' }), def);
    expect(out).toMatchObject({ url: 'https://mine.example/rss', defaultUrl: def.url, category: 'Mine', tags: ['mine'] });
  });

  it("keeps the user's own URL on later loads too", () => {
    const once = mergeDefaultFeedUrl(stored({ url: 'https://mine.example/rss', defaultUrl: def.url }), def);
    expect(once.url).toBe('https://mine.example/rss');
  });

  it('upgrades a feed stored before defaultUrl existed (as before), without touching category or tags', () => {
    const out = mergeDefaultFeedUrl(stored({}), def);
    expect(out).toMatchObject({ url: def.url, defaultUrl: def.url, category: 'Mine', tags: ['mine'] });
  });

  it('only records the default URL when the URLs already match', () => {
    const out = mergeDefaultFeedUrl(stored({ url: def.url }), def);
    expect(out).toMatchObject({ url: def.url, defaultUrl: def.url, category: 'Mine' });
  });

  it('returns the same object when nothing changes', () => {
    const s = stored({ url: def.url, defaultUrl: def.url });
    expect(mergeDefaultFeedUrl(s, def)).toBe(s);
  });

  it('never touches custom feeds or feeds without a default', () => {
    const custom = stored({ isCustom: true });
    expect(mergeDefaultFeedUrl(custom, def)).toBe(custom);
    const s = stored({});
    expect(mergeDefaultFeedUrl(s, undefined)).toBe(s);
  });
});

describe('withDefaultUrl', () => {
  it('records each default feed URL as received', () => {
    expect(withDefaultUrl([def])[0].defaultUrl).toBe(def.url);
  });
});
