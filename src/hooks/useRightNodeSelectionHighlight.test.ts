import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { editor } from 'monaco-editor/esm/vs/editor/editor.api';
import { useRightNodeSelectionHighlight } from './useRightNodeSelectionHighlight';

vi.mock('monaco-editor/esm/vs/editor/editor.api', () => ({
  Range: class Range {
    constructor(
      public startLineNumber: number,
      public startColumn: number,
      public endLineNumber: number,
      public endColumn: number
    ) {}
  },
  editor: { TrackedRangeStickiness: { NeverGrowsWhenTypingAtEdges: 1 } },
}));

describe('right node selection highlight', () => {
  it('refreshes when Monaco mounts after the selection was set, and isolates decoration IDs', () => {
    const editorRef: { current: editor.IStandaloneCodeEditor | null } = { current: null };
    const createEditor = () => ({
      getModel: () => ({
        getValueLength: () => 100,
        getPositionAt: (offset: number) => ({ lineNumber: 1, column: offset + 1 }),
      }),
      deltaDecorations: vi.fn(() => ['decoration']),
    });
    const selection = { startOffset: 5, endOffset: 10, path: ['a'], pathText: '$.a', updatedAt: 1 };
    const { result, rerender } = renderHook(
      ({ isDisabled }) => useRightNodeSelectionHighlight({ editorRef, selection, isDisabled }),
      { initialProps: { isDisabled: false } }
    );
    const first = createEditor();
    editorRef.current = first as unknown as editor.IStandaloneCodeEditor;
    act(() => result.current());
    expect(first.deltaDecorations).toHaveBeenCalledWith(
      [],
      [expect.objectContaining({ range: expect.objectContaining({ startColumn: 6, endColumn: 11 }) })]
    );
    const second = createEditor();
    editorRef.current = second as unknown as editor.IStandaloneCodeEditor;
    act(() => result.current());
    expect(second.deltaDecorations).toHaveBeenCalledWith([], expect.any(Array));
    rerender({ isDisabled: true });
    expect(second.deltaDecorations).toHaveBeenLastCalledWith(['decoration'], []);
  });
});
