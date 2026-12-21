import type { JsonEditPath } from '../types/jsonTool';
import { type JsonTreeIndex, type TreeFoldState, readTreeNode } from './jsonTreeIndex';
import { resolveTreePath } from './jsonTreePath';

export type TreeMutation =
  | { kind: 'replace' | 'delete'; path: JsonEditPath }
  | { kind: 'rename'; path: JsonEditPath; key: string };

export interface TreeMutationSnapshot {
  mutation: TreeMutation;
  rawRevision: number;
  sourceKey: string;
  oldId: number;
  oldNext: number;
  oldCount: number;
  fold: TreeFoldState;
  detailsOpen?: boolean;
  detailsWidth?: number | null;
}

// Only a confirmed one-node mutation can remap preorder IDs. Never reuse old
// IDs across arbitrary document revisions (imports, whole-document edits).
export async function restoreTreeMutation(
  text: string,
  index: JsonTreeIndex,
  snapshot: TreeMutationSnapshot,
  cancelled: () => boolean
) {
  const { mutation, oldId, oldNext, oldCount, fold } = snapshot;
  const path = mutation.kind === 'delete' ? mutation.path.slice(0, -1) : [...mutation.path];
  if (mutation.kind === 'rename') path[path.length - 1] = mutation.key;
  const result = await resolveTreePath(text, index, path, cancelled);
  if (result.status !== 'found' || cancelled()) return null;
  if (mutation.kind === 'rename') {
    if (result.id !== oldId || index.count !== oldCount || readTreeNode(index, result.id).next !== oldNext) return null;
    return { fold, id: result.id };
  }
  const newNext = mutation.kind === 'delete' ? oldId : readTreeNode(index, result.id).next;
  const delta = newNext - oldNext;
  if (index.count !== oldCount + delta || (mutation.kind === 'replace' && result.id !== oldId)) return null;
  // Replacement preserves the edited node's own expansion state. Descendants
  // inside the replaced/deleted value are new nodes and use the default.
  const keepEnd = mutation.kind === 'delete' ? oldId : oldId + 1;
  const exceptions = new Set<number>();
  for (const id of fold.exceptions) {
    if (id < keepEnd) exceptions.add(id);
    else if (id >= oldNext) exceptions.add(id + delta);
  }
  const ranges: [number, number][] = [];
  for (const [start, end] of fold.ranges ?? []) {
    if (start < keepEnd) ranges.push([start, Math.min(end, keepEnd)]);
    if (end > oldNext) ranges.push([Math.max(start, oldNext) + delta, end + delta]);
  }
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && previous[1] >= range[0]) previous[1] = Math.max(previous[1], range[1]);
    else merged.push(range);
  }
  return { fold: { ...fold, exceptions, ranges: merged }, id: result.id };
}
