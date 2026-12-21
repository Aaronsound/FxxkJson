import { useCallback } from 'react';
import {
  getActualLineNumberFromVisibleSegments,
  getLargeJsonRowLayout,
  getLargeJsonRowTop,
  getLargeJsonVisibleIndexAtOffset,
  getLargeJsonContentHeight,
  getVisibleIndexFromVisibleSegments,
} from '../utils/largeJsonViewerRender';
import type { LargeJsonWrapLayout, VisibleSegment } from '../utils/largeJsonViewerRender';

const MAX_SCROLL_HEIGHT = 16_000_000;

interface UseLargeJsonVisibleWindowArgs {
  rowHeight: number;
  wrapLayout?: LargeJsonWrapLayout | null;
  scrollTop: number;
  viewportHeight: number;
  visibleLineCount: number;
  visibleSegments: VisibleSegment[];
  overscan: number;
}

export function useLargeJsonVisibleWindow({
  rowHeight,
  wrapLayout = null,
  scrollTop,
  viewportHeight,
  visibleLineCount,
  visibleSegments,
  overscan,
}: UseLargeJsonVisibleWindowArgs) {
  const logicalHeight = Math.max(
    rowHeight,
    wrapLayout ? getLargeJsonContentHeight(wrapLayout) : visibleLineCount * rowHeight
  );
  const contentHeight = Math.min(logicalHeight, MAX_SCROLL_HEIGHT);
  const scale = Math.max(1, (logicalHeight - viewportHeight) / Math.max(1, contentHeight - viewportHeight));
  const logicalTop = Math.min(scrollTop * scale, Math.max(0, logicalHeight - viewportHeight));
  const rowOffset = scale === 1 ? 0 : scrollTop - logicalTop;
  const getActualLineNumber = useCallback(
    (visibleIndex: number) => getActualLineNumberFromVisibleSegments(visibleSegments, visibleIndex),
    [visibleSegments]
  );

  const getVisibleIndexForActualLine = useCallback(
    (lineNumber: number) => getVisibleIndexFromVisibleSegments(visibleSegments, lineNumber),
    [visibleSegments]
  );

  const getRowTop = useCallback(
    (visibleIndex: number) => {
      if (wrapLayout) {
        return getLargeJsonRowTop(wrapLayout, visibleIndex) / scale;
      }
      return (Math.max(0, visibleIndex) * rowHeight) / scale;
    },
    [rowHeight, wrapLayout, scale]
  );

  const getRowStyle = useCallback(
    (visibleIndex: number) => {
      const layout = wrapLayout
        ? getLargeJsonRowLayout(wrapLayout, visibleIndex)
        : {
            height: rowHeight,
            top: Math.max(0, visibleIndex) * rowHeight,
          };
      if (!rowOffset) return layout;
      return { ...layout, top: layout.top + rowOffset };
    },
    [rowHeight, wrapLayout, rowOffset]
  );

  const startIndex = wrapLayout
    ? getLargeJsonVisibleIndexAtOffset(wrapLayout, logicalTop)
    : Math.floor(logicalTop / rowHeight);
  const endIndex = wrapLayout
    ? getLargeJsonVisibleIndexAtOffset(wrapLayout, logicalTop + viewportHeight)
    : Math.ceil((logicalTop + viewportHeight) / rowHeight);
  const startVisibleIndex = Math.max(0, startIndex - overscan);
  const endVisibleIndex = Math.min(Math.max(0, visibleLineCount - 1), endIndex + overscan);

  return {
    contentHeight,
    endVisibleIndex,
    getActualLineNumber,
    getRowStyle,
    getRowTop,
    getVisibleIndexForActualLine,
    startVisibleIndex,
  };
}
