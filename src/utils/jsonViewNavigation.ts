/** A handoff is valid only for its exact formatted revision and target view. */
export interface JsonViewNavigation {
  documentKey: string;
  mode: 'text' | 'tree';
  start: number;
  end?: number;
  path?: import('../types/jsonTool').JsonEditPath;
}
