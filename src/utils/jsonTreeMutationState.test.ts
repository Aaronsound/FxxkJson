// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildJsonTreeIndex, buildTreeVisibleIds, readTreeNode, treeNodePath } from './jsonTreeIndex';
import { restoreTreeMutation, type TreeMutationSnapshot } from './jsonTreeMutationState';

const snapshot = (text: string, id: number, mutation: TreeMutationSnapshot['mutation']): TreeMutationSnapshot => {
  const index = buildJsonTreeIndex(text);
  return {
    mutation,
    oldId: id,
    oldNext: readTreeNode(index, id).next,
    oldCount: index.count,
    rawRevision: 2,
    sourceKey: 'tab:1',
    fold: { expandedByDefault: false, exceptions: new Set([1, 2, 4]) },
  };
};

describe('restoreTreeMutation', () => {
  it('keeps unaffected expanded siblings when replacement adds nodes', async () => {
    const old = '{"a":{"v":1},"b":{"q":2}}';
    const text = '{"a":{"v":[1,2,3]},"b":{"q":2}}';
    const index = buildJsonTreeIndex(text);
    const restored = await restoreTreeMutation(
      text,
      index,
      snapshot(old, 3, { kind: 'replace', path: ['a', 'v'] }),
      () => false
    );
    expect(restored?.id).toBe(3);
    expect([...restored!.fold.exceptions]).toEqual([1, 2, 7]);
    expect([...buildTreeVisibleIds(index, restored!.fold)!]).toEqual([1, 2, 3, 7, 8]);
  });

  it('returns to the parent of a deleted array element and shifts remaining node IDs', async () => {
    const old = '{"a":[{"x":1},{"x":2}],"b":{"q":2}}';
    const text = '{"a":[{"x":2}],"b":{"q":2}}';
    const index = buildJsonTreeIndex(text);
    const mutation = snapshot(old, 3, { kind: 'delete', path: ['a', 0] });
    mutation.fold = { expandedByDefault: false, exceptions: new Set([1, 2, 3, 5, 7]), ranges: [[3, 7]] };
    const restored = await restoreTreeMutation(text, index, mutation, () => false);
    expect(restored?.id).toBe(2);
    expect([...restored!.fold.exceptions]).toEqual([1, 2, 3, 5]);
    expect(restored!.fold.ranges).toEqual([[3, 5]]);
  });

  it('uses the renamed path and rejects inconsistent counts or ambiguous keys', async () => {
    const old = '{"a":{"v":1},"b":{"q":2}}';
    const mutation = snapshot(old, 2, { kind: 'rename', path: ['a'], key: 'new' });
    const text = '{"new":{"v":1},"b":{"q":2}}';
    const index = buildJsonTreeIndex(text);
    const restored = await restoreTreeMutation(text, index, mutation, () => false);
    expect(treeNodePath(text, index, restored!.id)).toEqual(['new']);
    expect(restored!.fold).toBe(mutation.fold);
    for (const invalid of ['{"new":1}', '{"new":{"v":1},"new":2}']) {
      expect(await restoreTreeMutation(invalid, buildJsonTreeIndex(invalid), mutation, () => false)).toBeNull();
    }
    expect(await restoreTreeMutation(text, index, mutation, () => true)).toBeNull();
  });
});
