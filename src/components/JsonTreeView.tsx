import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { JsonSearchOptions, JsonEditPath } from '../types/jsonTool';
import type { I18nKey } from '../utils/i18n';
import { writeTextToClipboard } from '../utils/clipboard';
import { formatJsonPath, parseExactJsonPath } from '../utils/jsonPath';
import { resolveTreePath } from '../utils/jsonTreePath';
import type { JsonViewNavigation } from '../utils/jsonViewNavigation';
import { restoreTreeMutation, type TreeMutation } from '../utils/jsonTreeMutationState';
import { getViewportContextMenuPosition } from '../utils/contextMenuPosition';
import {
  buildTreeVisibleIds,
  findTreeNodeAtOffset,
  findTreeVisibleRow,
  isTreeNodeExpanded,
  readTreeNode,
  setTreeSubtreeExpanded,
  treeBranchGuides,
  treeNodeKey,
  treeNodePath,
  type JsonTreeIndex,
  type TreeFoldState,
} from '../utils/jsonTreeIndex';
import { useLargeJsonViewport } from '../hooks/useLargeJsonViewport';
import { useLargeJsonContextMenu } from '../hooks/useLargeJsonContextMenu';
import type { TreeWorkerRequest } from '../workers/jsonTree.worker';
import type { JsonTreeViewState, JsonTreeViewStateCache } from '../utils/jsonTreeViewState';
import type { TreeSearchCursor, TreeSearchMatch, TreeSearchScope } from '../utils/jsonTreeSearch';
import type { ReactNode } from 'react';
import LargeJsonContextMenu from './LargeJsonContextMenu';
import type { LargeJsonReadonlyViewerHandle } from './LargeJsonReadonlyViewer';
import PaneFindWidget from './PaneFindWidget';

const ROW_HEIGHT = 18;
const INDENT_WIDTH = 18;
const MAX_INDENT_DEPTH = 80;
const MAX_SCROLL_HEIGHT = 16_000_000;
const PREVIEW_LENGTH = 8000;
const RESULT_PAGE_SIZE = 50;
const DEFAULT_FOLD: TreeFoldState = { expandedByDefault: false, exceptions: new Set([1]) };

interface Props {
  navigation?: JsonViewNavigation | null;
  onNavigationConsumed?: () => void;
  documentKey?: string;
  rawRevision?: number;
  stateCache?: JsonTreeViewStateCache;
  text: string;
  isDarkMode: boolean;
  isFindOpen: boolean;
  searchTerm: string;
  searchOptions: JsonSearchOptions;
  onSearchTermChange: (value: string) => void;
  onSearchOptionsChange: (value: JsonSearchOptions) => void;
  onCloseFind: () => void;
  onSelect: (offset: number, end: number, path: JsonEditPath) => void;
  onEditValue: (offset: number) => void;
  onDeleteValue: (offset: number) => void;
  onRenameKey: (offset: number) => void;
  onUnescapeValue: (offset: number) => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export interface JsonTreeViewHandle extends LargeJsonReadonlyViewerHandle {
  prepareMutation: (mutation: TreeMutation, rawRevision: number) => void;
  getSelectedOffset: () => { start: number; end: number; path: JsonEditPath } | null;
}

type BuildResponse = { type: 'built'; index: JsonTreeIndex } | { type: 'error' };
type SearchResponse = {
  type: 'search-result';
  requestId: number;
  matches: TreeSearchMatch[];
  hasMore: boolean;
  next: TreeSearchCursor;
};
type CopyResponse =
  | { type: 'copy-result'; value: string; requestId: number }
  | { type: 'copy-error'; requestId: number };

function highlightTreeText(text: string, matches: TreeSearchMatch[], active?: TreeSearchMatch, offset = 0): ReactNode {
  const chunks: ReactNode[] = [];
  let position = 0;
  for (const match of matches) {
    if (match.start >= offset + text.length) break;
    const start = Math.max(position, match.start - offset);
    const end = Math.min(text.length, match.end - offset);
    if (end <= start) continue;
    chunks.push(text.slice(position, start));
    chunks.push(
      <mark key={start} className={match === active ? 'json-tree-match active' : 'json-tree-match'}>
        {text.slice(start, end)}
      </mark>
    );
    position = end;
  }
  if (!chunks.length) return text;
  chunks.push(text.slice(position));
  return chunks;
}

const JsonTreeView = forwardRef<JsonTreeViewHandle, Props>(function JsonTreeView(props, ref) {
  const { text, searchTerm, searchOptions, isDarkMode, t } = props;
  const [restored] = useState(() => (props.documentKey ? props.stateCache?.get(props.documentKey) : undefined));
  const restoreScroll = useRef(
    restored ? { top: restored.scrollTop, left: restored.scrollLeft, bottom: restored.atBottom } : null
  );
  const [contentWidth, setContentWidth] = useState(restored?.contentWidth ?? 0);
  const [cachedIndex] = useState(() =>
    props.documentKey && text ? props.stateCache?.getIndex(props.documentKey) : undefined
  );
  const [index, setIndex] = useState<JsonTreeIndex | null>(() => {
    if (props.documentKey && props.stateCache?.getMutation(props.documentKey, props.rawRevision ?? -1)) return null;
    return cachedIndex ?? null;
  });
  const [indexSource, setIndexSource] = useState(cachedIndex ? 'cache' : 'worker');
  const [error, setError] = useState(false);
  const [fold, setFold] = useState(restored?.fold ?? DEFAULT_FOLD);
  const [selected, setSelected] = useState<number | null>(restored?.selected ?? null);
  const [pendingReveal, setPendingReveal] = useState<number | null>(null);
  const [part, setPart] = useState(0);
  const [fullValueNode, setFullValueNode] = useState<number | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(restored?.detailsOpen ?? true);
  const [detailsWidth, setDetailsWidth] = useState<number | null>(restored?.detailsWidth ?? null);
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const resizeStart = useRef<{ x: number; width: number } | null>(null);
  const detailsRef = useRef<HTMLElement>(null);
  const detailsToggleRef = useRef<HTMLButtonElement>(null);
  const focusDetailsToggle = useRef(false);
  const [copyStatus, setCopyStatus] = useState<I18nKey | ''>('');
  const [favorites, setFavorites] = useState(() =>
    props.documentKey && text ? (props.stateCache?.getFavorites(props.documentKey) ?? []) : []
  );
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [favoriteStatus, setFavoriteStatus] = useState<I18nKey | ''>('');
  const favoriteRequest = useRef(0);
  const [matches, setMatches] = useState<TreeSearchMatch[]>([]);
  const [searchScope, setSearchScope] = useState<TreeSearchScope | 'path'>('all');
  const [pathInput, setPathInput] = useState('');
  const pathInputRef = useRef<HTMLInputElement>(null);
  const [pathStatus, setPathStatus] = useState<I18nKey | ''>('');
  const [showResults, setShowResults] = useState(true);
  const pathRequest = useRef(0);
  const [matchIndex, setMatchIndex] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const nextOffset = useRef<TreeSearchCursor>({ offset: 0, local: 0 });
  const searchId = useRef(0);
  const copyId = useRef(0);
  const worker = useRef<Worker | null>(null);
  const onSelectRef = useRef(props.onSelect);
  useLayoutEffect(() => {
    onSelectRef.current = props.onSelect;
  }, [props.onSelect]);
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollTop, viewportHeight, viewportWidth, queueScrollTopUpdate } = useLargeJsonViewport({ containerRef });
  const { contextMenu, setContextMenu, closeContextMenu } = useLargeJsonContextMenu({ searchTerm });

  const savedState = useRef<JsonTreeViewState | null>(null);
  useLayoutEffect(() => {
    if (index)
      savedState.current = {
        fold,
        selected,
        scrollTop,
        scrollLeft: containerRef.current?.scrollLeft ?? 0,
        atBottom: false,
        contentWidth,
        detailsOpen,
        detailsWidth,
      };
  }, [index, fold, selected, scrollTop, contentWidth, detailsOpen, detailsWidth]);
  useLayoutEffect(() => {
    const element = containerRef.current;
    return () => {
      const state = savedState.current;
      if (state && props.documentKey && props.stateCache && element)
        props.stateCache.set(props.documentKey, {
          ...state,
          scrollTop: element.scrollTop,
          scrollLeft: element.scrollLeft,
          atBottom:
            element.scrollHeight > element.clientHeight &&
            element.scrollHeight - element.clientHeight - element.scrollTop < 3,
        });
    };
  }, [props.documentKey, props.stateCache]);

  useLayoutEffect(() => {
    const element = workspaceRef.current;
    if (!element) return;
    const syncWidth = () => setWorkspaceWidth(element.clientWidth);
    syncWidth();
    const observer = new ResizeObserver(syncWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!text) return;
    let current: Worker;
    try {
      current = new Worker(new URL('../workers/jsonTree.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      setError(true);
      return;
    }
    worker.current = current;
    const applyIndex = async (next: JsonTreeIndex) => {
      if (props.documentKey) props.stateCache?.setIndex(props.documentKey, next);
      const mutation = props.documentKey
        ? props.stateCache?.getMutation(props.documentKey, props.rawRevision ?? -1)
        : undefined;
      if (mutation) {
        const restored = await restoreTreeMutation(text, next, mutation, () => worker.current !== current);
        if (worker.current !== current) return;
        if (props.documentKey) props.stateCache?.clearMutation(props.documentKey);
        if (restored) {
          const exceptions = new Set(restored.fold.exceptions);
          for (
            let parent = readTreeNode(next, restored.id).parent;
            parent;
            parent = readTreeNode(next, parent).parent
          ) {
            if (!isTreeNodeExpanded(restored.fold, parent)) {
              if (exceptions.has(parent)) exceptions.delete(parent);
              else exceptions.add(parent);
            }
          }
          setFold({ ...restored.fold, exceptions });
          setSelected(restored.id);
          if (mutation.detailsOpen !== undefined) setDetailsOpen(mutation.detailsOpen);
          if (mutation.detailsWidth !== undefined) setDetailsWidth(mutation.detailsWidth);
          setPendingReveal(restored.id);
          const node = readTreeNode(next, restored.id);
          onSelectRef.current(node.value, node.end, treeNodePath(text, next, node.id));
        }
      }
      if (worker.current === current) setIndex(next);
    };
    current.onmessage = (event: MessageEvent<BuildResponse | SearchResponse | CopyResponse>) => {
      if (worker.current !== current) return;
      const result = event.data;
      if (result.type === 'built') void applyIndex(result.index);
      else if (result.type === 'error') setError(true);
      else if (result.type === 'copy-result' || result.type === 'copy-error') {
        if (result.requestId !== copyId.current) return;
        if (result.type === 'copy-error') setCopyStatus('tree.copyFailed');
        else
          void writeTextToClipboard(result.value)
            .then(() => {
              if (worker.current === current) setCopyStatus('compare.copied');
            })
            .catch(() => {
              if (worker.current === current) setCopyStatus('tree.copyFailed');
            });
      } else if (result.requestId === searchId.current) {
        setMatches((previous) => [...previous, ...result.matches]);
        nextOffset.current = result.next;
        setHasMore(result.hasMore);
        setLoadingSearch(false);
      }
    };
    current.onerror = (event) => {
      event.preventDefault();
      setError(true);
      setLoadingSearch(false);
    };
    current.onmessageerror = () => setError(true);
    if (cachedIndex) {
      current.postMessage({ type: 'attach', text } satisfies TreeWorkerRequest);
      setIndexSource('cache');
      void applyIndex(cachedIndex);
    } else current.postMessage({ type: 'build', text } satisfies TreeWorkerRequest);
    return () => {
      worker.current = null;
      favoriteRequest.current++;
      current.terminate();
    };
  }, [text, cachedIndex, props.documentKey, props.rawRevision, props.stateCache]);

  const sendSearch = (query: string, cursor: TreeSearchCursor) => {
    worker.current?.postMessage({
      type: 'search',
      requestId: ++searchId.current,
      query,
      options: searchOptions,
      start: cursor.offset,
      localStart: cursor.local,
      scope: searchScope === 'path' ? 'all' : searchScope,
    } satisfies TreeWorkerRequest);
  };

  useEffect(() => {
    setMatches([]);
    setMatchIndex(0);
    setHasMore(false);
    nextOffset.current = { offset: 0, local: 0 };
    const query = props.isFindOpen && searchScope !== 'path' ? searchTerm : '';
    if (!index || !worker.current || error) return;
    const requestId = ++searchId.current;
    setLoadingSearch(Boolean(query));
    const timer = window.setTimeout(
      () => {
        worker.current?.postMessage({
          type: 'search',
          requestId,
          query,
          options: searchOptions,
          start: 0,
          localStart: 0,
          scope: searchScope === 'path' ? 'all' : searchScope,
        } satisfies TreeWorkerRequest);
      },
      query ? 120 : 0
    );
    return () => {
      window.clearTimeout(timer);
      searchId.current += 1;
    };
  }, [index, searchTerm, searchOptions, searchScope, props.isFindOpen, error]);

  const rows = useMemo(() => (index ? buildTreeVisibleIds(index, fold) : null), [index, fold]);
  const count = rows?.length ?? index?.count ?? 0;
  const logicalHeight = count * ROW_HEIGHT;
  const scrollHeight = Math.min(logicalHeight, MAX_SCROLL_HEIGHT);
  const height = viewportHeight || 360;
  const scale = Math.max(1, (logicalHeight - height) / Math.max(1, scrollHeight - height));
  const logicalTop = Math.min(scrollTop * scale, Math.max(0, logicalHeight - height));
  const first = Math.max(0, Math.floor(logicalTop / ROW_HEIGHT) - 6);
  const last = Math.min(count, Math.ceil((logicalTop + height) / ROW_HEIGHT) + 6);
  const selectedRow = selected === null ? -1 : findTreeVisibleRow(rows, selected);
  const idAt = (row: number) => (rows ? rows[row] : row + 1);

  // The windowed rows can have very different natural widths. Keep the widest
  // measured row for this revision so the horizontal scrollbar never jumps
  // backwards just because a long value scrolls out of the vertical viewport.
  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!index || !element) return;
    let width = 0;
    for (const row of element.querySelectorAll<HTMLElement>('.json-tree-row')) width = Math.max(width, row.scrollWidth);
    if (width > contentWidth) setContentWidth(width);
    if (restoreScroll.current) {
      const { top, left, bottom } = restoreScroll.current;
      element.scrollTop = bottom ? element.scrollHeight : top;
      element.scrollLeft = left;
      queueScrollTopUpdate(element.scrollTop);
      restoreScroll.current = null;
    }
  }, [index, first, last, fold, viewportWidth, contentWidth, queueScrollTopUpdate]);

  const reveal = useCallback(
    (offset: number) => {
      if (!index) return;
      const id = findTreeNodeAtOffset(index, offset);
      setFold((state) => {
        const exceptions = new Set(state.exceptions);
        let parent = readTreeNode(index, id).parent;
        while (parent) {
          if (!isTreeNodeExpanded(state, parent)) {
            if (exceptions.has(parent)) exceptions.delete(parent);
            else exceptions.add(parent);
          }
          parent = readTreeNode(index, parent).parent;
        }
        return { ...state, exceptions };
      });
      setSelected(id);
      setPart(0);
      setFullValueNode(null);
      setCopyStatus('');
      setPendingReveal(id);
      const node = readTreeNode(index, id);
      onSelectRef.current(node.value, node.end, treeNodePath(text, index, id));
    },
    [index, text]
  );

  useEffect(() => {
    const navigation = props.navigation;
    if (!index || navigation?.mode !== 'tree' || navigation.documentKey !== props.documentKey) return;
    reveal(navigation.start);
    props.onNavigationConsumed?.();
  }, [index, props.navigation, props.documentKey, props.onNavigationConsumed, reveal]);

  useEffect(() => {
    if (matches.length && props.isFindOpen && searchScope !== 'path') reveal(matches[matchIndex].offset);
  }, [matches, matchIndex, reveal, props.isFindOpen, searchScope]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: invalidate pending path requests when their input or document changes.
  useEffect(() => {
    pathRequest.current++;
    setPathStatus('');
    return () => {
      pathRequest.current++;
    };
  }, [index, props.isFindOpen, searchScope, pathInput]);
  useEffect(() => {
    if (props.isFindOpen && searchScope === 'path') pathInputRef.current?.focus();
  }, [props.isFindOpen, searchScope]);

  const locatePath = async () => {
    if (!index) return;
    const path = parseExactJsonPath(pathInput);
    const request = ++pathRequest.current;
    if (!path) {
      setPathStatus('tree.invalidPath');
      return;
    }
    setPathStatus('tree.locatingPath');
    const result = await resolveTreePath(text, index, path, () => pathRequest.current !== request);
    if (pathRequest.current !== request || result.status === 'cancelled') return;
    if (result.status === 'found') {
      if (containerRef.current) containerRef.current.scrollLeft = 0;
      reveal(readTreeNode(index, result.id).value);
      setPathStatus('tree.pathFound');
    } else setPathStatus(result.status === 'ambiguous' ? 'tree.ambiguousPath' : 'tree.pathMissing');
  };
  const matchesByNode = useMemo(() => {
    const result = new Map<number, { key: TreeSearchMatch[]; value: TreeSearchMatch[] }>();
    if (!index || !props.isFindOpen || searchScope === 'path') return result;
    for (const match of matches) {
      const id = findTreeNodeAtOffset(index, match.offset);
      let entry = result.get(id);
      if (!entry) {
        entry = { key: [], value: [] };
        result.set(id, entry);
      }
      entry[match.field].push(match);
    }
    return result;
  }, [index, matches, props.isFindOpen, searchScope]);

  const resultPage = Math.floor(matchIndex / RESULT_PAGE_SIZE);
  const resultListRef = useRef<HTMLDivElement>(null);
  const resultItems = useMemo(() => {
    if (!index || !props.isFindOpen || !showResults || searchScope === 'path') return [];
    const start = resultPage * RESULT_PAGE_SIZE;
    const paths = new Map<number, string>();
    return matches.slice(start, start + RESULT_PAGE_SIZE).map((match, position) => {
      const node = readTreeNode(index, findTreeNodeAtOffset(index, match.offset));
      let path = paths.get(node.id);
      if (path === undefined) {
        path = formatJsonPath(treeNodePath(text, index, node.id));
        path = path.length > 240 ? `…${path.slice(-239)}` : path;
        paths.set(node.id, path);
      }
      const excerptStart = Math.max(0, match.start - 24);
      const excerptEnd = Math.min(match.end + 48, excerptStart + 120);
      const excerpt =
        match.field === 'key'
          ? String(treeNodeKey(text, node) ?? '').slice(excerptStart, excerptEnd)
          : text.slice(node.value + excerptStart, Math.min(node.end, node.value + excerptEnd));
      return {
        index: start + position,
        path,
        detail: `${match.field === 'key' ? 'Key' : 'Value'}: ${excerptStart ? '…' : ''}${excerpt}`,
      };
    });
  }, [index, matches, resultPage, text, props.isFindOpen, searchScope, showResults]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the rendered list changes when the active match or result page changes.
  useLayoutEffect(() => {
    const list = resultListRef.current;
    const active = list?.querySelector<HTMLElement>('.json-tree-result.active');
    if (!list || !active) return;
    const bounds = list.getBoundingClientRect();
    const row = active.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [resultItems, matchIndex]);

  useLayoutEffect(() => {
    if (pendingReveal === null || !containerRef.current) return;
    const row = findTreeVisibleRow(rows, pendingReveal);
    if (row < 0) return;
    const top = Math.max(0, (row * ROW_HEIGHT - height / 2 + ROW_HEIGHT / 2) / scale);
    containerRef.current.scrollTop = top;
    queueScrollTopUpdate(containerRef.current.scrollTop);
    setPendingReveal(null);
  }, [pendingReveal, rows, scale, height, queueScrollTopUpdate]);

  useLayoutEffect(() => {
    if (!props.isFindOpen || !matches.length || searchScope === 'path') return;
    const container = containerRef.current;
    const mark = container?.querySelector<HTMLElement>('.json-tree-match.active');
    if (!container || !mark) return;
    const bounds = container.getBoundingClientRect();
    const target = mark.getBoundingClientRect();
    if (target.left < bounds.left || target.right > bounds.left + container.clientWidth) {
      container.scrollLeft += target.left - bounds.left - 30;
    }
  }, [first, last, matches, matchIndex, props.isFindOpen, contentWidth, searchScope]);

  const changeFold = (all: boolean) => {
    setFold({ expandedByDefault: all, exceptions: new Set() });
    setSelected(null);
    setFullValueNode(null);
    if (containerRef.current) containerRef.current.scrollTop = 0;
    queueScrollTopUpdate(0);
  };
  useImperativeHandle(ref, () => ({
    foldAll: () => changeFold(false),
    unfoldAll: () => changeFold(true),
    focus: () => containerRef.current?.focus(),
    revealOffset: reveal,
    getSelectedOffset: () => {
      if (!index || selected === null) return null;
      const node = readTreeNode(index, selected);
      return { start: node.value, end: node.end, path: treeNodePath(text, index, selected) };
    },
    prepareMutation: (mutation, rawRevision) => {
      if (!index || !props.documentKey || !props.stateCache || selected === null) return;
      if (props.rawRevision !== undefined && props.rawRevision + 1 !== rawRevision) return;
      const node = readTreeNode(index, selected);
      if (formatJsonPath(treeNodePath(text, index, node.id)) !== formatJsonPath(mutation.path)) return;
      props.stateCache.prepareMutation({
        mutation,
        rawRevision,
        sourceKey: props.documentKey,
        oldId: node.id,
        oldNext: node.next,
        oldCount: index.count,
        fold,
        detailsOpen,
        detailsWidth,
      });
    },
  }));

  const toggle = (id: number) => {
    if (!index) return;
    setFold((state) => {
      const exceptions = new Set(state.exceptions);
      if (exceptions.has(id)) exceptions.delete(id);
      else exceptions.add(id);
      return { ...state, exceptions };
    });
    if (selected !== null && selected > id && selected < readTreeNode(index, id).next && isTreeNodeExpanded(fold, id)) {
      setSelected(id);
      setPart(0);
      setFullValueNode(null);
    }
  };

  const select = (id: number) => {
    if (!index) return;
    const node = readTreeNode(index, id);
    setSelected(id);
    setPart(0);
    setFullValueNode(null);
    setCopyStatus('');
    props.onSelect(node.value, node.end, treeNodePath(text, index, id));
  };

  const changeSubtree = (id: number, expanded: boolean) => {
    if (!index) return;
    setFold((state) => setTreeSubtreeExpanded(index, state, id, expanded));
    select(id);
    if (containerRef.current) containerRef.current.scrollLeft = 0;
    setPendingReveal(id);
  };

  const copyNode = async (id: number, mode: 'key' | 'path' | 'value' | 'compact' | 'formatted') => {
    if (!index) return;
    const node = readTreeNode(index, id);
    try {
      if (mode === 'compact' || mode === 'formatted' || mode === 'value') {
        if (!worker.current) throw new Error('Tree worker unavailable');
        worker.current.postMessage({
          type: 'copy',
          requestId: ++copyId.current,
          start: node.value,
          end: node.end,
          mode,
        } satisfies TreeWorkerRequest);
        return;
      }
      const value =
        mode === 'path' ? formatJsonPath(treeNodePath(text, index, id)) : String(treeNodeKey(text, node) ?? '$');
      await writeTextToClipboard(value);
      setCopyStatus('compare.copied');
    } catch {
      setCopyStatus('tree.copyFailed');
    }
  };

  const selectedNode = index && selected !== null ? readTreeNode(index, selected) : null;
  const selectedKey = selectedNode ? treeNodeKey(text, selectedNode) : null;
  const selectedPath = useMemo(
    () => (index && selected !== null ? formatJsonPath(treeNodePath(text, index, selected)) : ''),
    [index, selected, text]
  );
  const pathCrumbs = useMemo(() => {
    if (!index || selected === null) return [];
    const ancestors: number[] = [];
    for (let id = selected; id; id = readTreeNode(index, id).parent) ancestors.push(id);
    ancestors.reverse();
    // Extremely deep documents still render a bounded number of controls.
    const visible = ancestors.length > 32 ? [ancestors[0], ...ancestors.slice(-31)] : ancestors;
    return visible.map((id, position) => {
      const key = treeNodeKey(text, readTreeNode(index, id));
      return {
        id,
        label: key === null ? '$' : formatJsonPath([key]).slice(1),
        gap: position === 1 && visible.length !== ancestors.length,
      };
    });
  }, [index, selected, text]);
  const toggleFavorite = (path: string) => {
    if (!props.documentKey || !props.stateCache || !path) return;
    favoriteRequest.current++;
    setFavorites(props.stateCache.toggleFavorite(props.documentKey, path));
    setFavoriteStatus('');
  };
  const revealFavorite = async (value: string) => {
    if (!index) return;
    const path = parseExactJsonPath(value);
    if (!path) return;
    const request = ++favoriteRequest.current;
    setFavoriteStatus('tree.locatingPath');
    const result = await resolveTreePath(text, index, path, () => favoriteRequest.current !== request);
    if (favoriteRequest.current !== request || result.status === 'cancelled') return;
    if (result.status === 'found') {
      if (containerRef.current) containerRef.current.scrollLeft = 0;
      reveal(readTreeNode(index, result.id).value);
      setFavoriteStatus('');
      setFavoritesOpen(false);
    } else setFavoriteStatus(result.status === 'ambiguous' ? 'tree.ambiguousPath' : 'tree.pathMissing');
  };
  const selectedKind = selectedNode ? text[selectedNode.value] : '';
  const isSelectedContainer = selectedKind === '{' || selectedKind === '[';
  const selectedLength = selectedNode ? selectedNode.end - selectedNode.value : 0;
  const hasFullValue = Boolean(
    selectedNode && (isSelectedContainer ? selectedNode.children > 0 : selectedLength > 240)
  );
  const isFullValueOpen = selectedNode !== null && fullValueNode === selectedNode.id;
  const summary = selectedNode
    ? isSelectedContainer
      ? selectedNode.children
        ? t(selectedKind === '[' ? 'tree.arraySummary' : 'tree.objectSummary', { count: selectedNode.children })
        : selectedKind === '['
          ? '[]'
          : '{}'
      : text.slice(selectedNode.value, Math.min(selectedNode.end, selectedNode.value + 240)) +
        (selectedLength > 240 ? '…' : '')
    : '';
  const maxDetailsWidth = workspaceWidth ? Math.max(0, Math.min(560, workspaceWidth - 185)) : 560;
  const preferredDetailsWidth =
    detailsWidth ?? (workspaceWidth ? Math.max(170, Math.min(230, Math.round(workspaceWidth * 0.22))) : 230);
  const actualDetailsWidth = Math.min(maxDetailsWidth, preferredDetailsWidth);
  const clampDetailsWidth = (width: number) => Math.max(140, Math.min(maxDetailsWidth, Math.round(width)));
  const canShowDetails = !workspaceWidth || workspaceWidth >= 325;
  const showDetails = detailsOpen && canShowDetails;
  useLayoutEffect(() => {
    if (focusDetailsToggle.current) {
      focusDetailsToggle.current = false;
      detailsToggleRef.current?.focus({ preventScroll: true });
    }
  }, [showDetails]);
  const toggleDetails = (open: boolean) => {
    focusDetailsToggle.current = document.activeElement === detailsToggleRef.current;
    setDetailsOpen(open);
  };
  const moveMatch = (direction: number) => {
    if (matches.length) setMatchIndex((current) => (current + direction + matches.length) % matches.length);
  };

  return (
    <div
      className={`json-tree-view ${isDarkMode ? 'dark' : ''} ${props.isFindOpen ? 'tree-find-open' : ''}`}
      data-index-source={indexSource}
    >
      {props.isFindOpen && (
        <div className="json-tree-find">
          <div className="json-tree-search-scope" role="group" aria-label={t('tree.searchScope')}>
            {(['all', 'key', 'value', 'path'] as const).map((scope) => (
              <button
                key={scope}
                type="button"
                aria-pressed={searchScope === scope}
                onClick={() => setSearchScope(scope)}
              >
                {t(
                  scope === 'all'
                    ? 'tree.searchAll'
                    : scope === 'key'
                      ? 'tree.searchKey'
                      : scope === 'value'
                        ? 'tree.searchValue'
                        : 'tree.searchPath'
                )}
              </button>
            ))}
          </div>
          {searchScope === 'path' ? (
            <div
              className="json-tree-path-find"
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  props.onCloseFind();
                }
              }}
            >
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void locatePath();
                }}
              >
                <input
                  ref={pathInputRef}
                  aria-label="JSON Path"
                  placeholder="$.items[0].name"
                  value={pathInput}
                  onChange={(event) => setPathInput(event.target.value)}
                />
                <button type="submit" disabled={!index || pathStatus === 'tree.locatingPath'}>
                  {t('tree.locatePath')}
                </button>
                <button type="button" aria-label={t('search.close')} onClick={props.onCloseFind}>
                  ×
                </button>
              </form>
              <div className="json-tree-path-status" role="status">
                {t(pathStatus || 'tree.pathHint')}
              </div>
            </div>
          ) : (
            <PaneFindWidget
              value={searchTerm}
              currentIndex={matches.length ? matchIndex + 1 : 0}
              matchCount={matches.length}
              hasMore={hasMore}
              isLoadingMore={loadingSearch}
              isDarkMode={isDarkMode}
              placeholder={t('tree.search')}
              searchOptions={searchOptions}
              onChange={props.onSearchTermChange}
              onSearchOptionsChange={props.onSearchOptionsChange}
              onLoadMore={() => {
                if (!loadingSearch && hasMore) {
                  setLoadingSearch(true);
                  sendSearch(searchTerm, nextOffset.current);
                }
              }}
              onPrev={() => moveMatch(-1)}
              onNext={() => moveMatch(1)}
              onClose={props.onCloseFind}
              t={t}
            />
          )}
          {searchScope !== 'path' && matches.length > 0 && (
            <div className="json-tree-search-results">
              <div className="json-tree-results-header">
                <button type="button" aria-expanded={showResults} onClick={() => setShowResults(!showResults)}>
                  {showResults ? '▾' : '▸'} {t('search.results')}
                </button>
                {showResults && (
                  <>
                    <span>
                      {resultPage + 1}/{Math.ceil(matches.length / RESULT_PAGE_SIZE)}
                    </span>
                    <button
                      type="button"
                      aria-label={t('tree.previousResults')}
                      disabled={resultPage === 0}
                      onClick={() => setMatchIndex((resultPage - 1) * RESULT_PAGE_SIZE)}
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      aria-label={t('tree.nextResults')}
                      disabled={(resultPage + 1) * RESULT_PAGE_SIZE >= matches.length}
                      onClick={() => setMatchIndex((resultPage + 1) * RESULT_PAGE_SIZE)}
                    >
                      ›
                    </button>
                  </>
                )}
              </div>
              {showResults && (
                <div
                  className="json-tree-results-list"
                  key={resultPage}
                  ref={resultListRef}
                  aria-label={t('search.results')}
                >
                  {resultItems.map((item) => (
                    <button
                      key={item.index}
                      type="button"
                      aria-current={item.index === matchIndex ? 'true' : undefined}
                      className={`json-tree-result ${item.index === matchIndex ? 'active' : ''}`}
                      onClick={() => {
                        setMatchIndex(item.index);
                        if (item.index === matchIndex) reveal(matches[item.index].offset);
                      }}
                      title={`${item.path} · ${item.detail}`}
                    >
                      <span>
                        #{item.index + 1} {item.path}
                      </span>
                      <small>{item.detail}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {favorites.length > 0 && (
        <div className="json-tree-favorites">
          <button
            type="button"
            className="json-tree-favorites-trigger"
            aria-expanded={favoritesOpen}
            onClick={() => {
              favoriteRequest.current++;
              setFavoriteStatus('');
              setFavoritesOpen(!favoritesOpen);
            }}
          >
            <span aria-hidden="true">★</span> {t('tree.favorites')} ({favorites.length}){' '}
            <span aria-hidden="true">{favoritesOpen ? '▴' : '▾'}</span>
          </button>
          {favoritesOpen && (
            <div className="json-tree-favorites-list">
              {favorites.map((path) => (
                <div className="json-tree-favorite-row" key={path}>
                  <button type="button" title={path} onClick={() => void revealFavorite(path)}>
                    {path}
                  </button>
                  <button
                    type="button"
                    aria-label={`${t('tree.removeFavorite')}: ${path}`}
                    title={t('tree.removeFavorite')}
                    onClick={() => {
                      favoriteRequest.current++;
                      toggleFavorite(path);
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              {favoriteStatus && <p role="status">{t(favoriteStatus)}</p>}
            </div>
          )}
        </div>
      )}
      <div className="json-tree-workspace" ref={workspaceRef}>
        <div
          className="json-tree-list"
          ref={containerRef}
          role="tree"
          aria-label={t('tree.title')}
          aria-activedescendant={selectedRow >= first && selectedRow < last ? `json-tree-node-${selected}` : undefined}
          aria-busy={!index && Boolean(text) && !error}
          tabIndex={0}
          onScroll={(event) => queueScrollTopUpdate(event.currentTarget.scrollTop)}
          onKeyDown={(event) => {
            if (
              !index ||
              !count ||
              !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' '].includes(event.key)
            )
              return;
            if (event.target !== event.currentTarget && event.target instanceof HTMLButtonElement) return;
            event.preventDefault();
            const current = selected ?? idAt(first);
            const node = readTreeNode(index, current);
            if (event.key === 'Enter' || event.key === ' ') {
              if (node.children) toggle(current);
              return;
            }
            if (event.key === 'ArrowRight' && node.children && !isTreeNodeExpanded(fold, current)) {
              toggle(current);
              return;
            }
            if (event.key === 'ArrowLeft' && node.children && isTreeNodeExpanded(fold, current)) {
              toggle(current);
              return;
            }
            let row = Math.max(0, findTreeVisibleRow(rows, current));
            if (event.key === 'ArrowDown') row = Math.min(count - 1, row + 1);
            else if (event.key === 'ArrowUp') row = Math.max(0, row - 1);
            else if (event.key === 'Home') row = 0;
            else if (event.key === 'End') row = count - 1;
            else if (event.key === 'ArrowLeft' && node.parent) row = findTreeVisibleRow(rows, node.parent);
            else if (event.key === 'ArrowRight' && node.children) row = Math.min(count - 1, row + 1);
            const id = idAt(Math.max(0, row));
            select(id);
            setPendingReveal(id);
          }}
        >
          {error ? (
            <div className="json-tree-message" role="alert">
              {t('tree.failed')}
            </div>
          ) : !index && text ? (
            <div className="json-tree-message" role="status">
              {t('tree.building')}
            </div>
          ) : null}
          {index && (
            <div
              className="json-tree-spacer"
              data-node-count={index.count}
              style={{ height: scrollHeight, minWidth: contentWidth || undefined }}
            >
              {Array.from({ length: Math.max(0, last - first) }, (_, number) => {
                const row = first + number;
                const node = readTreeNode(index, idAt(row));
                const key = treeNodeKey(text, node);
                const nodeMatches = matchesByNode.get(node.id);
                const activeMatch = matches[matchIndex];
                const code = text[node.value];
                const container = code === '{' || code === '[';
                const expanded = isTreeNodeExpanded(fold, node.id);
                const countLabel = container
                  ? t(code === '{' ? 'tree.fields' : 'tree.items', { count: node.children })
                  : '';
                const valueStart =
                  selected === node.id &&
                  activeMatch?.field === 'value' &&
                  activeMatch.offset === node.value &&
                  activeMatch.start >= PREVIEW_LENGTH
                    ? Math.max(0, activeMatch.start - 120)
                    : 0;
                const value = container
                  ? ''
                  : text.slice(node.value + valueStart, Math.min(node.value + valueStart + PREVIEW_LENGTH, node.end));
                const depth = Math.min(node.depth, MAX_INDENT_DEPTH);
                const { continuing, last: lastSibling } = treeBranchGuides(index, node.id, MAX_INDENT_DEPTH);
                const branchX = depth * INDENT_WIDTH + 9;
                const branchPath =
                  continuing.map((level) => `M${level * INDENT_WIDTH + 9} 0V${ROW_HEIGHT}`).join(' ') +
                  (depth
                    ? ` M${branchX} 0V${lastSibling ? ROW_HEIGHT / 2 : ROW_HEIGHT} M${branchX} ${ROW_HEIGHT / 2}H${branchX + 12}`
                    : '') +
                  (node.children && expanded && depth < MAX_INDENT_DEPTH
                    ? ` M${branchX + INDENT_WIDTH} ${ROW_HEIGHT / 2}V${ROW_HEIGHT}`
                    : '');
                const kind =
                  code === '{'
                    ? 'object'
                    : code === '['
                      ? 'array'
                      : code === '"'
                        ? 'string'
                        : code === 'n'
                          ? 'null'
                          : code === 't' || code === 'f'
                            ? 'boolean'
                            : 'number';
                return (
                  <div
                    key={node.id}
                    role="treeitem"
                    id={`json-tree-node-${node.id}`}
                    aria-level={node.depth + 1}
                    aria-selected={selected === node.id}
                    aria-expanded={node.children ? expanded : undefined}
                    aria-label={container ? `${key ?? 'JSON'} · ${countLabel}` : undefined}
                    data-tree-id={node.id}
                    data-node-kind={kind}
                    className={`json-tree-row ${selected === node.id ? 'selected' : ''}`}
                    style={{
                      top: scrollTop + row * ROW_HEIGHT - logicalTop,
                      paddingInlineStart: depth * INDENT_WIDTH,
                    }}
                    onClick={() => {
                      containerRef.current?.focus({ preventScroll: true });
                      select(node.id);
                    }}
                    onDoubleClick={() => {
                      if (node.children) toggle(node.id);
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      select(node.id);
                      const position = getViewportContextMenuPosition(event.clientX, event.clientY, 13);
                      setContextMenu({
                        ...position,
                        x: Math.max(8, Math.min(position.x, window.innerWidth - 288)),
                        offset: node.id,
                        foldLine: node.children ? node.id : null,
                        parentFoldLine: node.parent || null,
                      });
                    }}
                  >
                    <svg
                      className="json-tree-branches"
                      width={branchX + INDENT_WIDTH + 1}
                      height={ROW_HEIGHT}
                      aria-hidden="true"
                    >
                      <path d={branchPath} fill="none" stroke="currentColor" strokeDasharray="1 2" />
                    </svg>
                    {node.children ? (
                      <button
                        type="button"
                        className="json-tree-toggle"
                        aria-expanded={expanded}
                        aria-label={t(expanded ? 'context.collapseCurrentFold' : 'context.expandCurrentFold')}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggle(node.id);
                        }}
                      >
                        <span aria-hidden="true">{expanded ? '−' : '+'}</span>
                      </button>
                    ) : (
                      <span className="json-tree-leaf" />
                    )}
                    <span className="json-tree-node-label">
                      <svg
                        className={`json-tree-icon ${kind}`}
                        width="14"
                        height="14"
                        viewBox="0 0 14 14"
                        fill="none"
                        aria-hidden="true"
                      >
                        {kind === 'object' ? (
                          <>
                            <path
                              d="M7 1.2 12.4 4v6L7 12.8 1.6 10V4L7 1.2Z"
                              fill="currentColor"
                              fillOpacity=".17"
                              stroke="currentColor"
                            />
                            <path d="M1.6 4 7 7l5.4-3M7 7v5.8" stroke="currentColor" />
                          </>
                        ) : kind === 'array' ? (
                          <>
                            <path
                              d="M4.5 2H2v10h2.5M9.5 2H12v10H9.5"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="round"
                            />
                            <path d="M5.5 5h3M5.5 9h3" stroke="currentColor" strokeLinecap="round" />
                          </>
                        ) : (
                          <path
                            d="m7 2 4.5 5L7 12 2.5 7 7 2Z"
                            fill="currentColor"
                            fillOpacity=".25"
                            stroke="currentColor"
                          />
                        )}
                      </svg>
                      <span className="json-tree-key">
                        {key === null
                          ? 'JSON'
                          : typeof key === 'number'
                            ? `[${key}]`
                            : highlightTreeText(key || '""', nodeMatches?.key ?? [], activeMatch)}
                      </span>
                      {container ? (
                        <span className={`json-tree-count ${expanded ? 'expanded' : ''}`} title={countLabel}>
                          {!expanded || !node.children ? `(${node.children})` : ''}
                        </span>
                      ) : (
                        <>
                          <span className="json-tree-separator">:</span>
                          <span
                            className={`json-tree-value ${kind === 'string' ? 'large-json-token-string' : 'large-json-token-literal'}`}
                          >
                            {valueStart > 0 && '…'}
                            {highlightTreeText(value, nodeMatches?.value ?? [], activeMatch, valueStart)}
                            {node.end - node.value > valueStart + PREVIEW_LENGTH && '…'}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {showDetails ? (
          <>
            <div
              className="json-tree-detail-divider"
              role="separator"
              aria-orientation="vertical"
              aria-label={t('tree.resizeDetails')}
              aria-valuemin={140}
              aria-valuemax={maxDetailsWidth}
              aria-valuenow={actualDetailsWidth}
              tabIndex={0}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                resizeStart.current = {
                  x: event.clientX,
                  width: detailsRef.current?.offsetWidth || actualDetailsWidth,
                };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (resizeStart.current)
                  setDetailsWidth(clampDetailsWidth(resizeStart.current.width + resizeStart.current.x - event.clientX));
              }}
              onLostPointerCapture={() => {
                resizeStart.current = null;
              }}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                setDetailsWidth(clampDetailsWidth(actualDetailsWidth + (event.key === 'ArrowLeft' ? 20 : -20)));
              }}
            />
            <section
              ref={detailsRef}
              className="json-tree-details"
              aria-label={t('tree.details')}
              style={{ width: actualDetailsWidth }}
            >
              <div className="json-tree-detail-header">
                <strong>{t('tree.details')}</strong>
                <button
                  ref={detailsToggleRef}
                  type="button"
                  onClick={() => toggleDetails(false)}
                  aria-expanded={true}
                  aria-label={t('tree.hideDetails')}
                  title={t('tree.hideDetails')}
                >
                  ×
                </button>
              </div>
              <table className="json-tree-detail-table">
                <colgroup>
                  <col className="json-tree-detail-key-column" />
                  <col />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Key</th>
                    <th scope="col">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedNode && (
                    <tr>
                      <td>
                        <code>
                          {selectedKey === null
                            ? '$'
                            : typeof selectedKey === 'number'
                              ? `[${selectedKey}]`
                              : selectedKey || '""'}
                        </code>
                      </td>
                      <td>
                        <pre
                          className={
                            isSelectedContainer && selectedNode.children ? 'json-tree-value-summary' : undefined
                          }
                          tabIndex={0}
                        >
                          {summary}
                        </pre>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {selectedNode && index ? (
                <div className="json-tree-detail-content">
                  {hasFullValue && (
                    <div className="json-tree-full-value-actions">
                      <button
                        type="button"
                        className="json-tree-full-value-trigger"
                        aria-expanded={isFullValueOpen}
                        onClick={() => {
                          setFullValueNode(isFullValueOpen ? null : selectedNode.id);
                          setPart(0);
                        }}
                      >
                        {t(isFullValueOpen ? 'tree.hideFullValue' : 'tree.showFullValue')}
                      </button>
                    </div>
                  )}
                  {isFullValueOpen && (
                    <div className="json-tree-full-value">
                      <pre tabIndex={0} aria-label={t('tree.fullValue')}>
                        {text.slice(
                          selectedNode.value + part,
                          Math.min(selectedNode.end, selectedNode.value + part + PREVIEW_LENGTH)
                        )}
                      </pre>
                      {selectedLength > PREVIEW_LENGTH && (
                        <div className="json-tree-detail-actions json-tree-full-value-pages">
                          <span>
                            {t('compare.valueRange', {
                              start: part + 1,
                              end: Math.min(part + PREVIEW_LENGTH, selectedNode.end - selectedNode.value),
                              total: selectedNode.end - selectedNode.value,
                            })}
                          </span>
                          <button
                            type="button"
                            disabled={!part}
                            onClick={() => setPart(Math.max(0, part - PREVIEW_LENGTH))}
                          >
                            {t('compare.previousPart')}
                          </button>
                          <button
                            type="button"
                            disabled={selectedNode.value + part + PREVIEW_LENGTH >= selectedNode.end}
                            onClick={() => setPart(part + PREVIEW_LENGTH)}
                          >
                            {t('compare.nextPart')}
                          </button>
                          <button
                            type="button"
                            disabled={part + PREVIEW_LENGTH >= selectedLength}
                            onClick={() => setPart(Math.floor((selectedLength - 1) / PREVIEW_LENGTH) * PREVIEW_LENGTH)}
                          >
                            {t('compare.lastPart')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="json-tree-detail-path">
                    <span>{t('pane.metaPath')}</span>
                    <code title={selectedPath} aria-label={selectedPath}>
                      {pathCrumbs.map((crumb) => (
                        <span key={crumb.id} className="json-tree-path-segment">
                          {crumb.gap && <span aria-hidden="true">…</span>}
                          {crumb.id === selected ? (
                            <span aria-current="location">{crumb.label}</span>
                          ) : (
                            <button
                              type="button"
                              title={t('tree.goToAncestor', { key: crumb.label })}
                              onClick={() => {
                                if (index) {
                                  if (containerRef.current) containerRef.current.scrollLeft = 0;
                                  reveal(readTreeNode(index, crumb.id).value);
                                }
                              }}
                            >
                              {crumb.label}
                            </button>
                          )}
                        </span>
                      ))}
                    </code>
                  </div>
                  <div className="json-tree-detail-actions">
                    <button type="button" onClick={() => void copyNode(selectedNode.id, 'key')}>
                      {t('context.copyKey')}
                    </button>
                    <button type="button" onClick={() => void copyNode(selectedNode.id, 'value')}>
                      {t(hasFullValue ? 'compare.copyValue' : 'context.copyValue')}
                    </button>
                    <button type="button" onClick={() => void copyNode(selectedNode.id, 'path')}>
                      {t('context.copyPath')}
                    </button>
                    {props.stateCache && props.documentKey && (
                      <button
                        type="button"
                        aria-pressed={favorites.includes(selectedPath)}
                        onClick={() => toggleFavorite(selectedPath)}
                      >
                        {t(favorites.includes(selectedPath) ? 'tree.removeFavorite' : 'tree.addFavorite')}
                      </button>
                    )}
                    <button type="button" onClick={() => props.onEditValue(selectedNode.value)}>
                      {t('context.editValue')}
                    </button>
                    <span role="status">{copyStatus ? t(copyStatus) : ''}</span>
                  </div>
                </div>
              ) : (
                <p className="json-tree-detail-empty">{t('tree.selectNode')}</p>
              )}
            </section>
          </>
        ) : (
          <button
            ref={detailsToggleRef}
            type="button"
            className="json-tree-details-open"
            onClick={() => toggleDetails(true)}
            disabled={!canShowDetails}
            aria-expanded={false}
            aria-label={t(canShowDetails ? 'tree.showDetails' : 'tree.detailsNeedSpace')}
            title={t(canShowDetails ? 'tree.showDetails' : 'tree.detailsNeedSpace')}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="currentColor" />
              <path
                d="M10.5 2.5v11M7.5 5.5 5 8l2.5 2.5"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{t('tree.details')}</span>
          </button>
        )}
      </div>
      {index && contextMenu && (
        <LargeJsonContextMenu
          contextMenu={contextMenu}
          isDarkMode={isDarkMode}
          isCollapsed={!isTreeNodeExpanded(fold, contextMenu.foldLine ?? 0)}
          isParentCollapsed={!isTreeNodeExpanded(fold, contextMenu.parentFoldLine ?? 0)}
          onClose={closeContextMenu}
          onToggleFold={toggle}
          onExpandSubtree={(id) => changeSubtree(id, true)}
          onCollapseSubtree={(id) => changeSubtree(id, false)}
          onCopyKey={(id) => copyNode(id, 'key')}
          onCopyPath={(id) => copyNode(id, 'path')}
          onCopyValue={(id) => copyNode(id, 'value')}
          onCopyCompactJson={(id) => copyNode(id, 'compact')}
          onCopyFormattedJson={(id) => copyNode(id, 'formatted')}
          onEditValue={(id) => props.onEditValue(readTreeNode(index, id).value)}
          onDeleteValue={(id) => props.onDeleteValue(readTreeNode(index, id).value)}
          onRenameKey={(id) => props.onRenameKey(readTreeNode(index, id).value)}
          onUnescapeValue={(id) => props.onUnescapeValue(readTreeNode(index, id).value)}
          t={t}
        />
      )}
    </div>
  );
});

export default JsonTreeView;
