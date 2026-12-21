import type { JsonEditPath } from '../types/jsonTool';
import { jsonTokens } from './losslessJson';

// Preorder records use UTF-16 offsets into the existing formatted text. No
// parsed JS values, per-node strings or object graph are retained.
const STRIDE = 8;
const enum Field {
  Start,
  Value,
  End,
  Parent,
  Next,
  Depth,
  Ordinal,
  Children,
}

export interface JsonTreeIndex {
  records: Uint32Array<ArrayBuffer>;
  count: number;
}

export function buildJsonTreeIndex(text: string): JsonTreeIndex {
  let records = new Uint32Array(1024 * STRIDE);
  let count = 0;
  const stack: number[] = [];
  let keyStart = -1;
  let expectsKey = false;

  for (const token of jsonTokens(text)) {
    const value = token.text;
    const parent = stack.at(-1) ?? 0;
    const parentBase = (parent - 1) * STRIDE;
    if (value === ':') continue;
    if (value === ',') {
      expectsKey = parent > 0 && text.charCodeAt(records[parentBase + Field.Value]) === 123;
      continue;
    }
    if (value === '}' || value === ']') {
      if (!parent || (value === '}' ? '{' : '[') !== text[records[parentBase + Field.Value]]) {
        throw new SyntaxError('Invalid JSON tree');
      }
      records[parentBase + Field.End] = token.index + 1;
      records[parentBase + Field.Next] = count + 1;
      stack.pop();
      expectsKey = false;
      continue;
    }
    if (expectsKey && value[0] === '"') {
      keyStart = token.index;
      expectsKey = false;
      continue;
    }
    if (!parent && count) throw new SyntaxError('Invalid JSON tree root');
    if (count * STRIDE === records.length) {
      const grown = new Uint32Array(records.length * 2);
      grown.set(records);
      records = grown;
    }
    const base = count * STRIDE;
    count += 1;
    records[base + Field.Start] = keyStart < 0 ? token.index : keyStart;
    records[base + Field.Value] = token.index;
    records[base + Field.End] = token.index + value.length;
    records[base + Field.Parent] = parent;
    records[base + Field.Next] = count + 1;
    records[base + Field.Depth] = stack.length;
    if (parent) records[base + Field.Ordinal] = records[parentBase + Field.Children]++;
    keyStart = -1;
    if (value === '{' || value === '[') {
      stack.push(count);
      expectsKey = value === '{';
    }
  }
  if (stack.length || !count) throw new SyntaxError('Incomplete JSON tree');
  return { records: records.slice(0, count * STRIDE), count };
}

export function readTreeNode(index: JsonTreeIndex, id: number) {
  const base = (id - 1) * STRIDE;
  const { records } = index;
  return {
    id,
    start: records[base + Field.Start],
    value: records[base + Field.Value],
    end: records[base + Field.End],
    parent: records[base + Field.Parent],
    next: records[base + Field.Next],
    depth: records[base + Field.Depth],
    ordinal: records[base + Field.Ordinal],
    children: records[base + Field.Children],
  };
}

export function treeNodeKey(text: string, node: ReturnType<typeof readTreeNode>): string | number | null {
  if (!node.parent) return null;
  if (node.start === node.value) return node.ordinal;
  const prefix = text.slice(node.start, node.value);
  return JSON.parse(prefix.slice(0, prefix.lastIndexOf(':'))) as string;
}

export function treeNodePath(text: string, index: JsonTreeIndex, id: number): JsonEditPath {
  const path: JsonEditPath = [];
  while (id > 1) {
    const node = readTreeNode(index, id);
    const key = treeNodeKey(text, node);
    if (key !== null) path.push(key);
    id = node.parent;
  }
  return path.reverse();
}

/** Draw continuation lines only for ancestors with a following sibling. */
export function treeBranchGuides(index: JsonTreeIndex, id: number, maxDepth = 80) {
  const node = readTreeNode(index, id);
  if (!node.parent) return { continuing: [] as number[], last: true };
  const parent = readTreeNode(index, node.parent);
  const last = node.next === parent.next;
  const continuing: number[] = [];
  let ancestor = parent;
  while (ancestor.parent) {
    const owner = readTreeNode(index, ancestor.parent);
    if (ancestor.depth < maxDepth && ancestor.next !== owner.next) continuing.push(ancestor.depth);
    ancestor = owner;
  }
  return { continuing, last };
}

export function findTreeNodeAtOffset(index: JsonTreeIndex, offset: number) {
  let low = 1;
  let high = index.count + 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (index.records[(mid - 1) * STRIDE + Field.Start] <= offset) low = mid + 1;
    else high = mid;
  }
  let id = Math.max(1, low - 1);
  while (id > 1 && index.records[(id - 1) * STRIDE + Field.End] <= offset) {
    id = index.records[(id - 1) * STRIDE + Field.Parent];
  }
  return id;
}

export interface TreeFoldState {
  expandedByDefault: boolean;
  exceptions: ReadonlySet<number>;
}

export function isTreeNodeExpanded(state: TreeFoldState, id: number) {
  return state.expandedByDefault !== state.exceptions.has(id);
}

// A fully expanded tree uses implicit row IDs. Otherwise only the visible IDs
// are stored; collapsed subtrees are skipped in constant time per container.
export function buildTreeVisibleIds(index: JsonTreeIndex, state: TreeFoldState): Uint32Array | null {
  if (state.expandedByDefault && !state.exceptions.size) return null;
  let rows = new Uint32Array(Math.min(index.count, 4096));
  let length = 0;
  for (let id = 1; id <= index.count; ) {
    if (length === rows.length) {
      const grown = new Uint32Array(Math.min(index.count, rows.length * 2));
      grown.set(rows);
      rows = grown;
    }
    rows[length++] = id;
    const next = index.records[(id - 1) * STRIDE + Field.Next];
    id = next > id + 1 && !isTreeNodeExpanded(state, id) ? next : id + 1;
  }
  return rows.subarray(0, length);
}

export function findTreeVisibleRow(rows: Uint32Array | null, id: number) {
  if (!rows) return id - 1;
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (rows[mid] < id) low = mid + 1;
    else high = mid;
  }
  return rows[low] === id ? low : -1;
}
