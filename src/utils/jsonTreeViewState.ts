import type { JsonTreeIndex, TreeFoldState } from './jsonTreeIndex';
import type { TreeMutation, TreeMutationSnapshot } from './jsonTreeMutationState';
import { remapTreeFavorites } from './jsonTreeFavorites';

const MAX_INDEX_BYTES = 64 * 1024 * 1024;
const MAX_INDEX_ENTRIES = 3;
const MAX_FAVORITES = 16;
export const treeTabKey = (key: string) => key.slice(0, key.lastIndexOf(':'));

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

// Retain bounded browsing state and a small LRU of compact index buffers only.
// Never retain document text or workers in the cache. Keys include revisions.
export function createJsonTreeViewStateCache(limit = 12, indexBudget = MAX_INDEX_BYTES) {
  const states = new Map<string, JsonTreeViewState>();
  const indexes = new Map<string, JsonTreeIndex>();
  const favorites = new Map<string, string[]>();
  const mutations = new Map<string, TreeMutationSnapshot>();
  let indexBytes = 0;
  const removeIndex = (key: string) => {
    const index = indexes.get(key);
    if (index) indexBytes -= index.records.byteLength;
    indexes.delete(key);
  };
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
    getIndex(key: string) {
      const index = indexes.get(key);
      if (index) {
        indexes.delete(key);
        indexes.set(key, index);
      }
      return index;
    },
    setIndex(key: string, index: JsonTreeIndex) {
      for (const previous of indexes.keys()) if (treeTabKey(previous) === treeTabKey(key)) removeIndex(previous);
      if (index.records.byteLength > indexBudget) return;
      indexes.set(key, index);
      indexBytes += index.records.byteLength;
      while (indexBytes > indexBudget || indexes.size > MAX_INDEX_ENTRIES) {
        const oldest = indexes.keys().next().value;
        if (oldest === undefined) break;
        removeIndex(oldest);
      }
    },
    getFavorites(key: string) {
      return favorites.get(treeTabKey(key)) ?? [];
    },
    toggleFavorite(key: string, path: string) {
      const tab = treeTabKey(key);
      const current = favorites.get(tab) ?? [];
      const next = current.includes(path)
        ? current.filter((item) => item !== path)
        : [path, ...current].slice(0, MAX_FAVORITES);
      favorites.set(tab, next);
      return next;
    },
    applyFavoriteMutation(tabId: string, mutation: TreeMutation) {
      const paths = favorites.get(tabId);
      if (paths?.length) favorites.set(tabId, remapTreeFavorites(paths, mutation));
    },
    prepareMutation(snapshot: TreeMutationSnapshot) {
      mutations.set(treeTabKey(snapshot.sourceKey), snapshot);
    },
    getMutation(key: string, rawRevision: number) {
      const snapshot = mutations.get(treeTabKey(key));
      return snapshot && snapshot.sourceKey !== key && snapshot.rawRevision === rawRevision ? snapshot : undefined;
    },
    clearMutation(key: string) {
      mutations.delete(treeTabKey(key));
    },
    prune(documents: Record<string, { formattedRevision: number; rawRevision: number; formattedLength?: number }>) {
      for (const key of indexes.keys()) {
        const tab = documents[treeTabKey(key)];
        if (!tab || key !== `${treeTabKey(key)}:${tab.formattedRevision}`) removeIndex(key);
      }
      for (const key of states.keys()) {
        if (!documents[treeTabKey(key)]) states.delete(key);
      }
      for (const tab of favorites.keys())
        if (!documents[tab] || documents[tab].formattedLength === 0) favorites.delete(tab);
      for (const [tab, mutation] of mutations) {
        if (
          !documents[tab] ||
          documents[tab].rawRevision > mutation.rawRevision ||
          documents[tab].formattedLength === 0
        )
          mutations.delete(tab);
      }
    },
  };
}

export type JsonTreeViewStateCache = ReturnType<typeof createJsonTreeViewStateCache>;
