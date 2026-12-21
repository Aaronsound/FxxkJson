import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLargeJsonVisibleWindow } from './useLargeJsonVisibleWindow';

describe('large formatted viewer scroll scaling', () => {
  it('keeps ordinary documents unscaled and preserves row height', () => {
    const { result } = renderHook(() =>
      useLargeJsonVisibleWindow({
        rowHeight: 18,
        scrollTop: 180,
        viewportHeight: 360,
        visibleLineCount: 1000,
        visibleSegments: [{ actualStart: 1, actualEnd: 1000, visibleStart: 0, visibleEnd: 999 }],
        overscan: 0,
      })
    );
    expect(result.current.contentHeight).toBe(18000);
    expect(result.current.getRowTop(15)).toBe(270);
    expect(result.current.getRowStyle(15)).toEqual({ top: 270, height: 18 });
  });

  it.each([false, true])('reaches the last rows past the browser height limit (wrap=%s)', (wrap) => {
    const count = 2_300_000;
    const height = 360;
    const scrollTop = 16_000_000 - height;
    const segments = [{ actualStart: 1, actualEnd: count, visibleStart: 0, visibleEnd: count - 1 }];
    const { result } = renderHook(() =>
      useLargeJsonVisibleWindow({
        rowHeight: 18,
        scrollTop,
        viewportHeight: height,
        visibleLineCount: count,
        visibleSegments: segments,
        overscan: 6,
        wrapLayout: wrap
          ? { lineHeight: 18, visibleLineCount: count, longRowIndexes: new Uint32Array([0, 500, count - 40]) }
          : null,
      })
    );
    expect(result.current.contentHeight).toBe(16_000_000);
    expect(result.current.endVisibleIndex).toBe(count - 1);
    expect(result.current.startVisibleIndex).toBeGreaterThan(count - 100);
    expect(result.current.getRowTop(count - 1)).toBeGreaterThan(scrollTop);
    const last = result.current.getRowStyle(count - 1);
    expect(last.top + last.height).toBeCloseTo(16_000_000, 3);
    expect(last.height).toBe(18);
  });
});
