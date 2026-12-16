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
