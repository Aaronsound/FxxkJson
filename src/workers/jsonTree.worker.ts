import { buildJsonTreeIndex } from '../utils/jsonTreeIndex';
import { buildLineStarts, findTextSearchBatchAsync } from '../utils/searchText';
import { SEARCH_BATCH_SIZE, type JsonSearchOptions } from '../types/jsonTool';
import { layoutJsonTokens } from '../utils/losslessJson';

export type TreeWorkerRequest =
  | { type: 'build'; text: string }
  | { type: 'copy'; requestId: number; start: number; end: number; mode: 'value' | 'compact' | 'formatted' }
  | { type: 'search'; requestId: number; query: string; options: JsonSearchOptions; start: number };

let text = '';
let lineStarts: Uint32Array | null = null;
let latestSearch = 0;

self.onmessage = async (event: MessageEvent<TreeWorkerRequest>) => {
  const message = event.data;
  if (message.type === 'build') {
    try {
      text = message.text;
      lineStarts = null;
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
    lineStarts ??= buildLineStarts(text);
    const result = await findTextSearchBatchAsync(
      text,
      lineStarts,
      lineStarts.length,
      message.query,
      message.options,
      message.start,
      SEARCH_BATCH_SIZE,
      () => latestSearch !== message.requestId
    );
    if (!result.cancelled && latestSearch === message.requestId) {
      self.postMessage({
        type: 'search-result',
        requestId: message.requestId,
        offsets: result.matches.map((match) => match.start),
        hasMore: result.hasMore,
        next: result.nextStartOffset,
      });
    }
  } catch {
    if (latestSearch === message.requestId) {
      self.postMessage({ type: 'search-result', requestId: message.requestId, offsets: [], hasMore: false, next: 0 });
    }
  }
};
