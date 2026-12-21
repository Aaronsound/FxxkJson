// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { formatJsonPath, parseExactJsonPath } from './jsonPath';

describe('jsonPath', () => {
  it('formats root and simple object paths', () => {
    expect(formatJsonPath([])).toBe('$');
    expect(formatJsonPath(['items', 2, 'requestId'])).toBe('$.items[2].requestId');
  });

  it('uses bracket notation for keys that cannot use dot notation', () => {
    expect(formatJsonPath(['foo-bar', '0', 'quote"key', 'path\\key'])).toBe(
      '$["foo-bar"]["0"]["quote\\"key"]["path\\\\key"]'
    );
  });

  it('round trips exact paths, including escaped and empty keys', () => {
    for (const path of [[], ['items', 2, 'requestId'], ['中文', 'a.b', '', '0', 'a\nb', '"\\', 0]]) {
      expect(parseExactJsonPath(formatJsonPath(path))).toEqual(path);
    }
    expect(parseExactJsonPath('  $.items[42]  ')).toEqual(['items', 42]);
  });

  it.each([
    '',
    'items[0]',
    '$..name',
    '$.*',
    '$[?(@.a)]',
    '$[-1]',
    '$[1.2]',
    '$[9007199254740992]',
    '$["\\q"]',
    '$.a extra',
    '$["a"',
  ])('rejects unsupported or malformed path %s', (path) => {
    expect(parseExactJsonPath(path)).toBeNull();
  });
});
