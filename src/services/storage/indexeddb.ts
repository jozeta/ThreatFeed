import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { Article, Feed, FeedHealth, UserSettings } from '../../types';
import { isValidFeedUrl, sanitizeStoredArticle } from '../rss/sanitizer';
import { cleanSyncLog, syncLogForImport } from '../sync/syncLog';
import { cleanPackageList } from '../npm/packageList';
import { cleanEcosystemList } from '../packages/entries';
import { cleanTyposquatDismissed } from '../packages/typosquat';
import { cleanMyDevices } from '../deviceCheck';
import { cleanCveTriage, mergeCveTriage } from '../triage';
import { keepBookmarkText } from '../articles/merge';
import { FEED_LOG_KEY, feedLogAfterDelete, feedLogAfterSave, feedLogForImport, feedsToDropOnSync } from '../sync/feedSync';
import { cleanEvents, mergeEvents, type Events } from '../sync/syncLog';
import { sanitizeArticleState, staleStateIds, statesToKeep, withSanitizedStateFields, type ArticleStateRecord } from './articleState';
import { APPLIED_MOVES_KEY, appliedMovesAfterRestore } from '../feedCategoryMoves';

interface ThreatFeedDB extends DBSchema {
  articles: {
    key: string;
    value: Article;
    indexes: {
      'by-published': string;
      'by-source': string;
      'by-read': number;
      'by-bookmarked': number;
    };
  };
  feeds: {
    key: string;
    value: Feed;
  };
  feedHealth: {
    key: string;
    value: FeedHealth;
  };
  articleState: {
    key: string;
    value: ArticleStateRecord;
  };
  settings: {
    key: string;
    value: { key: string; value: any };
  };
}

const DB_NAME = 'threatfeed_database';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<ThreatFeedDB>> | null = null;

export async function getDB(): Promise<IDBPDatabase<ThreatFeedDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ThreatFeedDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Articles store
        if (!db.objectStoreNames.contains('articles')) {
          const articleStore = db.createObjectStore('articles', { keyPath: 'id' });
          articleStore.createIndex('by-published', 'publishedAt');
          articleStore.createIndex('by-source', 'sourceId');
          // idb requires numbers or strings for indexes
          articleStore.createIndex('by-read', 'read');
          articleStore.createIndex('by-bookmarked', 'bookmarked');
        }

        // Feeds store
        if (!db.objectStoreNames.contains('feeds')) {
          db.createObjectStore('feeds', { keyPath: 'id' });
        }

        // Feed Health store
        if (!db.objectStoreNames.contains('feedHealth')) {
          db.createObjectStore('feedHealth', { keyPath: 'feedId' });
        }

        // Article persistent read/bookmarked state store
        if (!db.objectStoreNames.contains('articleState')) {
          db.createObjectStore('articleState', { keyPath: 'id' });
        }

        // User settings
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

// Articles
export async function getAllArticlesFromDB(): Promise<Article[]> {
  const db = await getDB();
  const articles = await db.getAll('articles');
  // Sort newest first
  return articles.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

export async function saveArticlesToDB(newArticles: Article[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['articles', 'articleState'], 'readwrite');
  const articleStore = tx.objectStore('articles');
  const stateStore = tx.objectStore('articleState');

  for (const incoming of newArticles) {
    let article = incoming;
    // Check if user already marked this article read/viewed/bookmarked.
    // Copy rather than mutate: callers' objects may already be in React state.
    const existingState = await stateStore.get(article.id);
    const stored = await articleStore.get(article.id);
    // fetchedAt is when it was first seen here; a re-fetched copy keeps the stored one
    if (stored?.fetchedAt) article = { ...article, fetchedAt: stored.fetchedAt };
    // A copy without text (snapshot articles, an older tab's merge) must not wipe a bookmark's stored text
    article = keepBookmarkText(article, stored, !!existingState?.bookmarked);
    await articleStore.put(existingState ? {
      ...article,
      read: existingState.read,
      viewed: existingState.viewed,
      bookmarked: existingState.bookmarked,
      customTags: existingState.customTags || article.customTags,
      readAt: existingState.readAt,
      viewedAt: existingState.viewedAt,
      bookmarkedAt: existingState.bookmarkedAt,
      bookmarkFolder: existingState.bookmarkFolder,
      bookmarkNotes: existingState.bookmarkNotes,
    } : article);
  }

  await tx.done;
}

/** Ids of articles the user has interacted with (read, bookmarked, tagged...); seeded flags never create one. */
export async function getArticleStateIds(): Promise<Set<string>> {
  const db = await getDB();
  return new Set(await db.getAllKeys('articleState'));
}

const articleAgeLimit = (settings: Partial<UserSettings> | undefined) =>
  typeof settings?.maxArticleAgeDays === 'number' ? settings.maxArticleAgeDays : 30;

let statesSweptThisSession = false;

/**
 * Deletes pruned articles, then the read/viewed states that no longer matter: article gone and the state older than
 * the article age limit. Bookmarked, tagged, annotated and filed states are always kept. The state sweep also runs
 * once per session when nothing is pruned, to clear records left behind by earlier versions.
 */
export async function deleteArticlesFromDB(ids: string[]): Promise<void> {
  if (ids.length === 0 && statesSweptThisSession) return;
  statesSweptThisSession = true;
  const db = await getDB();
  const tx = db.transaction(['articles', 'articleState', 'settings'], 'readwrite');
  const articleStore = tx.objectStore('articles');
  const stateStore = tx.objectStore('articleState');
  for (const id of ids) await articleStore.delete(id);
  const maxAgeDays = articleAgeLimit((await tx.objectStore('settings').get(SETTINGS_KEY))?.value);
  const articleIds = new Set(await articleStore.getAllKeys());
  for (const id of staleStateIds(await stateStore.getAll(), articleIds, new Date(), maxAgeDays)) await stateStore.delete(id);
  await tx.done;
}

export async function updateArticleStateInDB(
  id: string,
  updates: Partial<Pick<Article, 'read' | 'viewed' | 'bookmarked' | 'customTags' | 'bookmarkFolder' | 'bookmarkNotes'>>
): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['articles', 'articleState'], 'readwrite');
  const articleStore = tx.objectStore('articles');
  const stateStore = tx.objectStore('articleState');

  const article = await articleStore.get(id);
  const now = new Date().toISOString();

  let state = await stateStore.get(id);
  if (!state) {
    state = {
      id,
      read: updates.read ?? (article ? article.read : false),
      viewed: updates.viewed ?? (article ? article.viewed : false),
      bookmarked: updates.bookmarked ?? (article ? article.bookmarked : false),
      customTags: updates.customTags ?? (article ? article.customTags : []),
    };
  }

  if (updates.read !== undefined) {
    state.read = updates.read;
    state.readAt = updates.read ? now : undefined;
  }
  if (updates.viewed !== undefined) {
    state.viewed = updates.viewed;
    state.viewedAt = updates.viewed ? now : undefined;
  }
  if (updates.bookmarked !== undefined) {
    state.bookmarked = updates.bookmarked;
    state.bookmarkedAt = updates.bookmarked ? now : undefined;
  }
  if (updates.customTags !== undefined) {
    state.customTags = updates.customTags;
  }
  if (updates.bookmarkFolder !== undefined) {
    state.bookmarkFolder = updates.bookmarkFolder;
  }
  if (updates.bookmarkNotes !== undefined) {
    state.bookmarkNotes = updates.bookmarkNotes;
  }

  state.updatedAt = now;
  await stateStore.put(state);

  if (article) {
    Object.assign(article, updates);
    if (updates.read !== undefined) article.readAt = state.readAt;
    if (updates.viewed !== undefined) article.viewedAt = state.viewedAt;
    if (updates.bookmarked !== undefined) article.bookmarkedAt = state.bookmarkedAt;
    if (updates.customTags !== undefined) article.customTags = state.customTags;
    if (updates.bookmarkFolder !== undefined) article.bookmarkFolder = state.bookmarkFolder;
    if (updates.bookmarkNotes !== undefined) article.bookmarkNotes = state.bookmarkNotes;
    await articleStore.put(article);
  }

  await tx.done;
}

export async function markAllArticlesAsReadInDB(articleIds?: string[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['articles', 'articleState'], 'readwrite');
  const articleStore = tx.objectStore('articles');
  const stateStore = tx.objectStore('articleState');

  const now = new Date().toISOString();
  const allArticles = await articleStore.getAll();
  const targetIds = articleIds ? new Set(articleIds) : null;

  for (const article of allArticles) {
    if (!targetIds || targetIds.has(article.id)) {
      if (!article.read) {
        article.read = true;
        article.readAt = now;
        await articleStore.put(article);

        const state = (await stateStore.get(article.id)) || {
          id: article.id,
          read: true,
          viewed: article.viewed,
          bookmarked: article.bookmarked,
        };
        state.read = true;
        state.readAt = now;
        state.updatedAt = now;
        await stateStore.put(state);
      }
    }
  }

  await tx.done;
}

// Feeds
export async function getFeedsFromDB(): Promise<Feed[]> {
  const db = await getDB();
  return db.getAll('feeds');
}

// Feeds that weren't stored before get an add event in the feed log, so a re-added feed beats an older removal in sync
export async function saveFeedsToDB(feeds: Feed[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['feeds', 'settings'], 'readwrite');
  const feedStore = tx.objectStore('feeds');
  const settingsStore = tx.objectStore('settings');
  const storedIds = await feedStore.getAllKeys();
  await feedStore.clear();
  for (const feed of feeds) {
    await feedStore.put(feed);
  }
  const current = (await settingsStore.get(FEED_LOG_KEY))?.value;
  await settingsStore.put({ key: FEED_LOG_KEY, value: feedLogAfterSave(current, storedIds, feeds.map(f => f.id), new Date()) });
  await tx.done;
}

export async function saveSingleFeedToDB(feed: Feed): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['feeds', 'settings'], 'readwrite');
  const feedStore = tx.objectStore('feeds');
  const settingsStore = tx.objectStore('settings');
  const isNew = !(await feedStore.getKey(feed.id));
  await feedStore.put(feed);
  if (isNew) {
    const current = (await settingsStore.get(FEED_LOG_KEY))?.value;
    await settingsStore.put({ key: FEED_LOG_KEY, value: feedLogAfterSave(current, [], [feed.id], new Date()) });
  }
  await tx.done;
}

// Records the removal in the feed log, so Gist sync doesn't bring the feed back from another device
export async function deleteFeedFromDB(feedId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['feeds', 'feedHealth', 'settings'], 'readwrite');
  await tx.objectStore('feeds').delete(feedId);
  await tx.objectStore('feedHealth').delete(feedId);
  const settingsStore = tx.objectStore('settings');
  const current = (await settingsStore.get(FEED_LOG_KEY))?.value;
  await settingsStore.put({ key: FEED_LOG_KEY, value: feedLogAfterDelete(current, feedId, new Date()) });
  await tx.done;
}

// Feed Health
export async function getAllFeedHealthFromDB(): Promise<Record<string, FeedHealth>> {
  const db = await getDB();
  const list = await db.getAll('feedHealth');
  const map: Record<string, FeedHealth> = {};
  for (const item of list) {
    map[item.feedId] = item;
  }
  return map;
}

export async function saveFeedHealthToDB(health: FeedHealth): Promise<void> {
  const db = await getDB();
  await db.put('feedHealth', health);
}

// User Settings
const SETTINGS_KEY = 'user_settings';

// Small named blobs kept alongside the settings record (e.g. 'cveIntel' from the snapshot)
export async function getStoredValue<T>(key: string): Promise<T | null> {
  try {
    const db = await getDB();
    const entry = await db.get('settings', key);
    return entry ? (entry.value as T) : null;
  } catch {
    return null;
  }
}

export async function saveStoredValue(key: string, value: unknown): Promise<void> {
  const db = await getDB();
  await db.put('settings', { key, value });
}

/** Read-modify-write of one stored value in a single transaction, so a concurrent write in between isn't lost */
export async function updateStoredValue<T>(key: string, update: (current: T | null) => T): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('settings', 'readwrite');
  const entry = await tx.store.get(key);
  await tx.store.put({ key, value: update(entry ? (entry.value as T) : null) });
  await tx.done;
}

export async function getSettingsFromDB(): Promise<UserSettings | null> {
  try {
    const db = await getDB();
    const entry = await db.get('settings', SETTINGS_KEY);
    return entry ? entry.value : null;
  } catch (err) {
    console.error('Failed to get settings from IDB:', err);
    return null;
  }
}

export async function saveSettingsToDB(settings: UserSettings): Promise<void> {
  try {
    const db = await getDB();
    await db.put('settings', { key: SETTINGS_KEY, value: settings });
  } catch (err) {
    console.error('Failed to save settings to IDB:', err);
  }
}

// Full export / import for backup & OPML
export async function exportAllThreatFeedData() {
  const db = await getDB();
  const feeds = await db.getAll('feeds');
  const settingsEntry = await db.get('settings', SETTINGS_KEY);
  // Only states worth keeping: bookmarked/tagged/annotated, recent, or for an article still cached
  const articleIds = new Set(await db.getAllKeys('articles'));
  const articleStates = statesToKeep(await db.getAll('articleState'), articleIds, new Date(), articleAgeLimit(settingsEntry?.value));
  const feedLog: Events = cleanEvents((await db.get('settings', FEED_LOG_KEY))?.value) ?? {};
  // Bookmarked articles are included in full: once they drop out of their feed,
  // the state record alone can't bring them back on another device.
  const bookmarkedArticles = (await db.getAll('articles')).filter(a => a.bookmarked);
  const appliedCategoryMoves = (await db.get('settings', APPLIED_MOVES_KEY))?.value;

  return {
    version: '1.1',
    exportDate: new Date().toISOString(),
    feeds,
    feedLog, // feed add/remove events for Gist sync; older backups have none
    articleStates,
    bookmarkedArticles,
    settings: settingsEntry?.value || null,
    // Default-feed category moves already applied to these feeds (restored with them); older backups have none
    ...(Array.isArray(appliedCategoryMoves) ? { appliedCategoryMoves } : {}),
  };
}

/** Watched CVEs from a backup or Gist: only CVE ids, upper-cased, each once (anything else breaks the lookups) */
function cleanWatchedCves(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw.filter((v): v is string => typeof v === 'string' && /^CVE-\d{4}-\d{4,}$/i.test(v)).map(v => v.toUpperCase());
  return [...new Set(ids)];
}

/**
 * Validates the npm fields of imported settings. Malformed package entries are dropped. The OSV lookup sends package
 * names to a third party, so a backup restore (the user's own file) may carry it but synced data never changes it:
 * a fromSync import keeps this device's current value (off when there is none).
 */
export function cleanImportedSettings(imported: any, current: Partial<UserSettings> | undefined, fromSync: boolean) {
  const now = Date.now();
  return {
    ...imported,
    npmPackages: cleanPackageList(imported.npmPackages),
    ecosystemPackages: cleanEcosystemList(imported.ecosystemPackages),
    typosquatDismissed: cleanTyposquatDismissed(imported.typosquatDismissed),
    watchedCves: cleanWatchedCves(imported.watchedCves),
    npmOsvLookup: fromSync ? current?.npmOsvLookup === true : imported.npmOsvLookup === true,
    // Saved devices stay on this device: a restore brings them back, a synced import keeps this device's own list
    myDevices: cleanMyDevices(fromSync ? current?.myDevices : imported.myDevices),
    // Triage merges with this device's: newest per CVE wins, so a backup or sync never undoes a newer local status
    // (synced data already carries the merged map; one without the field leaves the current map as it is)
    cveTriage: mergeCveTriage(cleanCveTriage(current?.cveTriage, now), cleanCveTriage(imported.cveTriage, now)),
  };
}

/** An imported feed record as stored: tags always a list, enabled unless false, defaultUrl only as a string */
export function normalizeImportedFeed(feed: any): Feed {
  const { defaultUrl, ...rest } = feed;
  return {
    ...rest,
    tags: Array.isArray(feed.tags) ? feed.tags : [],
    enabled: feed.enabled !== false,
    ...(typeof defaultUrl === 'string' ? { defaultUrl } : {}),
  };
}

/**
 * Restores a backup (default) or writes Gist-merged data (`fromSync`). Only a backup restore records add events for the
 * restored items: doing that on every sync would date every present item "now" and beat newer deletions on other devices.
 */
export async function importThreatFeedData(data: any, { fromSync = false }: { fromSync?: boolean } = {}): Promise<boolean> {
  if (!data || !data.feeds || !Array.isArray(data.feeds)) {
    throw new Error('Invalid ThreatFeed backup format: missing feeds list.');
  }

  // Backups are untrusted input: validate feeds and re-sanitize any article content
  const feeds = data.feeds.filter((f: any) =>
    f && typeof f.id === 'string' && typeof f.name === 'string' && typeof f.url === 'string' && isValidFeedUrl(f.url)
  );
  const states = Array.isArray(data.articleStates)
    ? data.articleStates.map(sanitizeArticleState).filter((st: ArticleStateRecord | null): st is ArticleStateRecord => st !== null)
    : [];
  const articles = Array.isArray(data.bookmarkedArticles)
    ? data.bookmarkedArticles.map(sanitizeStoredArticle).filter((a: Article | null): a is Article => a !== null).map(withSanitizedStateFields)
    : [];

  const db = await getDB();
  const tx = db.transaction(['feeds', 'feedHealth', 'articleState', 'articles', 'settings'], 'readwrite');

  // Import feeds. A sync also deletes feeds removed on another device or replaced by a same-address duplicate
  const feedStore = tx.objectStore('feeds');
  const settingsStoreForLog = tx.objectStore('settings');
  const now = new Date();
  const currentFeedLog = (await settingsStoreForLog.get(FEED_LOG_KEY))?.value;
  const feedLog = fromSync
    ? mergeEvents(cleanEvents(currentFeedLog, now), cleanEvents(data.feedLog, now), now)
    : feedLogForImport(currentFeedLog, data.feedLog, feeds.map((f: Feed) => f.id), now);
  if (fromSync) {
    for (const id of feedsToDropOnSync(await feedStore.getAll(), feeds, feedLog)) {
      await feedStore.delete(id);
      await tx.objectStore('feedHealth').delete(id);
    }
  }
  for (const feed of feeds) {
    await feedStore.put(normalizeImportedFeed(feed));
  }
  await settingsStoreForLog.put({ key: FEED_LOG_KEY, value: feedLog });
  if (!fromSync) {
    // A backup made before a category move brings its feeds back in the old category: run those moves again
    const applied = (await settingsStoreForLog.get(APPLIED_MOVES_KEY))?.value;
    if (applied !== undefined || Array.isArray(data.appliedCategoryMoves)) {
      await settingsStoreForLog.put({ key: APPLIED_MOVES_KEY, value: appliedMovesAfterRestore(applied, feeds, data.appliedCategoryMoves) });
    }
  }

  const articleStore = tx.objectStore('articles');
  for (const article of articles) {
    // An article already here keeps the time it was first seen
    const firstSeen = (await articleStore.get(article.id))?.fetchedAt;
    await articleStore.put(firstSeen ? { ...article, fetchedAt: firstSeen } : article);
  }

  // Import article state (read/bookmarks), and apply it to cached copies so it shows without a refetch
  const stateStore = tx.objectStore('articleState');
  for (const state of states) {
    await stateStore.put(state);
    const cached = await articleStore.get(state.id);
    if (cached) {
      await articleStore.put({
        ...cached,
        read: state.read,
        viewed: state.viewed,
        bookmarked: state.bookmarked,
        readAt: state.readAt,
        viewedAt: state.viewedAt,
        bookmarkedAt: state.bookmarkedAt,
        customTags: state.customTags ?? cached.customTags,
        bookmarkFolder: state.bookmarkFolder,
        bookmarkNotes: state.bookmarkNotes,
      });
    }
  }

  // Import settings. A restore merges the current sync log with the backup's (validated) and adds events for everything
  // restored, so a later Gist sync doesn't delete restored items again; synced data already carries the merged log
  if (data.settings && typeof data.settings === 'object') {
    const settingsStore = tx.objectStore('settings');
    const current = await settingsStore.get(SETTINGS_KEY);
    const settings = cleanImportedSettings(data.settings, current?.value, fromSync);
    const syncLog = fromSync ? cleanSyncLog(data.settings.syncLog, now) : syncLogForImport(current?.value?.syncLog, settings, now);
    // Entries that aren't a valid npm name or name@version are dropped; syncLogForImport above only sees the cleaned list
    await settingsStore.put({ key: SETTINGS_KEY, value: { ...settings, syncLog } });
  }

  await tx.done;
  return true;
}
