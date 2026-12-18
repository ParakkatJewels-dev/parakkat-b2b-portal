import { useEffect, useState } from 'react';

/** Rows shown per page, on every list. */
export const PAGE_SIZE = 20;

/** The page number of a list. It goes back to 1 whenever `resetKey` (the search and filters) changes. */
export function usePage(resetKey = ''): [number, (page: number) => void] {
  const [state, setState] = useState({ resetKey, page: 1 });
  return [state.resetKey === resetKey ? state.page : 1, (page) => setState({ resetKey, page })];
}

/** `value` once it has stopped changing for a moment, so typing in a search box doesn't ask the server on every key. */
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}
