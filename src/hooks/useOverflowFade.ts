import { useEffect, type RefObject } from 'react';

/**
 * Sets data-fade on a sideways-scrolling row to the side(s) it continues past: "start", "end", "both" or "none"
 * (.fade-overflow-x in index.css). Checked on scroll and on size changes, and again when `content` changes.
 */
export function useOverflowFade(ref: RefObject<HTMLElement | null>, content: unknown) {
  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const update = () => {
      const start = row.scrollLeft > 1;
      const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
      row.dataset.fade = start && end ? 'both' : start ? 'start' : end ? 'end' : 'none';
    };
    update();
    row.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => {
      row.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [ref, content]);
}
