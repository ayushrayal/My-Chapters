import { useEffect, useRef } from 'react';

const MAX_TRIES = 3;

/** Loads the remaining pages one after another, for galleries that show everything at once. */
export function useLoadAll({ count, hasMore, onLoadMore }) {
  const last = useRef({ count: -1, tries: 0 });
  useEffect(() => {
    if (!hasMore) return;
    if (last.current.count !== count) last.current = { count, tries: 0 };
    if (last.current.tries >= MAX_TRIES) return; // a page that keeps failing is not asked for forever
    last.current.tries += 1;
    onLoadMore();
  }, [count, hasMore, onLoadMore]);
}
