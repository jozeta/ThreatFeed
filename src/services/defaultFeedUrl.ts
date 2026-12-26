import type { Feed } from '../types';

/** Default feeds as stored on install or when newly added: each remembers the URL it came with. */
export function withDefaultUrl(defaults: Feed[]): Feed[] {
  return defaults.map(f => ({ ...f, defaultUrl: f.url }));
}

/**
 * Brings a stored default feed's URL up to date with feeds.json. The URL follows the default only while it still
 * equals the default this install last received (`defaultUrl`), so an address the user edited on the Sources page is
 * kept. A feed stored before `defaultUrl` existed can't tell, and follows the default as it always did. Category and
 * tags are never changed here (category moves go through `categoryMoves`). Same object when nothing changes.
 */
export function mergeDefaultFeedUrl(stored: Feed, def: Feed | undefined): Feed {
  if (!def || stored.isCustom) return stored;
  const neverEdited = stored.defaultUrl === undefined || stored.url === stored.defaultUrl;
  const url = neverEdited ? def.url : stored.url;
  if (url === stored.url && stored.defaultUrl === def.url) return stored;
  return { ...stored, url, defaultUrl: def.url };
}
