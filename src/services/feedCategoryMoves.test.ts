import { describe, it, expect } from 'vitest';
import { applyCategoryMoves, appliedMovesAfterRestore, moveKey, parseCategoryMoves } from './feedCategoryMoves';
import type { Feed } from '../types';

const feed = (id: string, category: string, isCustom?: boolean): Feed => ({ id, name: id, url: `https://x.test/${id}`, category, tags: [], enabled: true, isCustom });
const moves = [{ id: 'gsmarena', from: 'Platform Ecosystems', to: 'Gadgets' }];

describe('applyCategoryMoves', () => {
  it('moves a default feed still in its old category', () => {
    expect(applyCategoryMoves([feed('gsmarena', 'Platform Ecosystems')], moves)[0].category).toBe('Gadgets');
  });
  it('keeps a category the user chose', () => {
    expect(applyCategoryMoves([feed('gsmarena', 'My phones')], moves)[0].category).toBe('My phones');
  });
  it('never touches custom feeds or other ids', () => {
    const out = applyCategoryMoves([feed('gsmarena', 'Platform Ecosystems', true), feed('other', 'Platform Ecosystems')], moves);
    expect(out.map(f => f.category)).toEqual(['Platform Ecosystems', 'Platform Ecosystems']);
  });
  it('returns the same array when nothing moves', () => {
    const feeds = [feed('a', 'X')];
    expect(applyCategoryMoves(feeds, moves)).toBe(feeds);
  });
  it('applies a move only once per install, so moving the feed back sticks', () => {
    const applied = new Set([moveKey(moves[0])]);
    expect(applyCategoryMoves([feed('gsmarena', 'Platform Ecosystems')], moves, applied)[0].category).toBe('Platform Ecosystems');
  });
});

describe('parseCategoryMoves', () => {
  it('keeps only well-formed entries', () => {
    expect(parseCategoryMoves([{ id: 'a', from: 'B', to: 'C' }, { id: 1 }, null, 'x'])).toEqual([{ id: 'a', from: 'B', to: 'C' }]);
    expect(parseCategoryMoves(undefined)).toEqual([]);
  });
});

describe('appliedMovesAfterRestore', () => {
  const feed = (id: string, isCustom = false): Feed => ({ id, name: id, url: `https://${id}.example/rss`, category: 'Platform Ecosystems', tags: [], enabled: true, isCustom });
  const applied = ['sofa-apple-security:Platform Ecosystems>Mobile Security', 'other:A>B', 'gsmarena:Mobile Security>Gadgets'];

  it('forgets the applied moves of restored default feeds, so the moves run again on their restored categories', () => {
    expect(appliedMovesAfterRestore(applied, [feed('sofa-apple-security'), feed('gsmarena')])).toEqual(['other:A>B']);
  });

  it('keeps moves of custom and absent feeds, and drops malformed entries', () => {
    expect(appliedMovesAfterRestore([...applied, 4, null], [feed('other', true)])).toEqual(applied);
    expect(appliedMovesAfterRestore('nope', [feed('x')])).toEqual([]);
  });

  it('a backup that carries its applied-moves list restores that list, so a move the user undid stays undone', () => {
    // The user moved sofa back to Platform Ecosystems after the move ran; the backup records the move as applied
    const backupApplied = ['sofa-apple-security:Platform Ecosystems>Mobile Security'];
    const left = appliedMovesAfterRestore(applied, [feed('sofa-apple-security')], backupApplied);
    expect(left).toContain(backupApplied[0]);
    const moves = [{ id: 'sofa-apple-security', from: 'Platform Ecosystems', to: 'Mobile Security' }];
    expect(applyCategoryMoves([feed('sofa-apple-security')], moves, new Set(left))[0].category).toBe('Platform Ecosystems');
  });

  it('a backup list replaces only the restored feeds\' entries; feeds the backup lacks keep this device\'s entries', () => {
    // "other" exists only on this device (added after the backup); its applied move must stay recorded
    const device = ['other:A>B', 'gsmarena:Mobile Security>Gadgets'];
    const backup = ['sofa-apple-security:Platform Ecosystems>Mobile Security'];
    const left = appliedMovesAfterRestore(device, [feed('sofa-apple-security'), feed('gsmarena')], backup);
    expect(left.sort()).toEqual(['other:A>B', 'sofa-apple-security:Platform Ecosystems>Mobile Security']);
  });

  it('a backup list with junk keeps only its strings; a missing list falls back to forgetting the restored feeds\' moves', () => {
    expect(appliedMovesAfterRestore([], [feed('a')], ['a:B>C', 3, null])).toEqual(['a:B>C']);
    expect(appliedMovesAfterRestore(applied, [feed('gsmarena')], undefined)).toEqual(applied.filter(k => !k.startsWith('gsmarena:')));
  });

  it('then re-applies the move to a restored feed', () => {
    const moves = [{ id: 'sofa-apple-security', from: 'Platform Ecosystems', to: 'Mobile Security' }];
    const restored = [feed('sofa-apple-security')];
    const left = new Set(appliedMovesAfterRestore(moves.map(moveKey), restored));
    expect(applyCategoryMoves(restored, moves, left)[0].category).toBe('Mobile Security');
  });
});
