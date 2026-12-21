import type { TreeFoldState } from './jsonTreeIndex';

export interface JsonTreeViewState {
  fold: TreeFoldState;
  selected: number | null;
  scrollTop: number;
  scrollLeft: number;
  atBottom: boolean;
  contentWidth: number;
  detailsOpen: boolean;
  detailsWidth: number | null;
}

// Retain browsing state only, never document text or a worker/index. The key
// includes the formatted revision so edited documents cannot reuse stale IDs.
export function createJsonTreeViewStateCache(limit = 12) {
  const states = new Map<string, JsonTreeViewState>();
  return {
    get(key: string) {
      const state = states.get(key);
      if (state) {
        states.delete(key);
        states.set(key, state);
      }
      return state;
    },
    set(key: string, state: JsonTreeViewState) {
      states.delete(key);
      // One state per tab; older document revisions can never be restored.
      const tabPrefix = key.slice(0, key.lastIndexOf(':') + 1);
      for (const previous of states.keys()) {
        if (tabPrefix && previous.startsWith(tabPrefix)) states.delete(previous);
      }
      // A huge set of single-node changes is bounded as well as the tab count.
      const fold =
        state.fold.exceptions.size + (state.fold.ranges?.length ?? 0) * 2 <= 100_000
          ? state.fold
          : { expandedByDefault: false, exceptions: new Set([1]) };
      states.set(key, fold === state.fold ? state : { ...state, fold, selected: null, scrollTop: 0, atBottom: false });
      while (states.size > limit) {
        const oldest = states.keys().next().value;
        if (oldest === undefined) break;
        states.delete(oldest);
      }
    },
  };
}

export type JsonTreeViewStateCache = ReturnType<typeof createJsonTreeViewStateCache>;
