import { useEffect, useState } from 'react';
import { parsePlatformData } from '../services/platforms';
import type { PlatformData } from '../types/signals';

/**
 * Apple releases, Android bulletins and end-of-support data (data/platforms.json), fetched the first time a view
 * needs it and shared by every view after that. A failed load is not cached, so the next mount tries again.
 */
let cached: PlatformData | null = null;
let request: Promise<PlatformData> | null = null;

function loadPlatforms(): Promise<PlatformData> {
  if (!request) {
    request = fetch(`${import.meta.env.BASE_URL}data/platforms.json`)
      .then(async res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = parsePlatformData(await res.json());
        if (!data) throw new Error('malformed platforms.json');
        cached = data;
        return data;
      })
      .catch(err => {
        request = null;
        throw err;
      });
  }
  return request;
}

export function usePlatforms(): { data: PlatformData | null; loading: boolean; error: string | null } {
  const [data, setData] = useState<PlatformData | null>(cached);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (cached) return;
    let live = true;
    loadPlatforms().then(
      d => { if (live) setData(d); },
      (err: unknown) => { if (live) setError(err instanceof Error ? err.message : String(err)); },
    );
    return () => { live = false; };
  }, []);
  return { data, loading: !data && !error, error };
}
