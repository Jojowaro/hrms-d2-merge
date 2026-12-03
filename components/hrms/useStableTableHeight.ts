"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type Options = {
  // Rows per page chosen in TablePagination.
  pageSize: number;
  // Rows shown on the current page (0 while empty).
  rowCount: number;
  // False while the data is loading, so skeleton rows are not measured.
  ready: boolean;
  // Row height to assume before any real row has been measured.
  fallbackRowHeight: number;
  // "table": rows are `tbody > tr`, plus the `thead` height.
  // "grid": items are the children of the element marked `data-stable-grid`
  // (a card grid, or a plain list, which counts as a one-column grid).
  mode?: "table" | "grid";
};

type Metrics = { row: number; header: number; columns: number; gap: number; fromFullPage: boolean };

// Keeps a paginated table (or card grid) as tall as a full page, so the last
// page with only a few rows, an empty result or a loading state does not make
// the table shrink and the content below jump up. The height is the header plus
// the average row height times the page size; the average comes from a full
// page whenever one has been shown, because that matches its real height.
//
// Returns a callback ref for the element that wraps the table. The minimum
// height is written straight onto that element after layout is measured.
export function useStableTableHeight({ pageSize, rowCount, ready, fallbackRowHeight, mode = "table" }: Options) {
  const node = useRef<HTMLDivElement | null>(null);
  // Bumped when the element mounts or unmounts, so the layout effect runs again.
  const [attachTick, setAttachTick] = useState(0);
  const metrics = useRef<Metrics | null>(null);
  const [resizeTick, setResizeTick] = useState(0);

  useEffect(() => {
    // Row heights and grid columns change with the window width: keep the old
    // numbers until a new full page has been measured, but allow re-measuring.
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (metrics.current) metrics.current = { ...metrics.current, fromFullPage: false };
        setResizeTick((tick) => tick + 1);
      });
    };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", onResize); };
  }, []);

  useLayoutEffect(() => {
    const root = node.current;
    if (!root) return;
    const isFullPage = rowCount >= pageSize;
    if (ready && rowCount > 0 && !(metrics.current?.fromFullPage && !isFullPage)) {
      const measured = measure(root, mode);
      if (measured) metrics.current = { ...measured, fromFullPage: isFullPage };
    }

    const current = metrics.current;
    const row = current?.row ?? fallbackRowHeight;
    let minHeight: number;
    if (mode === "grid") {
      const columns = current?.columns ?? 1;
      const gap = current?.gap ?? 12;
      const lines = Math.ceil(pageSize / columns);
      minHeight = lines * row + Math.max(0, lines - 1) * gap;
    } else {
      minHeight = (current?.header ?? 44) + row * pageSize;
    }
    root.style.minHeight = `${Math.round(minHeight)}px`;
  }, [attachTick, ready, rowCount, pageSize, fallbackRowHeight, mode, resizeTick]);

  return useCallback((element: HTMLDivElement | null) => {
    if (node.current === element) return;
    node.current = element;
    setAttachTick((tick) => tick + 1);
  }, []);
}

function measure(root: HTMLElement, mode: "table" | "grid"): Omit<Metrics, "fromFullPage"> | null {
  if (mode === "grid") {
    const grid = root.querySelector<HTMLElement>("[data-stable-grid]");
    if (!grid || !grid.children.length) return null;
    const style = getComputedStyle(grid);
    const columns = Math.max(1, style.gridTemplateColumns.split(" ").filter((part) => part && part !== "none").length);
    const gap = Number.parseFloat(style.rowGap) || 0;
    // Tallest card in each visual row, averaged over the rows.
    const lines: number[] = [];
    Array.from(grid.children).forEach((item, index) => {
      const line = Math.floor(index / columns);
      lines[line] = Math.max(lines[line] ?? 0, item.getBoundingClientRect().height);
    });
    return { row: lines.reduce((sum, height) => sum + height, 0) / lines.length, header: 0, columns, gap };
  }

  const rows = Array.from(root.querySelectorAll<HTMLElement>("tbody > tr"));
  if (!rows.length) return null;
  const header = root.querySelector("thead")?.getBoundingClientRect().height ?? 0;
  return { row: rows.reduce((sum, item) => sum + item.getBoundingClientRect().height, 0) / rows.length, header, columns: 1, gap: 0 };
}
