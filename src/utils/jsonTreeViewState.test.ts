// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createJsonTreeViewStateCache } from './jsonTreeViewState';
import { buildJsonTreeIndex } from './jsonTreeIndex';

describe('tree browsing state cache', () => {
  it('bounds retained tabs and invalidates old revisions', () => {
    const cache = createJsonTreeViewStateCache(2);
    const state = {
      fold: { expandedByDefault: false, exceptions: new Set([1, 2]) },
      selected: 3,
      scrollTop: 100,
      scrollLeft: 20,
      atBottom: false,
      contentWidth: 1000,
      detailsOpen: true,
      detailsWidth: 200,
    };
    cache.set('a:1', state);
    cache.set('b:1', state);
    expect(cache.get('a:1')).toBe(state);
    cache.set('c:1', state);
    expect(cache.get('b:1')).toBeUndefined();
    cache.set('a:2', { ...state, selected: null });
    expect(cache.get('a:1')).toBeUndefined();
    expect(cache.get('a:2')?.selected).toBeNull();
    cache.set('d:1', {
      ...state,
      fold: { expandedByDefault: true, exceptions: new Set(Array.from({ length: 100001 }, (_, i) => i)) },
    });
    expect(cache.get('d:1')?.fold.exceptions.size).toBe(1);
  });

  it('reuses indexes under a byte budget and removes old revisions and closed tabs', () => {
    const index = buildJsonTreeIndex('[1,2]');
    const bytes = index.records.byteLength;
    const cache = createJsonTreeViewStateCache(12, bytes * 2);
    cache.setIndex('a:1', index);
    cache.setIndex('b:1', index);
    expect(cache.getIndex('a:1')).toBe(index);
    cache.setIndex('c:1', index);
    expect(cache.getIndex('b:1')).toBeUndefined();
    cache.setIndex('a:2', index);
    expect(cache.getIndex('a:1')).toBeUndefined();
    cache.prune({ a: { formattedRevision: 3, rawRevision: 3 } });
    expect(cache.getIndex('a:2')).toBeUndefined();
    expect(cache.getIndex('c:1')).toBeUndefined();
    cache.setIndex('d:1', buildJsonTreeIndex('[1,2,3,4,5,6,7,8]'));
    expect(cache.getIndex('d:1')).toBeUndefined();
  });

  it('retains favorites by tab, bounds them, and clears them on document replacement', () => {
    const cache = createJsonTreeViewStateCache();
    for (let i = 0; i < 20; i++) cache.toggleFavorite('a:1', `$.items[${i}]`);
    expect(cache.getFavorites('a:2')).toHaveLength(16);
    expect(cache.getFavorites('b:1')).toEqual([]);
    expect(cache.toggleFavorite('a:2', '$.items[19]')).toHaveLength(15);
    cache.prune({ a: { formattedRevision: 3, rawRevision: 2, formattedLength: 0 } });
    expect(cache.getFavorites('a:3')).toEqual([]);
  });
});
