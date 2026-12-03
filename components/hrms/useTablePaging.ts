"use client";

import { useState } from "react";
import { DEFAULT_TABLE_PAGE_SIZE } from "@/components/hrms/TablePagination";

// Page and page size for a client-side table. `resetKey` describes the active
// filters: when it changes the table goes back to page 1, so a new search never
// opens on a page that no longer exists or skips its first results.
export function useTablePaging<T>(items: readonly T[], resetKey: string) {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  const [pageSize, setPageSizeState] = useState<number>(DEFAULT_TABLE_PAGE_SIZE);
  const requestedPage = state.key === resetKey ? state.page : 1;
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(requestedPage, 1), totalPages);
  const pageItems = items.slice((page - 1) * pageSize, page * pageSize);

  return {
    page,
    pageSize,
    pageItems,
    setPage: (next: number) => setState({ key: resetKey, page: next }),
    setPageSize: (next: number) => { setPageSizeState(next); setState({ key: resetKey, page: 1 }); },
  };
}
