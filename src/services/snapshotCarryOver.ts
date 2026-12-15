/**
 * Reading back the published copies of the snapshot's outputs, so the snapshot build can carry history over.
 *
 * A 404 means there is nothing published yet (a first run) and the build starts fresh. Any other failure
 * (a timeout, a 5xx, a malformed file) is retried, and if it persists `error` is set: the build must then not
 * write that output, since what it would build without the history is truncated, and the next run would
 * carry the truncated copy over for good. The deploy workflow restores the published copy instead.
 */
import type { RansomwareIntel } from '../types';

export interface PreviousRead<T> {
  data: T | null;
  /** Set when a published copy may exist but couldn't be read */
  error?: string;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

export async function readPrevious<T>(
  fetchJson: (url: string) => Promise<unknown>,
  url: string | undefined,
  decode: (raw: unknown) => T | null,
  { attempts = 3, retryDelayMs = 5000 }: { attempts?: number; retryDelayMs?: number } = {},
): Promise<PreviousRead<T>> {
  if (!url) return { data: null };
  let error = '';
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0 && retryDelayMs > 0) await new Promise(r => setTimeout(r, retryDelayMs));
    try {
      const data = decode(await fetchJson(url));
      if (data) return { data };
      error = 'malformed file';
    } catch (err) {
      error = errorText(err);
      if (error === 'HTTP 404') return { data: null }; // first run
    }
  }
  return { data: null, error };
}

/** The previous snapshot.json: any object (its victims are validated one by one where they are used) */
export function decodePreviousSnapshot(raw: unknown): Record<string, any> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, any>) : null;
}

/** The previous ransomware.json: it needs a groups object */
export function decodePreviousIntel(raw: unknown): RansomwareIntel | null {
  const groups = (raw as { groups?: unknown } | null)?.groups;
  return raw && typeof raw === 'object' && groups && typeof groups === 'object' ? (raw as RansomwareIntel) : null;
}
