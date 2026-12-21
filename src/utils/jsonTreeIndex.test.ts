// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildJsonTreeIndex,
  buildTreeVisibleIds,
  findTreeNodeAtOffset,
  findTreeVisibleRow,
  readTreeNode,
  treeBranchGuides,
  treeNodeKey,
  treeNodePath,
} from './jsonTreeIndex';

describe('JSON tree index', () => {
  it('continues branches only while their ancestor has more siblings', () => {
    const index = buildJsonTreeIndex('{"a":{"b":[{"c":1},{"d":2}]},"z":0}');
    expect(treeBranchGuides(index, 1)).toEqual({ continuing: [], last: true });
    expect(treeBranchGuides(index, 2)).toEqual({ continuing: [], last: false });
    expect(treeBranchGuides(index, 5)).toEqual({ continuing: [3, 1], last: true });
    expect(treeBranchGuides(index, 7)).toEqual({ continuing: [1], last: true });
    expect(treeBranchGuides(index, 8)).toEqual({ continuing: [], last: true });
  });
  it('keeps literal precision, duplicate members, escaped keys and array paths', () => {
    const text = '{"a":9007199254740993,"a":-0,"x:y":[{"中文\\\"":1e400},[],{}],"empty":null}';
    const index = buildJsonTreeIndex(text);
    const nodes = Array.from({ length: index.count }, (_, i) => readTreeNode(index, i + 1));
    expect(nodes[0].children).toBe(4);
    expect(nodes[0].end).toBe(text.length);
    expect(nodes.slice(1, 3).map((node) => treeNodeKey(text, node))).toEqual(['a', 'a']);
    expect(nodes.slice(1, 3).map((node) => text.slice(node.value, node.end))).toEqual(['9007199254740993', '-0']);
    const leaf = nodes.find((node) => text.slice(node.value, node.end) === '1e400')!;
    expect(treeNodePath(text, index, leaf.id)).toEqual(['x:y', 0, '中文"']);
    expect(findTreeNodeAtOffset(index, leaf.start + 1)).toBe(leaf.id);
    expect(findTreeNodeAtOffset(index, leaf.value + 2)).toBe(leaf.id);
    expect(nodes.filter((node) => node.children === 0).map((node) => text.slice(node.value, node.end))).toEqual([
      '9007199254740993',
      '-0',
      '1e400',
      '[]',
      '{}',
      'null',
    ]);
  });

  it('skips collapsed descendants, keeps array indexes, and supports all-expanded without allocating rows', () => {
    const text = '[{"a":[1,2]},{"b":3},4]';
    const index = buildJsonTreeIndex(text);
    const closed = buildTreeVisibleIds(index, { expandedByDefault: false, exceptions: new Set() });
    expect(Array.from(closed!)).toEqual([1]);
    const rootOnly = buildTreeVisibleIds(index, { expandedByDefault: false, exceptions: new Set([1]) });
    expect(Array.from(rootOnly!)).toEqual([1, 2, 6, 8]);
    expect(treeNodeKey(text, readTreeNode(index, 8))).toBe(2);
    expect(findTreeVisibleRow(rootOnly, 6)).toBe(2);
    expect(findTreeVisibleRow(rootOnly, 4)).toBe(-1);
    expect(buildTreeVisibleIds(index, { expandedByDefault: true, exceptions: new Set() })).toBeNull();
    expect(Array.from(buildTreeVisibleIds(index, { expandedByDefault: true, exceptions: new Set([2]) })!)).toEqual([
      1, 2, 6, 7, 8,
    ]);
  });

  it.each(['null', 'true', '"hello\\nworld"', '1e-400', '[]', '{}'])('shows a root literal %s', (text) => {
    const index = buildJsonTreeIndex(text);
    expect(index.count).toBe(1);
    expect(readTreeNode(index, 1).end).toBe(text.length);
    expect(treeNodePath(text, index, 1)).toEqual([]);
  });

  it('builds deep and broad trees iteratively', () => {
    const deep = buildJsonTreeIndex('['.repeat(5000) + '0' + ']'.repeat(5000));
    expect(deep.count).toBe(5001);
    expect(readTreeNode(deep, 5001).depth).toBe(5000);
    const wide = buildJsonTreeIndex(`[${Array(100000).fill('{"a":1}').join(',')}]`);
    const visible = buildTreeVisibleIds(wide, { expandedByDefault: false, exceptions: new Set([1]) });
    expect(visible?.length).toBe(100001);
    expect(readTreeNode(wide, visible!.at(-1)!).ordinal).toBe(99999);
    expect(wide.records.byteLength).toBe(wide.count * 32);
  });
});
