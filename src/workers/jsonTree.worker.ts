import { buildJsonTreeIndex } from '../utils/jsonTreeIndex';
import { searchJsonTree, type TreeSearchScope } from '../utils/jsonTreeSearch';
import { SEARCH_BATCH_SIZE, type JsonSearchOptions } from '../types/jsonTool';
import { layoutJsonTokens } from '../utils/losslessJson';

export type TreeWorkerRequest =
  | { type: 'build'; text: string }
  | { type: 'attach'; text: string }
  | { type: 'copy'; requestId: number; start: number; end: number; mode: 'value' | 'compact' | 'formatted' }
  | {
      type: 'search';
      requestId: number;
      query: string;
      options: JsonSearchOptions;
      start: number;
      localStart: number;
      scope: TreeSearchScope;
    };

let text = '';
let latestSearch = 0;

self.onmessage = async (event: MessageEvent<TreeWorkerRequest>) => {
  const message = event.data;
  if (message.type === 'attach') {
    text = message.text;
    return;
  }
  if (message.type === 'build') {
    try {
      text = message.text;
      const index = buildJsonTreeIndex(text);
      self.postMessage({ type: 'built', index }, { transfer: [index.records.buffer] });
    } catch {
      self.postMessage({ type: 'error' });
    }
    return;
  }
  if (message.type === 'copy') {
    try {
      const literal = text.slice(message.start, message.end);
      const value =
        message.mode === 'value'
          ? literal[0] === '"'
            ? (JSON.parse(literal) as string)
            : literal
          : layoutJsonTokens(literal, message.mode === 'compact' ? '' : '  ');
      self.postMessage({ type: 'copy-result', requestId: message.requestId, value });
    } catch {
      self.postMessage({ type: 'copy-error', requestId: message.requestId });
    }
    return;
  }
  latestSearch = message.requestId;
  try {
    if (!message.query) return;
    const result = await searchJsonTree(
      text,
      message.query,
      message.options,
      message.scope,
      { offset: message.start, local: message.localStart },
      SEARCH_BATCH_SIZE,
      () => latestSearch !== message.requestId
    );
    if (latestSearch === message.requestId) {
      self.postMessage({
        type: 'search-result',
        requestId: message.requestId,
        matches: result.matches,
        hasMore: result.hasMore,
        next: result.next,
      });
    }
  } catch {
    if (latestSearch === message.requestId) {
      self.postMessage({
        type: 'search-result',
        requestId: message.requestId,
        matches: [],
        hasMore: false,
        next: { offset: 0, local: 0 },
      });
    }
  }
};
