// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { remapTreeFavorites } from './jsonTreeFavorites';

describe('remapTreeFavorites', () => {
  it('renames exact paths and descendants without touching similarly named keys', () => {
    expect(
      remapTreeFavorites(['$.a', '$.a[0].b', '$.ab', '$["a.b"]'], { kind: 'rename', path: ['a'], key: 'new.key' })
    ).toEqual(['$["new.key"]', '$["new.key"][0].b', '$.ab', '$["a.b"]']);
  });
  it('removes deleted paths and shifts subsequent array indexes only within their own array', () => {
    expect(
      remapTreeFavorites(['$.a[0]', '$.a[1].name', '$.a[2].name', '$.b[2]', '$.a', '$["a"]["1"]'], {
        kind: 'delete',
        path: ['a', 1],
      })
    ).toEqual(['$.a[0]', '$.a[1].name', '$.b[2]', '$.a', '$.a["1"]']);
  });
  it('invalidates descendants of replaced containers without removing the edited node', () => {
    expect(remapTreeFavorites(['$.a', '$.a.b', '$.a.b[0]', '$.b', '$'], { kind: 'replace', path: ['a'] })).toEqual([
      '$.a',
      '$.b',
      '$',
    ]);
  });
  it('removes object descendants without shifting numeric-looking object keys', () => {
    expect(remapTreeFavorites(['$["1"]', '$["1"].name', '$["2"]', '$'], { kind: 'delete', path: ['1'] })).toEqual([
      '$["2"]',
      '$',
    ]);
  });
});
