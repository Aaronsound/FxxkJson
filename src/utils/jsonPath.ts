import type { JsonEditPath } from '../types/jsonTool';

const IDENTIFIER_KEY_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function formatJsonPath(path: JsonEditPath): string {
  if (path.length === 0) {
    return '$';
  }

  return path.reduce<string>((current, segment) => {
    if (typeof segment === 'number') {
      return `${current}[${segment}]`;
    }

    if (IDENTIFIER_KEY_PATTERN.test(segment)) {
      return `${current}.${segment}`;
    }

    return `${current}[${JSON.stringify(segment)}]`;
  }, '$');
}

/** Parse concrete paths produced by formatJsonPath, not JSONPath expressions. */
export function parseExactJsonPath(input: string): JsonEditPath | null {
  const text = input.trim();
  if (text[0] !== '$') return null;
  const path: JsonEditPath = [];
  const identifier = /[A-Za-z_$][A-Za-z0-9_$]*/y;
  // JSON.parse below also rejects unescaped control characters and bad escapes.
  const bracket = /\[(\d+|"(?:[^"\\]|\\.)*")\]/y;
  for (let offset = 1; offset < text.length; ) {
    if (text[offset] === '.') {
      identifier.lastIndex = offset + 1;
      const match = identifier.exec(text);
      if (!match) return null;
      path.push(match[0]);
      offset = identifier.lastIndex;
    } else {
      bracket.lastIndex = offset;
      const match = bracket.exec(text);
      if (!match) return null;
      if (match[1][0] === '"') {
        try {
          path.push(JSON.parse(match[1]) as string);
        } catch {
          return null;
        }
      } else {
        const index = Number(match[1]);
        if (!Number.isSafeInteger(index)) return null;
        path.push(index);
      }
      offset = bracket.lastIndex;
    }
  }
  return path;
}
