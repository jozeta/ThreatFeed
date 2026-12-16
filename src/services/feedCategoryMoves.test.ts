import { describe, it, expect } from 'vitest';
import { applyCategoryMoves, moveKey, parseCategoryMoves } from './feedCategoryMoves';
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
