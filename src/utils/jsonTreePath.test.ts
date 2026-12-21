// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildJsonTreeIndex, treeNodePath } from './jsonTreeIndex';
import { resolveTreePath } from './jsonTreePath';

describe('resolveTreePath', () => {
  it('finds exact paths without converting numeric literals or conflating object keys with array indexes', async () => {
    const text = '{"a.b":[{"0":9007199254740993},{"":"x"}],"a":null}';
    const index = buildJsonTreeIndex(text);
    for (const path of [[], ['a.b', 0, '0'], ['a.b', 1, ''], ['a']]) {
      const result = await resolveTreePath(text, index, path);
      expect(result.status).toBe('found');
      if (result.status === 'found') expect(treeNodePath(text, index, result.id)).toEqual(path);
    }
    for (const path of [['a.b', '0'], ['a.b', 2], ['a.b', 0, 0], ['a', 'x'], ['missing']]) {
      expect(await resolveTreePath(text, index, path)).toEqual({ status: 'missing' });
    }
  });

  it('reports duplicate keys rather than jumping to an arbitrary occurrence', async () => {
    const text = '{"a":{"b":1},"\\u0061":{"b":2}}';
    expect(await resolveTreePath(text, buildJsonTreeIndex(text), ['a', 'b'])).toEqual({ status: 'ambiguous' });
  });

  it('locates the last item of a broad array and honours cancellation', async () => {
    const text = `[${Array(100000).fill('{"name":"x"}').join(',')}]`;
    const index = buildJsonTreeIndex(text);
    expect(await resolveTreePath(text, index, [99999, 'name'])).toEqual({ status: 'found', id: index.count });
    expect(await resolveTreePath(text, index, [99999, 'name'], () => true)).toEqual({ status: 'cancelled' });
  });
});
