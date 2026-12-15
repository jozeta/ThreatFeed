/**
 * Shared pacing for public CORS gateways (corsfix, rss2json, ...), which rate-limit per client.
 *
 * All refresh workers go through one gate per gateway, so a 429 seen by one worker slows
 * every worker down instead of each of them hammering the gateway until it fails too:
 * - requests are spaced at least `spacingMs` apart (adaptive: doubles on rate limiting,
 *   shrinks 10% per success),
 * - a 429 pauses the gateway entirely until its cooldown ends: exponential backoff with jitter capped
 *   at 30 s, or the Retry-After (up to 15 minutes) once a second 429 in a row confirms the proxy itself
 *   is limiting us rather than passing one site's answer through.
 * A gateway paused for longer than MAX_GATEWAY_WAIT_MS is skipped by the fetcher instead of waited for.
 * Only shared proxies are paced here; a 429 from a feed's own server (direct fetch) affects that feed only.
 */

const MIN_SPACING_MS = 100;
const MAX_SPACING_MS = 2000;
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;
/** Random spread added to every cooldown so workers released together don't hit the gateway at once */
const JITTER_MS = 250;
/** Longest cooldown a fetch waits out; a gateway paused for longer is skipped until it reopens. */
export const MAX_GATEWAY_WAIT_MS = 30000;
/**
 * Longest cooldown a Retry-After can impose. A proxy may pass an upstream site's 429 through, so one feed's
 * answer must not close the gateway for every feed for longer than this.
 */
export const MAX_COOLDOWN_MS = 15 * 60 * 1000;

interface GatewayState {
  nextAllowedAt: number;
  cooldownUntil: number;
  spacingMs: number;
  consecutiveRateLimits: number;
}

const states = new Map<string, GatewayState>();

function stateFor(gateway: string): GatewayState {
  let state = states.get(gateway);
  if (!state) {
    state = { nextAllowedAt: 0, cooldownUntil: 0, spacingMs: MIN_SPACING_MS, consecutiveRateLimits: 0 };
    states.set(gateway, state);
  }
  return state;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Waits until this gateway may receive another request, then claims the slot and returns true.
 * Re-checks after every sleep: a 429 seen by another worker meanwhile extends the wait. Returns false
 * without waiting when the gateway is paused for longer than MAX_GATEWAY_WAIT_MS (a long Retry-After).
 */
export async function acquireGatewaySlot(gateway: string): Promise<boolean> {
  const state = stateFor(gateway);
  for (;;) {
    const now = Date.now();
    if (isTooLongToWait(state.cooldownUntil - now)) return false;
    const wait = Math.max(state.cooldownUntil, state.nextAllowedAt) - now;
    if (wait <= 0) {
      state.nextAllowedAt = now + state.spacingMs;
      return true;
    }
    await sleep(wait);
  }
}

/** A pause longer than a fetch waits out (the jitter allowance keeps a capped 30 s backoff waitable) */
export const isTooLongToWait = (pauseMs: number) => pauseMs > MAX_GATEWAY_WAIT_MS + JITTER_MS;

/** Parses a Retry-After header (delta-seconds or HTTP date) into milliseconds. */
export function parseRetryAfter(header: string | null | undefined): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  // Delta-seconds: a finite, non-negative number ("Infinity", "-5" and "1e400" are rejected)
  if (/^[\d.eE+-]+$/.test(trimmed) || /^[+-]?Infinity$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined;
  }
  const date = Date.parse(trimmed);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

/**
 * Records a 429 and returns the pause it asked for, which the fetcher uses to decide whether this feed retries.
 * A proxy may pass one site's 429 through, so a Retry-After longer than our own backoff cap closes the gateway
 * for every feed only when it is corroborated: a second 429 with no success in between means the proxy itself is
 * limiting us. Until then the shared cooldown is capped at MAX_BACKOFF_MS, and only the feed that got it gives up.
 */
export function reportRateLimited(gateway: string, retryAfterMs?: number): number {
  const state = stateFor(gateway);
  state.spacingMs = Math.min(MAX_SPACING_MS, state.spacingMs * 2);
  const hasRetryAfter = retryAfterMs !== undefined && !isNaN(retryAfterMs) && retryAfterMs >= 0;
  const requested = hasRetryAfter
    ? Math.min(MAX_COOLDOWN_MS, retryAfterMs)
    : Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** state.consecutiveRateLimits);
  const corroborated = state.consecutiveRateLimits > 0;
  state.consecutiveRateLimits++;
  const jitter = Math.random() * JITTER_MS;
  const shared = corroborated ? requested : Math.min(MAX_BACKOFF_MS, requested);
  state.cooldownUntil = Math.max(state.cooldownUntil, Date.now() + shared + jitter);
  return requested + jitter;
}

/** A timeout from an overloaded gateway: slow down, but don't pause it. */
export function reportSlow(gateway: string): void {
  const state = stateFor(gateway);
  state.spacingMs = Math.min(MAX_SPACING_MS, state.spacingMs * 1.5);
}

export function reportSuccess(gateway: string): void {
  const state = stateFor(gateway);
  state.consecutiveRateLimits = 0;
  state.spacingMs = Math.max(MIN_SPACING_MS, state.spacingMs * 0.9);
}

/** For tests and diagnostics. */
export function resetGatewayPacing(): void {
  states.clear();
}
