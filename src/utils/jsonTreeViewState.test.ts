// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createJsonTreeViewStateCache } from './jsonTreeViewState';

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
});
