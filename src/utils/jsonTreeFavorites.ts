import type { JsonEditPath } from '../types/jsonTool';
import { formatJsonPath, parseExactJsonPath } from './jsonPath';
import type { TreeMutation } from './jsonTreeMutationState';

function hasPrefix(path: JsonEditPath, prefix: JsonEditPath) {
  return path.length >= prefix.length && prefix.every((segment, index) => segment === path[index]);
}

/** Favorites are exact paths. Known mutations can move a path, remove it, or
 * invalidate its descendants; never silently point a deleted slot at its next item. */
export function remapTreeFavorites(favorites: string[], mutation: TreeMutation): string[] {
  const next = new Set<string>();
  const target = mutation.path;
  const parent = target.slice(0, -1);
  const last = target.at(-1);
  for (const favorite of favorites) {
    const path = parseExactJsonPath(favorite);
    if (!path) continue;
    if (hasPrefix(path, target)) {
      if (mutation.kind === 'delete') continue;
      if (mutation.kind === 'rename') path[target.length - 1] = mutation.key;
      // A replaced object/array can contain unrelated children at the same
      // paths. Keep the edited node itself but discard descendant bookmarks.
      if (mutation.kind === 'replace' && path.length > target.length) continue;
    } else if (mutation.kind === 'delete' && typeof last === 'number' && hasPrefix(path, parent)) {
      const sibling = path[parent.length];
      if (typeof sibling === 'number' && sibling > last) path[parent.length] = sibling - 1;
    }
    next.add(formatJsonPath(path));
  }
  return [...next];
}
