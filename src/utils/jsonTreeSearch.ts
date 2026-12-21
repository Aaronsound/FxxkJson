import type { JsonSearchOptions } from '../types/jsonTool';
import { jsonTokens } from './losslessJson';
import { getSearchMatcher, isWholeWordMatch, yieldToEventLoop } from './searchTextCore';

export type TreeSearchScope = 'all' | 'key' | 'value';
export interface TreeSearchMatch {
  offset: number;
  field: 'key' | 'value';
  start: number;
  end: number;
}
export interface TreeSearchCursor {
  offset: number;
  local: number;
}

/** Search individual displayed keys and scalar literals. Resume inside a long
 * token when a result batch ends, without rescanning the preceding document. */
export async function searchJsonTree(
  text: string,
  query: string,
  options: JsonSearchOptions,
  scope: TreeSearchScope,
  cursor: TreeSearchCursor,
  limit: number,
  cancelled: () => boolean = () => false
) {
  const matches: TreeSearchMatch[] = [];
  const matcher = getSearchMatcher(query, options);
  const done = () => ({ matches, hasMore: false, next: { offset: text.length, local: 0 } });
  if (!matcher || cancelled()) return done();
  let iterations = 0;
  let lastYield = performance.now();
  const shouldYield = () => {
    if (++iterations % 8192 !== 0 || performance.now() - lastYield < 16) return false;
    lastYield = performance.now();
    return true;
  };
  for (const token of jsonTokens(text, cursor.offset)) {
    if (shouldYield()) {
      await yieldToEventLoop();
      if (cancelled()) return done();
    }
    if (token.text.length === 1 && '{}[],:'.includes(token.text)) continue;
    let following = token.index + token.text.length;
    while (text.charCodeAt(following) <= 32) following++;
    const field = token.text[0] === '"' && text[following] === ':' ? 'key' : 'value';
    if (scope !== 'all' && scope !== field) continue;
    const displayed =
      field === 'key'
        ? token.text.includes('\\')
          ? (JSON.parse(token.text) as string)
          : token.text.slice(1, -1)
        : token.text;
    matcher.lastIndex = token.index === cursor.offset ? cursor.local : 0;
    let match: RegExpExecArray | null;
    while ((match = matcher.exec(displayed)) !== null) {
      if (shouldYield()) {
        await yieldToEventLoop();
        if (cancelled()) return done();
      }
      if (!match[0].length) {
        matcher.lastIndex++;
        continue;
      }
      const end = match.index + match[0].length;
      if (options.wholeWord && !isWholeWordMatch(displayed, match.index, end)) continue;
      if (matches.length >= limit) {
        return { matches, hasMore: true, next: { offset: token.index, local: match.index } };
      }
      matches.push({ offset: token.index, field, start: match.index, end });
    }
  }
  return done();
}
