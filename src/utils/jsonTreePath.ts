import type { JsonEditPath } from '../types/jsonTool';
import { readTreeNode, treeNodeKey, type JsonTreeIndex } from './jsonTreeIndex';
import { yieldToEventLoop } from './searchTextCore';

export type TreePathResult = { status: 'found'; id: number } | { status: 'missing' | 'ambiguous' | 'cancelled' };

/** Walk only direct children using existing subtree boundaries. No second
 * parsed document or path index, and large sibling scans yield to the UI. */
export async function resolveTreePath(
  text: string,
  index: JsonTreeIndex,
  path: JsonEditPath,
  cancelled: () => boolean = () => false
): Promise<TreePathResult> {
  let id = 1;
  let iterations = 0;
  let lastYield = performance.now();
  for (const segment of path) {
    const node = readTreeNode(index, id);
    const kind = text[node.value];
    if (cancelled()) return { status: 'cancelled' };
    if ((kind === '[' ? typeof segment !== 'number' : kind !== '{' || typeof segment !== 'string') || !node.children)
      return { status: 'missing' };
    if (typeof segment === 'number' && (segment < 0 || segment >= node.children)) return { status: 'missing' };
    let found = 0;
    for (let child = id + 1; child < node.next; ) {
      if (++iterations % 1024 === 0 && performance.now() - lastYield >= 8) {
        await yieldToEventLoop();
        if (cancelled()) return { status: 'cancelled' };
        lastYield = performance.now();
      }
      const record = readTreeNode(index, child);
      if ((kind === '[' ? record.ordinal : treeNodeKey(text, record)) === segment) {
        if (found) return { status: 'ambiguous' };
        found = child;
        if (kind === '[') break;
      }
      child = record.next;
    }
    if (!found) return { status: 'missing' };
    id = found;
  }
  return cancelled() ? { status: 'cancelled' } : { status: 'found', id };
}
