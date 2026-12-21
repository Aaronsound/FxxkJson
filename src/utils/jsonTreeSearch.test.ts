// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_SEARCH_OPTIONS } from '../types/jsonTool';
import { searchJsonTree } from './jsonTreeSearch';

const start = { offset: 0, local: 0 };
describe('tree scoped search', () => {
  it('separates decoded keys and scalar values and ignores structural punctuation', async () => {
    const text = '{"na\\u006de":"NAME","list":[{"name":9007199254740993},"name"],"empty":false}';
    const keys = await searchJsonTree(text, 'name', DEFAULT_SEARCH_OPTIONS, 'key', start, 20);
    const values = await searchJsonTree(text, 'name', DEFAULT_SEARCH_OPTIONS, 'value', start, 20);
    expect(keys.matches.map((m) => [m.field, m.start, m.end])).toEqual([
      ['key', 0, 4],
      ['key', 0, 4],
    ]);
    expect(values.matches.map((m) => [m.field, m.start, m.end])).toEqual([
      ['value', 1, 5],
      ['value', 1, 5],
    ]);
    expect((await searchJsonTree(text, 'false', DEFAULT_SEARCH_OPTIONS, 'value', start, 20)).matches).toHaveLength(1);
    expect((await searchJsonTree(text, '{', DEFAULT_SEARCH_OPTIONS, 'all', start, 20)).matches).toHaveLength(0);
  });

  it('resumes in the same token without gaps or duplicates', async () => {
    const text = '{"key":"' + 'x '.repeat(5001) + '"}';
    let cursor = start;
    const offsets: number[] = [];
    for (let batch = 0; batch < 3; batch++) {
      const result = await searchJsonTree(
        text,
        'x',
        { ...DEFAULT_SEARCH_OPTIONS, wholeWord: true },
        'value',
        cursor,
        2000
      );
      offsets.push(...result.matches.map((match) => match.start));
      cursor = result.next;
      expect(result.hasMore).toBe(batch < 2);
    }
    expect(offsets).toEqual(Array.from({ length: 5001 }, (_, i) => 1 + i * 2));
  });

  it('honors regex, case, empty input and cancellation', async () => {
    const text = '{"key":"A123 a456"}';
    expect(
      (
        await searchJsonTree(
          text,
          'A\\d+',
          { ...DEFAULT_SEARCH_OPTIONS, useRegex: true, matchCase: true },
          'value',
          start,
          10
        )
      ).matches
    ).toHaveLength(1);
    expect(
      (await searchJsonTree(text, '(', { ...DEFAULT_SEARCH_OPTIONS, useRegex: true }, 'all', start, 10)).matches
    ).toEqual([]);
    expect((await searchJsonTree(text, '', DEFAULT_SEARCH_OPTIONS, 'all', start, 10)).matches).toEqual([]);
    expect((await searchJsonTree(text, 'key', DEFAULT_SEARCH_OPTIONS, 'all', start, 10, () => true)).matches).toEqual(
      []
    );
  });
});
