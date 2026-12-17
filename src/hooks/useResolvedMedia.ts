import { useEffect, useState } from 'react';
import { getCachedObjectUrl, isIdbUrl, resolvePlayableUrl } from '../lib/storage';

export function useResolvedMedia(url?: string): string | undefined {
  const [resolved, setResolved] = useState<string | undefined>(() => getCachedObjectUrl(url));

  useEffect(() => {
    if (!url) {
      setResolved(undefined);
      return;
    }
    if (!isIdbUrl(url)) {
      setResolved(url);
      return;
    }
    const cached = getCachedObjectUrl(url);
    if (cached) {
      setResolved(cached);
      return;
    }
    let active = true;
    void resolvePlayableUrl(url).then((next) => {
      if (active) setResolved(next);
    });
    return () => {
      active = false;
    };
  }, [url]);

  return resolved;
}
