import { describe, expect, it } from 'vitest';
import type { Article } from '../types';
import { readerOrderFor } from './readerOrder';

const a = (id: string) => ({ id } as Article);

describe('readerOrderFor', () => {
  it('walks the list the article was opened from, in its order', () => {
    expect(readerOrderFor(a('b'), [a('c'), a('b'), a('a')])).toEqual(['c', 'b', 'a']);
  });
  it('is just the article without a list, or when the list does not hold it', () => {
    expect(readerOrderFor(a('x'))).toEqual(['x']);
    expect(readerOrderFor(a('x'), [a('c'), a('b')])).toEqual(['x']);
    expect(readerOrderFor(a('x'), [])).toEqual(['x']);
  });
});
