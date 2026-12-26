import type { Feed } from '../types';

/** A default feed moved to another category in public/data/feeds.json (`categoryMoves`) */
export interface CategoryMove {
  id: string;
  from: string;
  to: string;
}

/** Validates the `categoryMoves` list from feeds.json; malformed entries are dropped */
export function parseCategoryMoves(raw: unknown): CategoryMove[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((m): m is CategoryMove =>
    !!m && typeof m === 'object' && typeof m.id === 'string' && typeof m.from === 'string' && typeof m.to === 'string');
}

/** Identifies a move in the stored list of moves already applied on this install */
export const moveKey = (m: CategoryMove) => `${m.id}:${m.from}>${m.to}`;

/**
 * Applies the moves to stored feeds, each once per install (`applied` holds the moveKeys already done; the caller
 * records every move as applied after loading). A feed moves only while it is still in the category it had by
 * default, so a category the user picked on the Sources page is kept, even one equal to the old default chosen later;
 * custom feeds are never touched. Same array when nothing moves.
 */
export function applyCategoryMoves(feeds: Feed[], moves: CategoryMove[], applied: ReadonlySet<string> = new Set()): Feed[] {
  const pending = moves.filter(m => !applied.has(moveKey(m)));
  if (pending.length === 0) return feeds;
  let changed = false;
  const out = feeds.map(f => {
    const move = !f.isCustom && pending.find(m => m.id === f.id && m.from === f.category);
    if (!move) return f;
    changed = true;
    return { ...f, category: move.to };
  });
  return changed ? out : feeds;
}

/** IndexedDB key: the default-feed category moves (feeds.json `categoryMoves`) already applied on this install */
export const APPLIED_MOVES_KEY = 'appliedCategoryMoves';

/**
 * The applied-moves list after a backup restore. Entries of feeds the backup doesn't hold are kept. For the restored
 * default feeds, a backup that carries its own list (1.1.2 and later) brings its entries back: those feeds are exactly
 * in the state that list describes, so a move the user undid stays undone and moves newer
 * than the backup still run. An older backup has none: it may predate a move and bring its feeds back in their old
 * category, so the moves of every restored default feed are forgotten and run again on the next load (a move only
 * changes a feed still in its `from` category). Malformed entries are dropped.
 */
export function appliedMovesAfterRestore(
  applied: unknown,
  restoredFeeds: ReadonlyArray<Pick<Feed, 'id' | 'isCustom'>>,
  backupApplied?: unknown
): string[] {
  const strings = (list: unknown): string[] => (Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : []);
  const restored = restoredFeeds.filter(f => !f.isCustom).map(f => `${f.id}:`);
  const ofRestored = (k: string) => restored.some(prefix => k.startsWith(prefix));
  // Feeds the backup doesn't hold keep this device's entries (the restore only adds and replaces feeds)
  const kept = strings(applied).filter(k => !ofRestored(k));
  if (!Array.isArray(backupApplied)) return kept;
  return [...new Set([...kept, ...strings(backupApplied).filter(ofRestored)])];
}
