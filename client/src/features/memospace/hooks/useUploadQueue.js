import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { memospaceApi } from '../services/memospace.api.js';
import { UploadQueue } from '../utils/upload-queue.js';

/** An upload queue that lives as long as the page. Asks before the tab is closed during an upload. */
export function useUploadQueue({ onUploaded } = {}) {
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  const [queue] = useState(
    () => new UploadQueue({ upload: memospaceApi.uploadMedia, onUploaded: (media) => onUploadedRef.current?.(media) })
  );
  const [isFast, setIsFast] = useState(queue.isFast);
  queue.isFast = isFast;
  const items = useSyncExternalStore(queue.subscribe, queue.getSnapshot);
  const isBusy = items.some((item) => item.status === 'uploading' || item.status === 'saving');

  useEffect(() => () => queue.stop(), [queue]);
  useEffect(() => {
    if (!isBusy) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isBusy]);

  return { queue, items, isBusy, isFast, setIsFast };
}

export function useIsOnline() {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener('online', notify);
      window.addEventListener('offline', notify);
      return () => {
        window.removeEventListener('online', notify);
        window.removeEventListener('offline', notify);
      };
    },
    () => navigator.onLine
  );
}
