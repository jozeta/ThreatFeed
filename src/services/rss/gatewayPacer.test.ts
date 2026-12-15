import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquireGatewaySlot, isTooLongToWait, MAX_COOLDOWN_MS, MAX_GATEWAY_WAIT_MS, parseRetryAfter, reportRateLimited, reportSuccess, resetGatewayPacing } from './gatewayPacer';

afterEach(() => resetGatewayPacing());

describe('parseRetryAfter', () => {
  it('reads delta-seconds and HTTP dates', () => {
    expect(parseRetryAfter('120')).toBe(120_000);
    const now = Date.parse('2026-12-15T12:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'], now });
    try {
      expect(parseRetryAfter('Tue, 15 Dec 2026 12:01:00 GMT')).toBe(60_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects values that are not a finite, non-negative delay', () => {
    expect(parseRetryAfter('Infinity')).toBeUndefined();
    expect(parseRetryAfter('-Infinity')).toBeUndefined();
    expect(parseRetryAfter('-5')).toBeUndefined();
    expect(parseRetryAfter('soon')).toBeUndefined();
    expect(parseRetryAfter('1e400')).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});

describe('reportRateLimited', () => {
  it('honours a Retry-After beyond the 30 s backoff cap', () => {
    const pause = reportRateLimited('g', 5 * 60_000);
    expect(pause).toBeGreaterThanOrEqual(5 * 60_000);
  });

  it('clamps a huge Retry-After to the cooldown maximum', () => {
    expect(MAX_COOLDOWN_MS).toBe(15 * 60_000);
    expect(reportRateLimited('g', parseRetryAfter('99999999'))).toBeLessThanOrEqual(MAX_COOLDOWN_MS + 250);
    expect(reportRateLimited('h', Infinity)).toBeLessThanOrEqual(MAX_COOLDOWN_MS + 250);
    expect(reportRateLimited('i', NaN)).toBeLessThanOrEqual(30_000 + 250);
  });
});

describe('a long Retry-After from a single feed', () => {
  it('does not close the shared gateway for other feeds (the proxy may pass one site\'s 429 through)', async () => {
    reportRateLimited('g', 3600_000);
    vi.useFakeTimers();
    try {
      const slot = acquireGatewaySlot('g');
      await vi.advanceTimersByTimeAsync(MAX_GATEWAY_WAIT_MS + 500);
      await expect(slot).resolves.toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still tells the feed that got it not to retry this gateway', () => {
    expect(reportRateLimited('g', 3600_000)).toBeGreaterThan(MAX_GATEWAY_WAIT_MS);
  });

  it('closes the gateway when a second long 429 follows with no success in between (the proxy itself is limiting)', async () => {
    reportRateLimited('g', 3600_000);
    reportRateLimited('g', 3600_000);
    await expect(acquireGatewaySlot('g')).resolves.toBe(false);
  });

  it('a success in between resets that', async () => {
    reportRateLimited('g', 3600_000);
    reportSuccess('g');
    reportRateLimited('g', 3600_000);
    vi.useFakeTimers();
    try {
      const slot = acquireGatewaySlot('g');
      await vi.advanceTimersByTimeAsync(MAX_GATEWAY_WAIT_MS + 500);
      await expect(slot).resolves.toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('isTooLongToWait', () => {
  it('waits out a capped 30 s backoff with jitter, but not a longer pause', () => {
    expect(isTooLongToWait(30_000 + 249)).toBe(false);
    expect(isTooLongToWait(60_000)).toBe(true);
  });
});
