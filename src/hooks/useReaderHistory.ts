import { useEffect, useRef } from 'react';
import { afterHistorySettles, goBack } from './useHashRoute';

/** The reader's history entry: the same URL as the page under it, marked so Back off it can close the reader */
const isReaderEntry = () => (window.history.state as { reader?: unknown } | null)?.reader === true;

/**
 * Gives the open reader a history entry, so browser or phone Back closes it instead of changing the page
 * underneath. Opening adds one entry (Next/Prev add none); closing it with ✕ or Escape goes Back through that
 * entry, so the history doesn't grow with every article read. A page change underneath closes the reader too.
 */
export function useReaderHistory(isOpen: boolean, close: () => void, page: string) {
  const hasEntry = useRef(false);

  useEffect(() => {
    if (isOpen && !hasEntry.current) {
      hasEntry.current = true;
      // Reading from a panel first goes Back out of the panels: the entry goes on the page they leave
      afterHistorySettles(() => window.history.pushState({ reader: true }, '', window.location.href));
    } else if (!isOpen && hasEntry.current) {
      hasEntry.current = false;
      afterHistorySettles(() => { if (isReaderEntry()) goBack(); });
    }
  }, [isOpen]);

  // Back off the reader's entry (not Back from a panel opened over the reader, which lands on it)
  useEffect(() => {
    const onPopState = () => {
      if (!hasEntry.current || isReaderEntry()) return;
      hasEntry.current = false;
      close();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [close]);

  const shownOn = useRef(page);
  useEffect(() => {
    if (shownOn.current === page) return;
    shownOn.current = page;
    if (!isOpen) return;
    hasEntry.current = false; // the entry is no longer on top: leave it
    close();
  }, [page, isOpen, close]);
}
